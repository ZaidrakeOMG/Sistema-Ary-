// Adaptador de referencia para Express + mssql; no se ejecuta en Vite.
// Integrar en el backend existente, con middleware real de sesión y permisos.
// La conexión pool debe tener exclusivamente SELECT en las cuatro tablas.
const fs = require('node:fs');
const path = require('node:path');
const query = fs.readFileSync(path.join(__dirname, 'flotillas-vencimientos.sql'), 'utf8');

function mountFlotillas({ app, sql, pool, authenticate, authorizeApp }) {
  if (!app || !sql || !pool || typeof authenticate !== 'function' ||
      typeof authorizeApp !== 'function') throw new Error('Falta configuración segura');
  const permission = authorizeApp('Tarjetas por vencer');
  if (typeof permission !== 'function') throw new Error('Falta middleware de permisos');
  app.get('/api/flotillas/vencimientos', authenticate, permission, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const from = req.query.desde, count = req.query.meses;
    if (typeof from !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(from) ||
        typeof count !== 'string' || !/^(1|2|3|6|12)$/.test(count))
      return res.status(400).json({ msg: 'Periodo inválido' });
    const [year, month] = from.split('-').map(Number);
    const end = new Date(Date.UTC(year, month - 1 + Number(count) - 1, 1));
    if (end.getUTCFullYear() > 2099) return res.status(400).json({ msg: 'Periodo fuera de rango' });
    const fromCode = (year % 100) * 100 + month;
    const toCode = (end.getUTCFullYear() % 100) * 100 + end.getUTCMonth() + 1;
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Monterrey',
      year: 'numeric', month: 'numeric' }).formatToParts(new Date());
    const value = type => Number(parts.find(p => p.type === type).value);
    const currentCode = (value('year') % 100) * 100 + value('month');
    try {
      const result = await pool.request().input('desde', sql.Int, fromCode)
        .input('hasta', sql.Int, toCode).query(query);
      return res.json({ fromCode, toCode, currentCode, rows: result.recordset });
    } catch (err) {
      // El backend anfitrión conserva su auditoría y monitoreo normales.
      console.error('Error de consulta de flotillas', err.code || 'DB_ERROR');
      return res.status(500).json({ msg: 'No se pudo consultar Polaris' });
    }
  });
}
module.exports = { mountFlotillas };
