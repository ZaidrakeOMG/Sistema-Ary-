// backend/routes/auth.js
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool, poolConnect, sql } from '../db.js';

const router = Router();

const SAFE_ROLES = new Set(['contador', 'cajero', 'supervisor']);
const JWT_SECRET = process.env.JWT_SECRET || 'secret';

function errorDetail(err) {
  // Solo expone detalle en desarrollo
  return process.env.NODE_ENV === 'development'
    ? (err?.originalError?.info?.message || err.message)
    : undefined;
}

/* ===================== LOGIN ===================== */
router.post('/login', async (req, res) => {
  const correo = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!correo || !password) {
    return res.status(400).json({ msg: 'Faltan datos' });
  }

  try {
    await poolConnect;

    const result = await pool.request()
      .input('correo', sql.NVarChar(100), correo)
      .query(`
        SELECT TOP 1
          u.id, u.nombre_completo, u.correo, u.contrasena_hash, u.activo,
          (SELECT TOP 1 r.nombre
             FROM usuario_rol ur
             JOIN roles r ON r.id = ur.rol_id
            WHERE ur.usuario_id = u.id
            ORDER BY ur.id DESC) AS rol
        FROM usuarios u
        WHERE u.correo = @correo
      `);

    if (!result.recordset.length) {
      return res.status(401).json({ msg: 'Usuario no encontrado' });
    }

    const u = result.recordset[0];
    if (!u.activo) {
      return res.status(403).json({ msg: 'Usuario inactivo' });
    }

    const stored = u.contrasena_hash || '';
    const looksHashed = /^\$2[aby]\$/.test(stored) && stored.length >= 50;

    let ok = false;
    if (looksHashed) {
      ok = await bcrypt.compare(password, stored);
    } else {
      // Migración desde texto plano (si existiera)
      ok = password === stored;
      if (ok) {
        const newHash = await bcrypt.hash(password, 10);
        await pool.request()
          .input('id', sql.Int, u.id)
          .input('h', sql.NVarChar(255), newHash)
          .query('UPDATE usuarios SET contrasena_hash = @h WHERE id = @id');
      }
    }

    if (!ok) {
      return res.status(401).json({ msg: 'Credenciales inválidas' });
    }

    const token = jwt.sign(
      { id: u.id, correo: u.correo, rol: u.rol || null },
      JWT_SECRET,
      { expiresIn: '8h' }
    );

    res.json({
      token,
      user: {
        id: u.id,
        nombre: u.nombre_completo,
        correo: u.correo,
        rol: u.rol || null,
      },
    });
  } catch (err) {
    console.error('Error en login:', err);
    res.status(500).json({ msg: 'Error del servidor', detail: errorDetail(err) });
  }
});

/* ===================== REGISTER ===================== */
router.post('/register', async (req, res) => {
  const nombre = String(req.body?.nombre || '').trim();
  const correo = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const rol = String(req.body?.rol || '').trim().toLowerCase();

  if (!nombre || !correo || !password || !rol) {
    return res.status(400).json({ msg: 'Faltan datos obligatorios' });
  }
  if (!SAFE_ROLES.has(rol)) {
    return res.status(400).json({ msg: 'Rol inválido' });
  }

  try {
    await poolConnect;

    // 1) ya existe?
    const exists = await pool.request()
      .input('correo', sql.NVarChar(100), correo)
      .query('SELECT id FROM usuarios WHERE correo = @correo');

    if (exists.recordset.length) {
      return res.status(400).json({ msg: 'El correo ya está registrado' });
    }

    // 2) hash
    const hash = await bcrypt.hash(password, 10);

    // 3) crear usuario
    const ins = await pool.request()
      .input('nombre', sql.NVarChar(150), nombre)
      .input('correo', sql.NVarChar(100), correo)
      .input('hash', sql.NVarChar(255), hash)
      .query(`
        INSERT INTO usuarios (nombre_completo, correo, contrasena_hash, activo, apps_permitidas)
        OUTPUT INSERTED.id
        VALUES (@nombre, @correo, @hash, 1, '[]')
      `);

    const userId = ins.recordset[0].id;

    // 4) asignar rol
    const rolQ = await pool.request()
      .input('nombre', sql.NVarChar(50), rol)
      .query('SELECT id FROM roles WHERE nombre = @nombre');

    if (!rolQ.recordset.length) {
      return res.status(400).json({ msg: 'Rol inválido' });
    }

    await pool.request()
      .input('usuario_id', sql.Int, userId)
      .input('rol_id', sql.Int, rolQ.recordset[0].id)
      .query('INSERT INTO usuario_rol (usuario_id, rol_id) VALUES (@usuario_id, @rol_id)');

    // 5) token
    const token = jwt.sign(
      { id: userId, correo, rol },
      JWT_SECRET,
      { expiresIn: '8h' }
    );

    res.status(201).json({
      token,
      user: { id: userId, nombre, correo, rol },
    });
  } catch (err) {
    console.error('Error en registro:', err);

    // Duplicado de índice único
    const num = err?.number || err?.originalError?.info?.number;
    if (num === 2627 || num === 2601) {
      return res.status(400).json({ msg: 'El correo ya está registrado' });
    }

    res.status(500).json({ msg: 'Error del servidor al registrar', detail: errorDetail(err) });
  }
});

export default router;
