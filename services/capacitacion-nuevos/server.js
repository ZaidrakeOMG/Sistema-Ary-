//Bitácora de Auditoría
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const mssql = require('mssql');
const ExcelJS = require('exceljs'); // 👈 agregado

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// ---------- Conexión SQL Server ----------
const sqlConfig = {
  user: process.env.SQL_USER,
  password: process.env.SQL_PASSWORD,
  server: process.env.SQL_SERVER,
  port: Number(process.env.SQL_PORT || 1433),
  database: process.env.SQL_DATABASE,
  options: { encrypt: String(process.env.SQL_ENCRYPT || 'false').toLowerCase() === 'true', trustServerCertificate: String(process.env.SQL_TRUST_CERT || 'true').toLowerCase() === 'true' },
  pool: { max: 10, min: 0, idleTimeoutMillis: 30000 }
};

let pool;
async function getPool() {
  if (pool) return pool;
  pool = await mssql.connect(sqlConfig);
  return pool;
}

// ---------- Rutas base ----------
app.use(express.static(path.join(__dirname, 'public')));

// --- /api/health ---
app.get('/api/health', async (_req, res) => {try{const p=await getPool();await p.request().query('SELECT TOP (1) estacion_id FROM dbo.estaciones');res.json({ok:true});}catch(e){console.error('Health SQL:',e.message);res.status(503).json({ok:false,error:'No se pudo consultar SQL de capacitación'});}});

// --- /api/estaciones ---
app.get('/api/estaciones', async (_req, res) => {
  try {
    const p = await getPool();
    const { recordset } = await p.request().query('SELECT estacion_id, nombre FROM dbo.estaciones ORDER BY nombre');
    res.json(recordset);
  } catch (err) {
    console.error(err);
    res.status(500).send('Error al obtener estaciones');
  }
});

// --- /api/colaboradores (GET y POST) ---
app.get('/api/colaboradores', async (_req, res) => {
  try {
    const p = await getPool();
    const { recordset } = await p.request().query('SELECT colaborador_id, nombre FROM dbo.colaboradores ORDER BY nombre');
    res.json(recordset);
  } catch (err) {
    console.error(err);
    res.status(500).send('Error al obtener colaboradores');
  }
});

app.post('/api/colaboradores', async (req, res) => {
  try {
    const { nombre, supervisor_nombre } = req.body;
    if (!nombre) return res.status(400).send('Falta nombre');
    const p = await getPool();
    const q = await p.request()
      .input('nombre', mssql.NVarChar(200), nombre)
      .input('supervisor', mssql.NVarChar(200), supervisor_nombre || null)
      .query('INSERT INTO dbo.colaboradores (nombre, supervisor_nombre) OUTPUT INSERTED.colaborador_id VALUES (@nombre, @supervisor)');
    res.json({ colaborador_id: q.recordset[0].colaborador_id });
  } catch (err) {
    console.error(err);
    res.status(500).send('Error al crear colaborador');
  }
});

// --- /api/auditorias/full ---
app.post('/api/auditorias/full', async (req, res) => {
  const body = req.body;
  const encabezado = body.encabezado;
  if (!encabezado) return res.status(400).send('Falta encabezado');

  const pool = await getPool();
  const tx = new mssql.Transaction(pool);

  try {
    await tx.begin();

    const rq = new mssql.Request(tx);
    rq.input('estacion', mssql.Int, encabezado.estacion_id);
    rq.input('colab', mssql.Int, encabezado.colaborador_id);
    rq.input('fecha', mssql.Date, encabezado.fecha);
    rq.input('turno', mssql.NVarChar(50), encabezado.turno);
    rq.input('supervisor', mssql.NVarChar(200), encabezado.supervisor_nombre_auditoria);

    const insAud = await rq.query(`
      INSERT INTO dbo.auditorias (estacion_id, colaborador_id, fecha, turno, creado_en)
      OUTPUT INSERTED.auditoria_id
      VALUES (@estacion, @colab, @fecha, @turno, SYSDATETIME())
    `);

    const auditoria_id = insAud.recordset[0].auditoria_id;

    async function insertModulo(nombreTabla, data) {
      if (!data || Object.keys(data).length === 0) return;
      const campos = Object.keys(data);
      const columnas = ['auditoria_id', ...campos];
      const values = campos.map(c => `@${c}`).join(',');
      const request = new mssql.Request(tx);
      request.input('auditoria_id', mssql.Int, auditoria_id);
      campos.forEach(c => request.input(c, typeof data[c] === 'boolean' ? mssql.Bit : mssql.NVarChar(1000), data[c]));
      const sql = `INSERT INTO ${nombreTabla} (${columnas.join(',')}) VALUES (@auditoria_id,${values})`;
      await request.query(sql);
    }

    await insertModulo('dbo.protocolo_servicio_cliente', body.protocolo_servicio_cliente);
    await insertModulo('dbo.presentacion_personal', body.presentacion_personal);
    await insertModulo('dbo.politicas_garrafones', body.politicas_garrafones);
    await insertModulo('dbo.limpieza_area_modulo', body.limpieza_area_modulo);
    await insertModulo('dbo.formas_pago', body.formas_pago);
    await insertModulo('dbo.herramienta_trabajo', body.herramienta_trabajo);
    await insertModulo('dbo.protocolo_credito', body.protocolo_credito);
    await insertModulo('dbo.valores_relevantes', body.valores_relevantes);

    await tx.commit();
    res.json({ auditoria_id });
  } catch (err) {
    console.error('❌ Error en auditoría:', err);
    await tx.rollback();
    res.status(500).send('Error al guardar auditoría');
  }
});

// --- LISTAR auditorías con filtros ---
app.get('/api/auditorias', async (req, res) => {
  try {
    const { desde, hasta, nombre } = req.query;
    const p = await getPool();
    const r = await p.request()
      .input('desde', mssql.Date, desde || null)
      .input('hasta', mssql.Date, hasta || null)
      .input('nombre', mssql.NVarChar(200), nombre ? `%${nombre}%` : null)
      .query(`
        SELECT 
          a.auditoria_id,
          a.fecha,
          a.turno,
          est.nombre  AS estacion,
          col.nombre  AS colaborador,
          a.creado_en
        FROM dbo.auditorias a
        JOIN dbo.estaciones    est ON est.estacion_id    = a.estacion_id
        JOIN dbo.colaboradores col ON col.colaborador_id = a.colaborador_id
        WHERE 
          (@desde IS NULL OR a.fecha >= @desde) AND
          (@hasta IS NULL OR a.fecha <= @hasta) AND
          (@nombre IS NULL OR col.nombre LIKE @nombre)
        ORDER BY a.fecha DESC, a.auditoria_id DESC
      `);
    res.json(r.recordset);
  } catch (err) {
    console.error(err);
    res.status(500).send('Error al listar auditorías');
  }
});
// --- DETALLE de una auditoría (encabezado + todas las secciones) ---
// --- EXPORTAR A EXCEL ---
app.get('/api/auditorias/export-excel', async (req, res) => {
  try {
    const { desde, hasta, nombre } = req.query;
    const p = await getPool();
    const r = await p.request()
      .input('desde', mssql.Date, desde || null)
      .input('hasta', mssql.Date, hasta || null)
      .input('nombre', mssql.NVarChar(200), nombre ? `%${nombre}%` : null)
      .query(`
        SELECT 
          a.auditoria_id     AS ID,
          CONVERT(varchar(10), a.fecha, 120) AS Fecha,
          a.turno            AS Turno,
          est.nombre         AS Estacion,
          col.nombre         AS Colaborador,
          CONVERT(varchar(19), a.creado_en, 120) AS CreadoEn
        FROM dbo.auditorias a
        JOIN dbo.estaciones    est ON est.estacion_id    = a.estacion_id
        JOIN dbo.colaboradores col ON col.colaborador_id = a.colaborador_id
        WHERE 
          (@desde IS NULL OR a.fecha >= @desde) AND
          (@hasta IS NULL OR a.fecha <= @hasta) AND
          (@nombre IS NULL OR col.nombre LIKE @nombre)
        ORDER BY a.fecha DESC, a.auditoria_id DESC
      `);

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Auditorías');

    sheet.columns = Object.keys(r.recordset[0] || {}).map(k => ({ header: k, key: k }));
    r.recordset.forEach(row => sheet.addRow(row));

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="bitacora_auditorias.xlsx"');
    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error(err);
    res.status(500).send('Error al exportar Excel');
  }
});

app.get('/api/auditorias/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).send('ID inválido');

    const p = await getPool();

    // Encabezado
    const enc = await p.request()
      .input('id', mssql.Int, id)
      .query(`
        SELECT a.auditoria_id, a.fecha, a.turno, a.creado_en,
               est.nombre AS estacion, col.nombre AS colaborador
        FROM dbo.auditorias a
        JOIN dbo.estaciones est    ON est.estacion_id = a.estacion_id
        JOIN dbo.colaboradores col ON col.colaborador_id = a.colaborador_id
        WHERE a.auditoria_id = @id
      `);

    if (enc.recordset.length === 0) return res.status(404).send('No existe');

    // Módulos (mismas tablas que cuando guardas)
    const detailQueries = {
      protocolo_servicio_cliente: 'SELECT * FROM dbo.protocolo_servicio_cliente WHERE auditoria_id=@id',
      presentacion_personal:     'SELECT * FROM dbo.presentacion_personal     WHERE auditoria_id=@id',
      politicas_garrafones:      'SELECT * FROM dbo.politicas_garrafones      WHERE auditoria_id=@id',
      limpieza_area_modulo:      'SELECT * FROM dbo.limpieza_area_modulo      WHERE auditoria_id=@id',
      formas_pago:               'SELECT * FROM dbo.formas_pago               WHERE auditoria_id=@id',
      herramienta_trabajo:       'SELECT * FROM dbo.herramienta_trabajo       WHERE auditoria_id=@id',
      protocolo_credito:         'SELECT * FROM dbo.protocolo_credito         WHERE auditoria_id=@id',
      valores_relevantes:        'SELECT * FROM dbo.valores_relevantes        WHERE auditoria_id=@id'
    };

    const data = {};
    for (const [k, sql] of Object.entries(detailQueries)) {
      const rr = await p.request().input('id', mssql.Int, id).query(sql);
      data[k] = rr.recordset[0] || null;
    }

    res.json({ encabezado: enc.recordset[0], ...data });
  } catch (err) {
    console.error(err);
    res.status(500).send('Error al leer auditoría');
  }
});

// ---------- Servir UI ----------
app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ---------- Iniciar servidor ----------
// ---------- START ----------
const PORT = Number(process.env.PORT || 4001);                // Puerto fijo
const HOST = process.env.HOST || '127.0.0.1';      // IP local o del servidor

app.listen(PORT, HOST, () => {
  console.log(`✅ Servidor listo en http://${HOST}:${PORT}`);
});

