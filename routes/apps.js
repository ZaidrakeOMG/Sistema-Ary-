import { Router } from 'express';
import { pool, poolConnect, sql } from '../db.js';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

const router = Router();

function getDecodedFromAuth(req, res) {
  const hdr = req.headers.authorization || '';
  if (!hdr.startsWith('Bearer ')) {
    res.status(401).json({ msg: 'Falta token' });
    return null;
  }
  try {
    return jwt.verify(hdr.slice(7), process.env.JWT_SECRET || 'secret');
  } catch {
    res.status(401).json({ msg: 'Token inválido o expirado' });
    return null;
  }
}

async function getDbUserByAuth(decoded) {
  await poolConnect;
  const rs = await pool
    .request()
    .input('id', sql.Int, decoded?.id || null)
    .input('correoAuth', sql.NVarChar(255), String(decoded?.correo || '').trim().toLowerCase())
    .query(`
      SELECT TOP 1
        u.id,
        u.nombre_completo,
        u.correo,
        u.activo,
        u.apps_permitidas,
        r.nombre AS rol
      FROM dbo.usuarios u
      LEFT JOIN dbo.usuario_roles ur ON ur.usuario_id = u.id
      LEFT JOIN dbo.roles r ON r.id = ur.rol_id
      WHERE (u.id = @id OR u.correo = @correoAuth)
      ORDER BY ur.id DESC
    `);

  return rs.recordset[0] || null;
}

async function requireAdmin(req, res) {
  const decoded = getDecodedFromAuth(req, res);
  if (!decoded) return null;

  const me = await getDbUserByAuth(decoded);
  if (!me) {
    res.status(404).json({ msg: 'Usuario no encontrado' });
    return null;
  }

  if (!me.activo) {
    res.status(403).json({ msg: 'Usuario inactivo' });
    return null;
  }

  const rol = String(me.rol || '').trim().toLowerCase();
  if (rol !== 'admin') {
    res.status(403).json({ msg: 'Solo administradores' });
    return null;
  }

  return { decoded, me };
}

function parseApps(raw) {
  let apps = [];
  try {
    apps = JSON.parse(raw || '[]');
    if (!Array.isArray(apps)) apps = [];
  } catch {
    apps = [];
  }
  return apps.map((a) => String(a));
}

router.get('/usuarios', async (req, res) => {
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const result = await pool.request().query('SELECT correo FROM dbo.usuarios WHERE activo = 1');
    const correos = result.recordset.map((r) => String(r.correo || '').toLowerCase());
    res.json({ correos });
  } catch (err) {
    console.error('Error obteniendo usuarios:', err);
    res.status(500).json({ msg: 'Error obteniendo usuarios' });
  }
});

router.get('/me', async (req, res) => {
  const decoded = getDecodedFromAuth(req, res);
  if (!decoded) return;

  try {
    const user = await getDbUserByAuth(decoded);

    if (!user) return res.status(404).json({ msg: 'Usuario no encontrado' });
    if (!user.activo) return res.status(403).json({ msg: 'Usuario inactivo' });

    res.json({
      user: {
        id: user.id,
        nombre_completo: user.nombre_completo,
        correo: String(user.correo || '').trim().toLowerCase(),
        activo: user.activo,
        rol: user.rol || null,
        apps_permitidas: user.apps_permitidas,
      },
    });
  } catch (err) {
    console.error('GET /me error:', err);
    res.status(500).json({ msg: 'Error obteniendo perfil' });
  }
});

router.get('/apps-permitidas/:correo', async (req, res) => {
  const decoded = getDecodedFromAuth(req, res);
  if (!decoded) return;

  try {
    const correoParam = decodeURIComponent(req.params.correo || '').trim().toLowerCase();
    if (!correoParam) return res.status(400).json({ msg: 'Correo inválido' });

    const me = await getDbUserByAuth(decoded);
    if (!me) return res.status(404).json({ msg: 'Usuario no encontrado' });
    if (!me.activo) return res.status(403).json({ msg: 'Usuario inactivo' });

    const meCorreo = String(me.correo || '').trim().toLowerCase();
    const isAdmin = String(me.rol || '').trim().toLowerCase() === 'admin';

    if (!isAdmin && correoParam !== meCorreo) {
      return res.status(403).json({ msg: 'No autorizado' });
    }

    const rs = await pool
      .request()
      .input('correo', sql.NVarChar(255), correoParam)
      .query(`
        SELECT TOP 1 apps_permitidas
        FROM dbo.usuarios
        WHERE correo = @correo
      `);

    const raw = rs.recordset.length ? rs.recordset[0].apps_permitidas : '[]';
    const apps = parseApps(raw);

    res.json({ correo: correoParam, apps });
  } catch (err) {
    console.error('GET /apps-permitidas error:', err);
    res.status(500).json({ msg: 'Error al obtener apps' });
  }
});

router.post('/apps-permitidas', async (req, res) => {
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const { correo, apps } = req.body || {};
    const targetCorreo = String(correo || '').trim().toLowerCase();

    if (!targetCorreo || !Array.isArray(apps)) {
      return res.status(400).json({ msg: 'correo y apps[] son requeridos' });
    }

    const userExists = await pool
      .request()
      .input('correo', sql.NVarChar(255), targetCorreo)
      .query('SELECT TOP 1 id FROM dbo.usuarios WHERE correo = @correo');

    if (!userExists.recordset.length) {
      return res.status(404).json({ msg: 'El usuario destino no existe' });
    }

    const normalizedApps = apps.map((a) => String(a));

    await pool
      .request()
      .input('apps', sql.NVarChar(sql.MAX), JSON.stringify(normalizedApps))
      .input('correo', sql.NVarChar(255), targetCorreo)
      .query(`
        UPDATE dbo.usuarios
        SET apps_permitidas = @apps
        WHERE correo = @correo
      `);

    res.json({ msg: 'Permisos actualizados correctamente' });
  } catch (err) {
    console.error('POST /apps-permitidas error:', err);
    res.status(500).json({ msg: 'Error guardando permisos' });
  }
});

router.get('/admin/usuario/:correo', async (req, res) => {
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const correo = decodeURIComponent(req.params.correo || '').trim().toLowerCase();
    if (!correo) return res.status(400).json({ msg: 'Correo inválido' });

    const result = await pool
      .request()
      .input('correo', sql.NVarChar(255), correo)
      .query(`
        SELECT TOP 1
          u.id,
          u.nombre_completo,
          u.correo,
          u.activo,
          u.apps_permitidas,
          r.nombre AS rol
        FROM dbo.usuarios u
        LEFT JOIN dbo.usuario_roles ur ON ur.usuario_id = u.id
        LEFT JOIN dbo.roles r ON r.id = ur.rol_id
        WHERE u.correo = @correo
        ORDER BY ur.id DESC
      `);

    if (!result.recordset.length) return res.status(404).json({ msg: 'Usuario no encontrado' });

    const u = result.recordset[0];
    res.json({
      id: u.id,
      nombre_completo: u.nombre_completo,
      correo: String(u.correo || '').trim().toLowerCase(),
      activo: u.activo,
      rol: u.rol || null,
      apps: parseApps(u.apps_permitidas),
    });
  } catch (err) {
    console.error('GET /admin/usuario error:', err);
    res.status(500).json({ msg: 'Error consultando usuario' });
  }
});

router.put('/admin/cambiar-password', async (req, res) => {
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const correo = String(req.body?.correo || '').trim().toLowerCase();
    const nuevaPassword = String(req.body?.nuevaPassword || '');

    if (!correo || !nuevaPassword) return res.status(400).json({ msg: 'correo y nuevaPassword son requeridos' });
    if (nuevaPassword.length < 6) return res.status(400).json({ msg: 'La contraseña debe tener al menos 6 caracteres' });

    const userExists = await pool
      .request()
      .input('correo', sql.NVarChar(255), correo)
      .query('SELECT TOP 1 id FROM dbo.usuarios WHERE correo = @correo');

    if (!userExists.recordset.length) return res.status(404).json({ msg: 'Usuario no encontrado' });

    const hash = await bcrypt.hash(nuevaPassword, 10);

    await pool
      .request()
      .input('correo', sql.NVarChar(255), correo)
      .input('hash', sql.NVarChar(255), hash)
      .query(`
        UPDATE dbo.usuarios
        SET contrasena_hash = @hash, actualizado_en = GETDATE()
        WHERE correo = @correo
      `);

    res.json({ msg: 'Contraseña actualizada correctamente' });
  } catch (err) {
    console.error('PUT /admin/cambiar-password error:', err);
    res.status(500).json({ msg: 'Error cambiando contraseña' });
  }
});

router.put('/admin/desactivar/:correo', async (req, res) => {
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const correo = decodeURIComponent(req.params.correo || '').trim().toLowerCase();
    if (!correo) return res.status(400).json({ msg: 'Correo inválido' });

    await pool
      .request()
      .input('correo', sql.NVarChar(255), correo)
      .query(`
        UPDATE dbo.usuarios
        SET activo = 0, actualizado_en = GETDATE()
        WHERE correo = @correo
      `);

    res.json({ msg: 'Usuario desactivado' });
  } catch (err) {
    console.error('PUT /admin/desactivar error:', err);
    res.status(500).json({ msg: 'Error desactivando usuario' });
  }
});

router.put('/admin/activar/:correo', async (req, res) => {
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const correo = decodeURIComponent(req.params.correo || '').trim().toLowerCase();
    if (!correo) return res.status(400).json({ msg: 'Correo inválido' });

    await pool
      .request()
      .input('correo', sql.NVarChar(255), correo)
      .query(`
        UPDATE dbo.usuarios
        SET activo = 1, actualizado_en = GETDATE()
        WHERE correo = @correo
      `);

    res.json({ msg: 'Usuario activado' });
  } catch (err) {
    console.error('PUT /admin/activar error:', err);
    res.status(500).json({ msg: 'Error activando usuario' });
  }
});

router.delete('/admin/eliminar/:correo', async (req, res) => {
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const correo = decodeURIComponent(req.params.correo || '').trim().toLowerCase();
    if (!correo) return res.status(400).json({ msg: 'Correo inválido' });

    await poolConnect;

    const tx = new sql.Transaction(pool);
    await tx.begin();

    try {
      const request = new sql.Request(tx);

      const u = await request
        .input('correo', sql.NVarChar(255), correo)
        .query('SELECT TOP 1 id FROM dbo.usuarios WHERE correo = @correo');

      if (!u.recordset.length) {
        await tx.rollback();
        return res.status(404).json({ msg: 'Usuario no encontrado' });
      }

      const userId = u.recordset[0].id;

      await request
        .input('uid', sql.Int, userId)
        .query('DELETE FROM dbo.usuario_roles WHERE usuario_id = @uid');

      await request
        .input('correo2', sql.NVarChar(255), correo)
        .query('DELETE FROM dbo.usuarios WHERE correo = @correo2');

      await tx.commit();
      res.json({ msg: 'Usuario eliminado' });
    } catch (e) {
      await tx.rollback();
      throw e;
    }
  } catch (err) {
    console.error('DELETE /admin/eliminar error:', err);
    res.status(500).json({ msg: 'Error eliminando usuario' });
  }
});

export default router;
