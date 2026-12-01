const path = require('path');
const fs = require('fs');
const https = require('https');
const os = require('os');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express = require('express');
const mssql = require('mssql');
const multer = require('multer');
const nodemailer = require('nodemailer');
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');

const app = express();

app.use(express.urlencoded({ extended: true, limit: '6mb' }));
app.use(express.json({ limit: '6mb' }));

const sqlConfig = {
  user: process.env.SQL_USER,
  password: process.env.SQL_PASSWORD,
  server: process.env.SQL_SERVER,
  port: Number(process.env.SQL_PORT || 1433),
  database: process.env.SQL_DATABASE,
  options: { encrypt: String(process.env.SQL_ENCRYPT || 'false').toLowerCase() === 'true', trustServerCertificate: String(process.env.SQL_TRUST_CERT || 'true').toLowerCase() === 'true' },
  pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
  connectionTimeout: 30000,
  requestTimeout: 60000
};

let pool = null;
let poolPromise = null;
let didInitDb = false;

// Evita conexiones SQL duplicadas cuando llegan varias peticiones al mismo tiempo.
// También impide devolver un pool antes de que termine de conectarse/inicializarse.
async function getPool() {
  if (pool && pool.connected) return pool;
  if (poolPromise) return poolPromise;

  poolPromise = (async () => {
    const nextPool = new mssql.ConnectionPool(sqlConfig);

    nextPool.on('error', (err) => {
      console.error('Error en pool SQL:', err.message);
      if (pool === nextPool) pool = null;
      poolPromise = null;
    });

    await nextPool.connect();

    if (!didInitDb) {
      await initDb(nextPool);
      didInitDb = true;
    }

    pool = nextPool;
    return nextPool;
  })();

  try {
    return await poolPromise;
  } catch (err) {
    pool = null;
    poolPromise = null;
    throw err;
  } finally {
    // Una vez resuelta, las llamadas normales usan `pool`.
    if (pool && pool.connected) poolPromise = null;
  }
}

const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(__dirname, 'uploads');

const TMP_DIR = path.join(UPLOADS_DIR, 'tmp');
const CHECKS_DIR = path.join(UPLOADS_DIR, 'checks');

fs.mkdirSync(TMP_DIR, { recursive: true });
fs.mkdirSync(CHECKS_DIR, { recursive: true });

app.use('/uploads', express.static(UPLOADS_DIR));

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, TMP_DIR),
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
      const safe = `${Date.now()}_${Math.random().toString(16).slice(2)}${ext}`;
      cb(null, safe);
    }
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = /^image\//i.test(file.mimetype || '');
    cb(ok ? null : new Error('Solo se permiten imágenes'), ok);
  }
});

async function moveFile(src, dest) {
  try {
    await fs.promises.rename(src, dest);
  } catch (err) {
    if (err && err.code === 'EXDEV') {
      await fs.promises.copyFile(src, dest);
      await fs.promises.unlink(src);
      return;
    }
    throw err;
  }
}

function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}


function splitEmails(value) {
  return String(value || '')
    .split(/[;,\n\r\t ]+/)
    .map(x => x.trim())
    .filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
}

function uniqueEmails(list) {
  const map = new Map();
  for (const email of list) {
    const key = String(email || '').trim().toLowerCase();
    if (key && !map.has(key)) map.set(key, String(email).trim());
  }
  return [...map.values()];
}

function getPendientesNotifyEmails(extra = '') {
  const pendientesEmails = splitEmails(process.env.PENDIENTES_NOTIFY_EMAILS);
  const fallbackEmails = splitEmails(process.env.DEFAULT_NOTIFY_EMAILS);

  return uniqueEmails([
    ...(pendientesEmails.length ? pendientesEmails : fallbackEmails),
    ...splitEmails(extra)
  ]);
}

function envBool(value, fallback = false) {
  const v = String(value ?? '').trim().toLowerCase();
  if (!v) return fallback;
  return ['1', 'true', 'yes', 'si', 'sí'].includes(v);
}

function getBaseUrl(req = null) {
  const fromEnv = String(process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (fromEnv) return fromEnv;

  // Permite pasar una URL ya calculada a las tareas posteriores a la respuesta,
  // sin conservar en memoria todo el objeto req (incluyendo body y archivos).
  if (typeof req === 'string') return req.trim().replace(/\/+$/, '');
  if (req) return `${req.protocol}://${req.get('host')}`.replace(/\/+$/, '');
  return '';
}

let mailTransporter = null;

function isMailConfigured() {
  return Boolean(
    String(process.env.SMTP_HOST || '').trim() &&
    String(process.env.SMTP_USER || '').trim() &&
    String(process.env.SMTP_PASS || '').trim() &&
    (getPendientesNotifyEmails().length || getEvaluacionesNotifyEmails().length)
  );
}

function getMailTransporter() {
  if (mailTransporter) return mailTransporter;

  const host = String(process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE == null
    ? port === 465
    : envBool(process.env.SMTP_SECURE, port === 465);
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '').trim();

  if (!host || !user || !pass) {
    throw new Error('SMTP no configurado. Revisa SMTP_HOST, SMTP_USER y SMTP_PASS.');
  }

  mailTransporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },

    // Un SMTP caído no debe dejar una operación esperando indefinidamente.
    connectionTimeout: Number(process.env.SMTP_CONNECTION_TIMEOUT_MS || 10000),
    greetingTimeout: Number(process.env.SMTP_GREETING_TIMEOUT_MS || 10000),
    socketTimeout: Number(process.env.SMTP_SOCKET_TIMEOUT_MS || 20000),

    // Reutiliza conexiones cuando se envían varios correos seguidos.
    pool: true,
    maxConnections: Number(process.env.SMTP_MAX_CONNECTIONS || 2),
    maxMessages: Number(process.env.SMTP_MAX_MESSAGES || 50)
  });

  return mailTransporter;
}

function getMailFrom() {
  const from = String(process.env.MAIL_FROM || '').trim();
  return from || String(process.env.SMTP_USER || '').trim();
}

function normalizeChecklistCode(code) {
  return String(code || '').trim().toUpperCase();
}

function getPendientesEmailChecklistCodes() {
  const raw = String(process.env.PENDIENTES_EMAIL_CHECKLIST_CODES || '').trim();

  // Compatibilidad: si no se configura nada, conserva el comportamiento anterior.
  // Para enviar correos de pendientes de todos los checklists usa:
  // PENDIENTES_EMAIL_CHECKLIST_CODES=*
  const values = raw
    ? raw.split(/[;,\n\r\t ]+/).map(normalizeChecklistCode).filter(Boolean)
    : ['ES_FUNC'];

  return [...new Set(values)];
}

function shouldSendPendienteEmailForChecklist(code) {
  const normalized = normalizeChecklistCode(code);
  const allowed = getPendientesEmailChecklistCodes();
  return allowed.includes('*') || allowed.includes(normalized);
}

async function getPendingEmailData(p, { checkId, itemId, note = null, status = null, photoUrl = null }) {
  const q = await p.request()
    .input('check_id', mssql.Int, Number(checkId))
    .input('item_id', mssql.Int, Number(itemId))
    .query(`
      SELECT TOP 1
        ch.id AS check_id,
        ch.[date],
        ch.shift,
        ch.score,
        ch.created_at,
        s.id AS station_id,
        s.name AS station_name,
        e.full_name AS employee_name,
        ch.checklist_id AS checklist_id,
        cl.code AS checklist_code,
        cl.name AS checklist_name,
        c.name AS category_name,
        i.id AS item_id,
        i.[text] AS item_text,
        a.complies AS answer_complies,
        a.observation AS answer_observation,
        a.photo_url AS answer_photo_url,
        pe.status AS pendiente_status,
        pe.note AS pendiente_note,
        po.status AS open_status,
        po.note AS open_note
      FROM dbo.checks ch
      JOIN dbo.stations s ON s.id = ch.station_id
      JOIN dbo.employees e ON e.id = ch.employee_id
      LEFT JOIN dbo.checklists cl ON cl.id = ch.checklist_id
      JOIN dbo.items i ON i.id = @item_id
      JOIN dbo.categories c ON c.id = i.category_id
      LEFT JOIN dbo.answers a ON a.check_id = ch.id AND a.item_id = i.id
      LEFT JOIN dbo.pendientes pe ON pe.check_id = ch.id AND pe.item_id = i.id
      LEFT JOIN dbo.pendientes_open po
        ON po.station_id = ch.station_id
       AND po.item_id = i.id
       AND (
          po.checklist_id = ch.checklist_id
          OR (po.checklist_id IS NULL AND ch.checklist_id IS NULL)
       )
      WHERE ch.id = @check_id;
    `);

  if (!q.recordset.length) return null;

  const row = q.recordset[0];
  return {
    ...row,
    status: status || row.open_status || row.pendiente_status || 'pendiente',
    note: note ?? row.open_note ?? row.pendiente_note ?? row.answer_observation ?? null,
    photo_url: photoUrl || row.answer_photo_url || null
  };
}

function buildPendingMailHtml(data, type, req = null) {
  const baseUrl = getBaseUrl(req);
  const detalleUrl = baseUrl
    ? `${baseUrl}/detalle.html?id=${encodeURIComponent(data.check_id)}&pendiente=${encodeURIComponent(data.item_id)}`
    : `/detalle.html?id=${encodeURIComponent(data.check_id)}&pendiente=${encodeURIComponent(data.item_id)}`;
  const pendientesUrl = baseUrl ? `${baseUrl}/pendientes` : '/pendientes';
  const photoUrl = data.photo_url && baseUrl && !String(data.photo_url).startsWith('http')
    ? `${baseUrl}${data.photo_url}`
    : data.photo_url;

  const title = type === 'revision' ? 'Se realizó el pendiente y fue enviado a revisión' : 'Tienes pendientes por atender';
  const badgeBg = type === 'revision' ? '#dcfce7' : '#fff7ed';
  const badgeBorder = type === 'revision' ? '#86efac' : '#fed7aa';
  const badgeColor = type === 'revision' ? '#166534' : '#c2410c';
  const actionButtons = type === 'revision'
    ? `
            <a href="${esc(detalleUrl)}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:12px 16px;border-radius:10px;font-weight:800;margin-right:8px;">Abrir pendiente realizado</a>
            <a href="${esc(pendientesUrl)}" style="display:inline-block;background:#111827;color:#fff;text-decoration:none;padding:12px 16px;border-radius:10px;font-weight:800;">Ver pendientes</a>
      `
    : `
            <a href="${esc(pendientesUrl)}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:12px 16px;border-radius:10px;font-weight:800;margin-right:8px;">Abrir pendientes</a>
            <a href="${esc(detalleUrl)}" style="display:inline-block;background:#111827;color:#fff;text-decoration:none;padding:12px 16px;border-radius:10px;font-weight:800;">Ver detalle</a>
      `;

  return `
    <div style="margin:0;padding:24px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827;">
      <div style="max-width:760px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
        <div style="background:#111827;color:#ffffff;padding:18px 22px;">
          <div style="font-size:18px;font-weight:800;">Checklist Estaciones</div>
          <div style="font-size:13px;opacity:.85;margin-top:4px;">Notificación automática de pendientes</div>
        </div>
        <div style="padding:22px;">
          <div style="display:inline-block;background:${badgeBg};border:1px solid ${badgeBorder};color:${badgeColor};font-weight:800;border-radius:999px;padding:8px 12px;margin-bottom:18px;">
            ${esc(title)}
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:14px;">
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;width:170px;">Check</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">#${esc(data.check_id)}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Estación</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(data.station_name)}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Checklist</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(data.checklist_name || data.checklist_code || '')}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Empleado</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(data.employee_name)}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Turno</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(String(data.shift || '').toUpperCase())}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Categoría</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(data.category_name)}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Pendiente</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(data.item_text)}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Observación</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(data.note || '-')}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Estado</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(String(data.status || '').toUpperCase())}</td></tr>
          </table>
          ${photoUrl ? `<div style="margin-top:18px;"><div style="font-weight:800;margin-bottom:8px;">Evidencia</div><a href="${esc(photoUrl)}" style="color:#2563eb;font-weight:800;">Ver fotografía</a></div>` : ''}
          <div style="margin-top:24px;">
            ${actionButtons}
          </div>
        </div>
      </div>
    </div>
  `;
}

async function sendPendingEmail({ type, checkId, itemId, note = null, status = null, photoUrl = null, req = null }) {
  const p = await getPool();
  const data = await getPendingEmailData(p, { checkId, itemId, note, status, photoUrl });
  if (!data) return { sent: false, skipped: true, error: 'No se encontró información del pendiente' };

  if (!shouldSendPendienteEmailForChecklist(data.checklist_code)) {
    return {
      sent: false,
      skipped: true,
      error: null,
      reason: `Correo de pendiente desactivado para ${data.checklist_code || 'sin checklist'}`
    };
  }

  const to = getPendientesNotifyEmails();
  if (!to.length) return { sent: false, skipped: true, error: 'PENDIENTES_NOTIFY_EMAILS vacío y DEFAULT_NOTIFY_EMAILS vacío' };
  if (!isMailConfigured()) return { sent: false, skipped: true, error: 'Correo no configurado' };

  const title = type === 'revision' ? 'Se realizó el pendiente' : 'Nuevo pendiente';
  const subject = `${title} - ${data.station_name || 'Estación'} - Check #${data.check_id}`;

  await getMailTransporter().sendMail({
    from: getMailFrom(),
    to: to.join(','),
    subject,
    html: buildPendingMailHtml(data, type, req)
  });

  return { sent: true, skipped: false, error: null, to };
}

async function sendPendingEmailSafe(args) {
  try {
    return await sendPendingEmail(args);
  } catch (err) {
    console.error('Error enviando correo de pendiente:', err.message);
    return { sent: false, skipped: false, error: err.message };
  }
}

function formatMailDate(value) {
  if (!value) return '';
  try {
    return new Date(value).toISOString().slice(0, 10);
  } catch {
    return String(value || '').slice(0, 10);
  }
}

function pendingDetailUrl(baseUrl, checkId, itemId) {
  const pathUrl = `/detalle.html?id=${encodeURIComponent(checkId)}&pendiente=${encodeURIComponent(itemId)}`;
  return baseUrl ? `${baseUrl}${pathUrl}` : pathUrl;
}

async function getOpenPendingsForStationEmail(p, { stationId, eventRows = [] }) {
  const eventByItem = new Map();
  for (const ev of eventRows || []) {
    eventByItem.set(Number(ev.item_id), ev);
  }

  const q = await p.request()
    .input('station_id', mssql.Int, Number(stationId))
    .query(`
      SELECT
        po.id AS pendiente_id,
        po.status,
        po.note,
        po.opened_check_id,
        po.last_check_id,
        po.opened_at,
        po.updated_at,
        s.id AS station_id,
        s.name AS station_name,
        cl.id AS checklist_id,
        cl.code AS checklist_code,
        cl.name AS checklist_name,
        ch.id AS check_id,
        ch.[date],
        ch.shift,
        ch.score,
        ch.created_at,
        e.full_name AS employee_name,
        c.name AS category_name,
        i.id AS item_id,
        i.[text] AS item_text,
        a.complies AS answer_complies,
        a.observation AS answer_observation,
        a.photo_url AS answer_photo_url
      FROM dbo.pendientes_open po
      JOIN dbo.stations s ON s.id = po.station_id
      LEFT JOIN dbo.checklists cl ON cl.id = po.checklist_id
      JOIN dbo.items i ON i.id = po.item_id
      JOIN dbo.categories c ON c.id = i.category_id
      LEFT JOIN dbo.checks ch ON ch.id = po.last_check_id
      LEFT JOIN dbo.employees e ON e.id = ch.employee_id
      LEFT JOIN dbo.answers a ON a.check_id = po.last_check_id AND a.item_id = po.item_id
      WHERE po.station_id = @station_id
        AND po.status IN (N'pendiente', N'revision')
      ORDER BY
        CASE WHEN po.status = N'pendiente' THEN 0 ELSE 1 END,
        ISNULL(cl.name, N''),
        c.id,
        i.order_index,
        i.id;
    `);

  const rows = q.recordset.map(row => {
    const ev = eventByItem.get(Number(row.item_id));
    return {
      ...row,
      // is_new solo marca los pendientes que nacieron en esta evaluación.
      // Los pendientes anteriores van en el mismo resumen como ABIERTOS.
      is_new: ev ? ev.isNew !== false : false,
      status: ev?.status || row.status || 'pendiente',
      note: ev?.note ?? row.note ?? row.answer_observation ?? null,
      photo_url: ev?.photoUrl || ev?.photo_url || row.answer_photo_url || null
    };
  });

  // Respaldo: si todavía no aparece en pendientes_open por alguna razón,
  // agrega el evento nuevo para que no se pierda del correo.
  const existingItems = new Set(rows.map(r => Number(r.item_id)));
  for (const ev of eventRows || []) {
    if (existingItems.has(Number(ev.item_id))) continue;
    rows.push({
      ...ev,
      pendiente_id: null,
      opened_check_id: ev.check_id,
      last_check_id: ev.check_id,
      check_id: ev.check_id,
      is_new: ev.isNew !== false,
      status: ev.status || 'pendiente',
      note: ev.note ?? null,
      photo_url: ev.photoUrl || ev.photo_url || null
    });
  }

  return rows;
}

function buildStationPendingMailHtml(group, req = null) {
  const baseUrl = getBaseUrl(req);
  const pendientesUrl = baseUrl ? `${baseUrl}/pendientes` : '/pendientes';
  const rows = Array.isArray(group.rows) ? group.rows : [];
  const newCount = rows.filter(x => x.is_new).length;
  const stationName = group.station_name || rows[0]?.station_name || 'Estación';
  const triggerCheckId = group.check_id || rows.find(x => x.is_new)?.check_id || rows[0]?.check_id || '';
  const triggerEmployee = group.employee_name || rows.find(x => x.is_new)?.employee_name || rows[0]?.employee_name || '';
  const triggerShift = group.shift || rows.find(x => x.is_new)?.shift || rows[0]?.shift || '';
  const triggerDate = formatMailDate(group.date || rows.find(x => x.is_new)?.date || rows[0]?.date);
  const totalPendientes = rows.length;
  const titleText = `${stationName} tienes ${totalPendientes} pendiente(s)`;

  const rowsHtml = rows.length
    ? rows.map(row => {
        const checkId = row.last_check_id || row.check_id || triggerCheckId;
        const itemId = row.item_id;
        const detalleUrl = checkId && itemId ? pendingDetailUrl(baseUrl, checkId, itemId) : pendientesUrl;
        const rawPhotoUrl = row.photo_url || row.answer_photo_url || null;
        const photoUrl = rawPhotoUrl && baseUrl && !String(rawPhotoUrl).startsWith('http')
          ? `${baseUrl}${rawPhotoUrl}`
          : rawPhotoUrl;
        const badge = row.is_new
          ? '<span style="display:inline-block;background:#fee2e2;color:#991b1b;border:1px solid #fecaca;border-radius:999px;padding:3px 8px;font-size:12px;font-weight:800;">NUEVO</span>'
          : '<span style="display:inline-block;background:#e5e7eb;color:#374151;border:1px solid #d1d5db;border-radius:999px;padding:3px 8px;font-size:12px;font-weight:800;">ABIERTO</span>';

        return `
          <tr>
            <td style="padding:10px;border-bottom:1px solid #e5e7eb;vertical-align:top;white-space:nowrap;">${badge}</td>
            <td style="padding:10px;border-bottom:1px solid #e5e7eb;vertical-align:top;">
              <div style="font-weight:800;color:#111827;">${esc(row.checklist_name || row.checklist_code || 'Checklist')}</div>
              <div style="margin-top:3px;color:#374151;"><b>${esc(row.category_name || '')}</b></div>
              <div>${esc(row.item_text || '')}</div>
              ${row.note ? `<div style="margin-top:4px;color:#6b7280;"><b>Obs:</b> ${esc(row.note)}</div>` : ''}
              <div style="margin-top:5px;font-size:12px;color:#6b7280;">Estado: ${esc(String(row.status || '').toUpperCase())} · Check #${esc(checkId || '-')}</div>
              <div style="margin-top:8px;">
                <a href="${esc(detalleUrl)}" style="color:#2563eb;font-weight:800;text-decoration:none;">Ver detalle</a>
                ${photoUrl ? ` &nbsp;|&nbsp; <a href="${esc(photoUrl)}" style="color:#2563eb;font-weight:800;text-decoration:none;">Ver evidencia</a>` : ''}
              </div>
            </td>
          </tr>
        `;
      }).join('')
    : `
        <tr>
          <td style="padding:12px;border-bottom:1px solid #e5e7eb;">No hay pendientes abiertos para esta estación.</td>
        </tr>
      `;

  return `
    <div style="margin:0;padding:24px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827;">
      <div style="max-width:860px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
        <div style="background:#111827;color:#ffffff;padding:18px 22px;">
          <div style="font-size:18px;font-weight:800;">${esc(titleText)}</div>
          <div style="font-size:13px;opacity:.85;margin-top:4px;">Resumen automático de pendientes por estación</div>
        </div>
        <div style="padding:22px;">
          <div style="display:inline-block;background:#fff7ed;border:1px solid #fed7aa;color:#c2410c;font-weight:800;border-radius:999px;padding:8px 12px;margin-bottom:18px;">
            ${esc(stationName)} tiene ${esc(totalPendientes)} pendiente(s) abierto(s) · ${esc(newCount)} nuevo(s) en esta evaluación
          </div>

          <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:18px;">
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;width:180px;">Estación</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(stationName)}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Total pendientes</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(totalPendientes)}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Pendientes nuevos</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(newCount)}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Check actual</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">#${esc(triggerCheckId || '-')}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Fecha</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(triggerDate || '-')}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Empleado</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(triggerEmployee || '-')}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Turno</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(String(triggerShift || '-').toUpperCase())}</td></tr>
          </table>

          <div style="font-size:15px;font-weight:800;margin-bottom:8px;">Pendientes de la estación</div>
          <table style="width:100%;border-collapse:collapse;font-size:14px;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">
            ${rowsHtml}
          </table>

          <div style="margin-top:24px;">
            <a href="${esc(pendientesUrl)}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:12px 16px;border-radius:10px;font-weight:800;margin-right:8px;">Abrir pendientes</a>
          </div>
        </div>
      </div>
    </div>
  `;
}

async function sendPendingEmailEvents(events, req = null) {
  const list = Array.isArray(events) ? events.filter(Boolean) : [];
  if (!list.length) return [];

  const p = await getPool();
  const to = getPendientesNotifyEmails();
  if (!to.length) return [{ sent: false, skipped: true, error: 'PENDIENTES_NOTIFY_EMAILS vacío y DEFAULT_NOTIFY_EMAILS vacío' }];
  if (!isMailConfigured()) return [{ sent: false, skipped: true, error: 'Correo no configurado' }];

  const groups = new Map();
  const skipped = [];

  for (const ev of list) {
    const data = await getPendingEmailData(p, ev);
    if (!data) {
      skipped.push({ sent: false, skipped: true, error: 'No se encontró información del pendiente', event: ev });
      continue;
    }

    if (!shouldSendPendienteEmailForChecklist(data.checklist_code)) {
      skipped.push({
        sent: false,
        skipped: true,
        error: null,
        reason: `Correo de pendiente desactivado para ${data.checklist_code || 'sin checklist'}`
      });
      continue;
    }

    // Solo dispara correo cuando el pendiente es nuevo.
    // El resumen que se manda incluye también los pendientes anteriores de la estación.
    if (ev.isNew === false) continue;

    const stationId = Number(data.station_id || 0);
    const key = String(stationId);

    if (!groups.has(key)) {
      groups.set(key, {
        station_id: stationId,
        station_name: data.station_name,
        check_id: data.check_id,
        date: data.date,
        shift: data.shift,
        employee_name: data.employee_name,
        eventRows: []
      });
    }

    groups.get(key).eventRows.push({
      ...data,
      ...ev,
      item_id: data.item_id,
      check_id: data.check_id,
      station_id: data.station_id,
      station_name: data.station_name,
      checklist_id: data.checklist_id,
      checklist_code: data.checklist_code,
      checklist_name: data.checklist_name,
      category_name: data.category_name,
      item_text: data.item_text,
      note: ev.note ?? data.note ?? null,
      status: ev.status || data.status || 'pendiente',
      photo_url: ev.photoUrl || ev.photo_url || data.photo_url || null,
      photoUrl: ev.photoUrl || ev.photo_url || data.photo_url || null,
      isNew: true
    });
  }

  const results = [...skipped];

  for (const group of groups.values()) {
    try {
      const rows = await getOpenPendingsForStationEmail(p, {
        stationId: group.station_id,
        eventRows: group.eventRows
      });

      const newCount = rows.filter(x => x.is_new).length || group.eventRows.length;
      const stationName = group.station_name || rows[0]?.station_name || 'Estación';
      const subject = `${stationName} tienes ${rows.length} pendiente(s)`;

      await getMailTransporter().sendMail({
        from: getMailFrom(),
        to: to.join(','),
        subject,
        html: buildStationPendingMailHtml({ ...group, rows }, req)
      });

      results.push({
        sent: true,
        skipped: false,
        error: null,
        to,
        station_id: group.station_id,
        station_name: stationName,
        new_count: newCount,
        open_count: rows.length
      });
    } catch (err) {
      console.error('Error enviando correo consolidado de pendientes por estación:', err.message);
      results.push({ sent: false, skipped: false, error: err.message, station_id: group.station_id });
    }
  }

  return results;
}


function getEvaluacionesNotifyEmails(extra = '') {
  const evaluacionesEmails = splitEmails(process.env.EVALUACIONES_NOTIFY_EMAILS);
  const fallbackEmails = splitEmails(process.env.DEFAULT_NOTIFY_EMAILS);

  return uniqueEmails([
    ...(evaluacionesEmails.length ? evaluacionesEmails : fallbackEmails),
    ...splitEmails(extra)
  ]);
}

function isSmtpConfigured() {
  return Boolean(
    String(process.env.SMTP_HOST || '').trim() &&
    String(process.env.SMTP_USER || '').trim() &&
    String(process.env.SMTP_PASS || '').trim()
  );
}

async function getEvaluationEmailData(p, checkId) {
  const headQ = await p.request()
    .input('id', mssql.Int, Number(checkId))
    .query(`
      SELECT TOP 1
        ch.id,
        ch.[date],
        ch.shift,
        ch.score,
        ch.observations,
        ch.created_at,
        s.name AS station_name,
        e.full_name AS employee_name,
        cl.name AS checklist_name,
        cl.code AS checklist_code,
        ISNULL(aAgg.total, 0) AS total,
        ISNULL(aAgg.ok, 0) AS ok,
        ISNULL(aAgg.bad, 0) AS bad
      FROM dbo.checks ch
      JOIN dbo.stations s ON s.id = ch.station_id
      JOIN dbo.employees e ON e.id = ch.employee_id
      LEFT JOIN dbo.checklists cl ON cl.id = ch.checklist_id
      OUTER APPLY (
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN a.complies = 1 THEN 1 ELSE 0 END) AS ok,
          SUM(CASE WHEN a.complies = 0 THEN 1 ELSE 0 END) AS bad
        FROM dbo.answers a
        WHERE a.check_id = ch.id
      ) aAgg
      WHERE ch.id = @id;
    `);

  if (!headQ.recordset.length) return null;

  const badQ = await p.request()
    .input('id', mssql.Int, Number(checkId))
    .query(`
      SELECT
        c.name AS category_name,
        i.[text] AS item_text,
        a.observation,
        a.photo_url
      FROM dbo.answers a
      JOIN dbo.items i ON i.id = a.item_id
      JOIN dbo.categories c ON c.id = i.category_id
      WHERE a.check_id = @id
        AND a.complies = 0
      ORDER BY c.id, i.order_index, i.id;
    `);

  return {
    head: headQ.recordset[0],
    noCumple: badQ.recordset || []
  };
}

function buildEvaluationMailHtml(data, req = null) {
  const h = data.head;
  const noCumple = Array.isArray(data.noCumple) ? data.noCumple : [];
  const baseUrl = getBaseUrl(req);
  const bitacoraUrl = baseUrl
    ? `${baseUrl}/bitacora.html?id=${encodeURIComponent(h.id)}`
    : `/bitacora.html?id=${encodeURIComponent(h.id)}`;
  const detalleUrl = baseUrl
    ? `${baseUrl}/detalle.html?id=${encodeURIComponent(h.id)}`
    : `/detalle.html?id=${encodeURIComponent(h.id)}`;

  const badCount = Number(h.bad || 0);
  const tieneNoCumple = badCount > 0;
  const fecha = h.date ? new Date(h.date).toISOString().slice(0, 10) : '';

  const noCumpleHtml = tieneNoCumple
    ? `
      <div style="margin-top:18px;padding:14px;border-radius:12px;background:#fee2e2;border:1px solid #fecaca;color:#991b1b;">
        <div style="font-weight:800;margin-bottom:8px;">Puntos con NO CUMPLE: ${esc(badCount)}</div>
        <ul style="margin:0;padding-left:20px;">
          ${noCumple.map(x => `
            <li style="margin-bottom:9px;">
              <b>${esc(x.category_name || '')}</b>: ${esc(x.item_text || '')}
              ${x.observation ? `<br><span style="color:#7f1d1d;">Obs: ${esc(x.observation)}</span>` : ''}
            </li>
          `).join('')}
        </ul>
      </div>
    `
    : `
      <div style="margin-top:18px;padding:14px;border-radius:12px;background:#dcfce7;border:1px solid #86efac;color:#166534;font-weight:800;">
        La evaluación no tiene puntos en NO CUMPLE.
      </div>
    `;

  return `
    <div style="margin:0;padding:24px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827;">
      <div style="max-width:780px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
        <div style="background:#111827;color:#ffffff;padding:18px 22px;">
          <div style="font-size:18px;font-weight:800;">Checklist Estaciones</div>
          <div style="font-size:13px;opacity:.85;margin-top:4px;">Notificación automática de evaluación realizada</div>
        </div>
        <div style="padding:22px;">
          <div style="display:inline-block;background:#eff6ff;border:1px solid #bfdbfe;color:#1e40af;font-weight:800;border-radius:999px;padding:8px 12px;margin-bottom:18px;">
            Se realizó una evaluación
          </div>

          <table style="width:100%;border-collapse:collapse;font-size:14px;">
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;width:180px;">Folio</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">#${esc(h.id)}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Quién la realizó</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(h.employee_name || '')}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Fecha</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(fecha)}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Estación</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(h.station_name || '')}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Turno</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(String(h.shift || '').toUpperCase())}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Checklist</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(h.checklist_name || h.checklist_code || '')}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Calificación</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${h.score == null ? '—' : esc(String(h.score) + '%')}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Resultado</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${tieneNoCumple ? `Tiene ${esc(badCount)} punto(s) en NO CUMPLE` : 'Todo cumple'}</td></tr>
          </table>

          ${noCumpleHtml}

          <div style="margin-top:24px;">
            <a href="${esc(bitacoraUrl)}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:12px 16px;border-radius:10px;font-weight:800;margin-right:8px;">Ver más en bitácora</a>
            <a href="${esc(detalleUrl)}" style="display:inline-block;background:#111827;color:#fff;text-decoration:none;padding:12px 16px;border-radius:10px;font-weight:800;">Abrir detalle</a>
          </div>
        </div>
      </div>
    </div>
  `;
}

async function getEvaluationSummaryEmailData(p, checkId) {
  const headQ = await p.request()
    .input('id', mssql.Int, Number(checkId))
    .query(`
      SELECT TOP 1
        ch.id,
        ch.station_id,
        ch.checklist_id,
        ch.[date],
        ch.shift,
        ch.score,
        ch.observations,
        ch.created_at,
        s.name AS station_name,
        e.full_name AS employee_name,
        cl.name AS checklist_name,
        cl.code AS checklist_code
      FROM dbo.checks ch
      JOIN dbo.stations s ON s.id = ch.station_id
      JOIN dbo.employees e ON e.id = ch.employee_id
      LEFT JOIN dbo.checklists cl ON cl.id = ch.checklist_id
      WHERE ch.id = @id;
    `);

  if (!headQ.recordset.length) return null;
  const head = headQ.recordset[0];
  const dateOnly = formatMailDate(head.date);

  const evalQ = await p.request()
    .input('station_id', mssql.Int, Number(head.station_id))
    .input('date', mssql.Date, new Date(dateOnly))
    .query(`
      SELECT
        ch.id,
        ch.station_id,
        ch.checklist_id,
        ch.[date],
        ch.shift,
        ch.score,
        ch.observations,
        ch.created_at,
        s.name AS station_name,
        e.full_name AS employee_name,
        cl.name AS checklist_name,
        cl.code AS checklist_code,
        ISNULL(aAgg.total, 0) AS total,
        ISNULL(aAgg.ok, 0) AS ok,
        ISNULL(aAgg.bad, 0) AS bad
      FROM dbo.checks ch
      JOIN dbo.stations s ON s.id = ch.station_id
      JOIN dbo.employees e ON e.id = ch.employee_id
      LEFT JOIN dbo.checklists cl ON cl.id = ch.checklist_id
      OUTER APPLY (
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN a.complies = 1 THEN 1 ELSE 0 END) AS ok,
          SUM(CASE WHEN a.complies = 0 THEN 1 ELSE 0 END) AS bad
        FROM dbo.answers a
        WHERE a.check_id = ch.id
      ) aAgg
      WHERE ch.station_id = @station_id
        AND CONVERT(date, ch.[date]) = @date
      ORDER BY ch.created_at DESC, ch.id DESC;
    `);

  const badQ = await p.request()
    .input('station_id', mssql.Int, Number(head.station_id))
    .input('date', mssql.Date, new Date(dateOnly))
    .query(`
      SELECT
        ch.id AS check_id,
        c.name AS category_name,
        i.[text] AS item_text,
        a.observation,
        a.photo_url
      FROM dbo.checks ch
      JOIN dbo.answers a ON a.check_id = ch.id
      JOIN dbo.items i ON i.id = a.item_id
      JOIN dbo.categories c ON c.id = i.category_id
      WHERE ch.station_id = @station_id
        AND CONVERT(date, ch.[date]) = @date
        AND a.complies = 0
      ORDER BY ch.created_at DESC, ch.id DESC, c.id, i.order_index, i.id;
    `);

  const noCumpleByCheck = new Map();
  for (const row of badQ.recordset || []) {
    const key = Number(row.check_id);
    if (!noCumpleByCheck.has(key)) noCumpleByCheck.set(key, []);
    noCumpleByCheck.get(key).push(row);
  }

  return {
    head,
    date: dateOnly,
    evaluations: evalQ.recordset || [],
    noCumpleByCheck
  };
}

function buildEvaluationSummaryMailHtml(data, req = null) {
  const baseUrl = getBaseUrl(req);
  const bitacoraUrl = baseUrl ? `${baseUrl}/bitacora` : '/bitacora';
  const h = data.head || {};
  const evaluations = Array.isArray(data.evaluations) ? data.evaluations : [];
  const stationName = h.station_name || evaluations[0]?.station_name || 'Estación';
  const dateText = data.date || formatMailDate(h.date);
  const totalEvaluaciones = evaluations.length;
  const totalConNoCumple = evaluations.filter(x => Number(x.bad || 0) > 0).length;
  const totalNoCumple = evaluations.reduce((sum, x) => sum + Number(x.bad || 0), 0);
  const titleText = `${stationName} tiene ${totalEvaluaciones} evaluación(es) realizada(s) hoy`;

  const evaluationsHtml = evaluations.length
    ? evaluations.map(ev => {
        const bad = Number(ev.bad || 0);
        const detalleUrl = baseUrl
          ? `${baseUrl}/detalle.html?id=${encodeURIComponent(ev.id)}`
          : `/detalle.html?id=${encodeURIComponent(ev.id)}`;
        const bitacoraCheckUrl = baseUrl
          ? `${baseUrl}/bitacora.html?id=${encodeURIComponent(ev.id)}`
          : `/bitacora.html?id=${encodeURIComponent(ev.id)}`;
        const isTrigger = Number(ev.id) === Number(h.id);
        const badge = isTrigger
          ? '<span style="display:inline-block;background:#dbeafe;color:#1e40af;border:1px solid #bfdbfe;border-radius:999px;padding:3px 8px;font-size:12px;font-weight:800;">NUEVA</span>'
          : '<span style="display:inline-block;background:#e5e7eb;color:#374151;border:1px solid #d1d5db;border-radius:999px;padding:3px 8px;font-size:12px;font-weight:800;">ANTERIOR</span>';
        const resultBadge = bad > 0
          ? `<span style="display:inline-block;background:#fee2e2;color:#991b1b;border:1px solid #fecaca;border-radius:999px;padding:3px 8px;font-size:12px;font-weight:800;">${esc(bad)} NO CUMPLE</span>`
          : '<span style="display:inline-block;background:#dcfce7;color:#166534;border:1px solid #86efac;border-radius:999px;padding:3px 8px;font-size:12px;font-weight:800;">TODO CUMPLE</span>';
        const noCumple = data.noCumpleByCheck?.get(Number(ev.id)) || [];
        const noCumpleHtml = noCumple.length
          ? `
            <div style="margin-top:10px;padding:10px;border-radius:10px;background:#fef2f2;border:1px solid #fecaca;color:#7f1d1d;">
              <div style="font-weight:800;margin-bottom:6px;">Puntos con NO CUMPLE</div>
              <ul style="margin:0;padding-left:18px;">
                ${noCumple.map(x => `
                  <li style="margin-bottom:6px;">
                    <b>${esc(x.category_name || '')}</b>: ${esc(x.item_text || '')}
                    ${x.observation ? `<br><span>Obs: ${esc(x.observation)}</span>` : ''}
                  </li>
                `).join('')}
              </ul>
            </div>
          `
          : '';

        return `
          <tr>
            <td style="padding:10px;border-bottom:1px solid #e5e7eb;vertical-align:top;white-space:nowrap;">${badge}</td>
            <td style="padding:10px;border-bottom:1px solid #e5e7eb;vertical-align:top;">
              <div style="font-size:15px;font-weight:800;color:#111827;">Evaluación #${esc(ev.id)}</div>
              <div style="margin-top:4px;color:#374151;">${esc(ev.checklist_name || ev.checklist_code || 'Checklist')}</div>
              <div style="margin-top:4px;color:#374151;">
                Empleado: <b>${esc(ev.employee_name || '-')}</b> · Turno: <b>${esc(String(ev.shift || '-').toUpperCase())}</b> · Calificación: <b>${ev.score == null ? '—' : esc(String(ev.score) + '%')}</b>
              </div>
              <div style="margin-top:8px;">${resultBadge}</div>
              ${noCumpleHtml}
              <div style="margin-top:10px;">
                <a href="${esc(detalleUrl)}" style="color:#2563eb;font-weight:800;text-decoration:none;">Abrir detalle</a>
                &nbsp;|&nbsp;
                <a href="${esc(bitacoraCheckUrl)}" style="color:#2563eb;font-weight:800;text-decoration:none;">Ver en bitácora</a>
              </div>
            </td>
          </tr>
        `;
      }).join('')
    : `
      <tr>
        <td style="padding:12px;border-bottom:1px solid #e5e7eb;">No hay evaluaciones registradas para esta estación en la fecha indicada.</td>
      </tr>
    `;

  return `
    <div style="margin:0;padding:24px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827;">
      <div style="max-width:880px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
        <div style="background:#111827;color:#ffffff;padding:18px 22px;">
          <div style="font-size:18px;font-weight:800;">${esc(titleText)}</div>
          <div style="font-size:13px;opacity:.85;margin-top:4px;">Resumen automático de evaluaciones por estación</div>
        </div>
        <div style="padding:22px;">
          <div style="display:inline-block;background:#eff6ff;border:1px solid #bfdbfe;color:#1e40af;font-weight:800;border-radius:999px;padding:8px 12px;margin-bottom:18px;">
            ${esc(stationName)} · ${esc(totalEvaluaciones)} evaluación(es) · ${esc(totalConNoCumple)} con NO CUMPLE · ${esc(totalNoCumple)} punto(s) en NO CUMPLE
          </div>

          <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:18px;">
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;width:190px;">Estación</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(stationName)}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Fecha</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(dateText || '-')}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Última evaluación</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">#${esc(h.id || '-')}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Total evaluaciones</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(totalEvaluaciones)}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e5e7eb;font-weight:800;">Evaluaciones con NO CUMPLE</td><td style="padding:9px;border-bottom:1px solid #e5e7eb;">${esc(totalConNoCumple)}</td></tr>
          </table>

          <div style="font-size:15px;font-weight:800;margin-bottom:8px;">Evaluaciones de la estación</div>
          <table style="width:100%;border-collapse:collapse;font-size:14px;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">
            ${evaluationsHtml}
          </table>

          <div style="margin-top:24px;">
            <a href="${esc(bitacoraUrl)}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:12px 16px;border-radius:10px;font-weight:800;margin-right:8px;">Ver bitácora</a>
          </div>
        </div>
      </div>
    </div>
  `;
}

async function sendEvaluationEmail({ checkId, req = null }) {
  const to = getEvaluacionesNotifyEmails();
  if (!to.length) return { sent: false, skipped: true, error: 'EVALUACIONES_NOTIFY_EMAILS vacío y DEFAULT_NOTIFY_EMAILS vacío' };
  if (!isSmtpConfigured()) return { sent: false, skipped: true, error: 'SMTP no configurado' };

  const p = await getPool();
  const data = await getEvaluationSummaryEmailData(p, checkId);
  if (!data) return { sent: false, skipped: true, error: 'No se encontró información de la evaluación' };

  const stationName = data.head?.station_name || data.evaluations?.[0]?.station_name || 'Estación';
  const totalEvaluaciones = Array.isArray(data.evaluations) ? data.evaluations.length : 0;
  const subject = `${stationName} tiene ${totalEvaluaciones} evaluación(es) realizada(s) hoy`;

  await getMailTransporter().sendMail({
    from: getMailFrom(),
    to: to.join(','),
    subject,
    html: buildEvaluationSummaryMailHtml(data, req)
  });

  return {
    sent: true,
    skipped: false,
    error: null,
    to,
    station_id: data.head?.station_id,
    station_name: stationName,
    evaluation_count: totalEvaluaciones
  };
}

function getEvaluationEmailDelayMs() {
  const raw = String(process.env.EVALUACIONES_EMAIL_DELAY_MS || '').trim();

  // Por defecto espera 90 segundos para agrupar varias evaluaciones seguidas
  // de la misma estación y fecha en un solo resumen actualizado.
  if (!raw) return 90000;

  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return 90000;
  return Math.round(value);
}

const evaluationEmailTimers = new Map();

async function getEvaluationEmailScheduleKey(p, checkId) {
  const q = await p.request()
    .input('id', mssql.Int, Number(checkId))
    .query(`
      SELECT TOP 1
        ch.id,
        ch.station_id,
        CONVERT(varchar(10), ch.[date], 23) AS date_key,
        s.name AS station_name
      FROM dbo.checks ch
      JOIN dbo.stations s ON s.id = ch.station_id
      WHERE ch.id = @id;
    `);

  return q.recordset[0] || null;
}

async function sendEvaluationEmailSafe(args) {
  try {
    const delayMs = getEvaluationEmailDelayMs();

    if (delayMs <= 0) {
      return await sendEvaluationEmail(args);
    }

    const p = await getPool();
    const keyInfo = await getEvaluationEmailScheduleKey(p, args.checkId);
    if (!keyInfo) return await sendEvaluationEmail(args);

    const key = `${keyInfo.station_id}:${keyInfo.date_key}`;
    const prev = evaluationEmailTimers.get(key);
    if (prev?.timer) clearTimeout(prev.timer);

    const timer = setTimeout(async () => {
      const scheduled = evaluationEmailTimers.get(key);
      evaluationEmailTimers.delete(key);
      if (!scheduled) return;

      try {
        const r = await sendEvaluationEmail({ checkId: scheduled.checkId, req: scheduled.req });
        if (r?.error) console.error('No se pudo enviar correo agrupado de evaluación:', r.error);
      } catch (err) {
        console.error('Error enviando correo agrupado de evaluación:', err.message);
      }
    }, delayMs);

    evaluationEmailTimers.set(key, {
      timer,
      checkId: args.checkId,
      req: args.req || null,
      station_id: keyInfo.station_id,
      station_name: keyInfo.station_name,
      date_key: keyInfo.date_key
    });

    return {
      sent: false,
      skipped: false,
      scheduled: true,
      error: null,
      delay_ms: delayMs,
      station_id: keyInfo.station_id,
      station_name: keyInfo.station_name,
      date: keyInfo.date_key
    };
  } catch (err) {
    console.error('Error programando correo de evaluación:', err.message);
    return { sent: false, skipped: false, error: err.message };
  }
}


function queuePostCommitNotifications({ pendingEmailEvents, checkId, baseUrl }) {
  // No se espera esta tarea: el navegador ya puede abrir el detalle.
  setImmediate(() => {
    void (async () => {
      try {
        if (Array.isArray(pendingEmailEvents) && pendingEmailEvents.length) {
          const results = await sendPendingEmailEvents(pendingEmailEvents, baseUrl || null);
          const errors = results.filter(x => x && x.error);
          if (errors.length) {
            console.error(
              'No se pudieron enviar algunos correos de pendientes:',
              errors.map(x => x.error).join(' | ')
            );
          }
        }

        const evaluationEmail = await sendEvaluationEmailSafe({
          checkId,
          req: baseUrl || null
        });

        if (evaluationEmail?.error) {
          console.error('No se pudo enviar correo de evaluación:', evaluationEmail.error);
        }
      } catch (err) {
        console.error('Error en notificaciones posteriores al guardado:', err.message);
      }
    })();
  });
}

function parsePngDataUrl(dataUrl) {
  const s = String(dataUrl || '');
  const m = s.match(/^data:image\/png;base64,(.+)$/i);
  if (!m) throw new Error('signature_png inválido (se espera data:image/png;base64,...)');

  const b64 = m[1];
  const buf = Buffer.from(b64, 'base64');

  if (buf.length > 1024 * 1024 * 2) {
    throw new Error('Firma demasiado grande');
  }

  return buf;
}

async function saveSignaturePng({ checkId, itemId, signaturePngDataUrl }) {
  if (!signaturePngDataUrl) return null;

  const buf = parsePngDataUrl(signaturePngDataUrl);

  const destDir = path.join(CHECKS_DIR, String(checkId));
  fs.mkdirSync(destDir, { recursive: true });

  const finalName = `sig_item_${itemId}_${Date.now()}.png`;
  const finalPath = path.join(destDir, finalName);

  await fs.promises.writeFile(finalPath, buf);

  return `/uploads/checks/${checkId}/${finalName}`;
}

async function tableExists(p, schemaName, tableName) {
  const r = await p.request()
    .input('s', mssql.NVarChar(128), schemaName)
    .input('t', mssql.NVarChar(128), tableName)
    .query(`
      SELECT 1 AS ok
      FROM sys.tables tb
      JOIN sys.schemas sc ON sc.schema_id = tb.schema_id
      WHERE sc.name = @s AND tb.name = @t
    `);

  return r.recordset.length > 0;
}

async function colExists(p, fullTable, colName) {
  const q = await p.request()
    .input('t', mssql.NVarChar(256), fullTable)
    .input('c', mssql.NVarChar(128), colName)
    .query(`SELECT CASE WHEN COL_LENGTH(@t, @c) IS NULL THEN 0 ELSE 1 END AS ok`);

  return (q.recordset[0]?.ok || 0) === 1;
}

async function colIsNullable(p, fullTable, colName) {
  const q = await p.request()
    .input('t', mssql.NVarChar(256), fullTable)
    .input('c', mssql.NVarChar(128), colName)
    .query(`
      SELECT c.is_nullable AS is_nullable
      FROM sys.columns c
      WHERE c.object_id = OBJECT_ID(@t) AND c.name = @c
    `);

  if (!q.recordset.length) return null;
  return q.recordset[0].is_nullable === 1;
}

async function ensureChecklistsTable(p) {
  const exists = await tableExists(p, 'dbo', 'checklists');

  if (!exists) {
    await p.request().query(`
      CREATE TABLE dbo.checklists(
        id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        code NVARCHAR(50) NOT NULL UNIQUE,
        name NVARCHAR(200) NOT NULL
      );
    `);
  }
}

async function ensureChecksCreatedAt(p) {
  const has = await colExists(p, 'dbo.checks', 'created_at');

  if (!has) {
    await p.request().query(`
      ALTER TABLE dbo.checks
      ADD created_at DATETIME2(0) NOT NULL
      CONSTRAINT DF_checks_created_at DEFAULT (SYSDATETIME());
    `);
    return;
  }

  const nullable = await colIsNullable(p, 'dbo.checks', 'created_at');

  if (nullable) {
    await p.request().query(`UPDATE dbo.checks SET created_at = SYSDATETIME() WHERE created_at IS NULL;`);
    await p.request().query(`ALTER TABLE dbo.checks ALTER COLUMN created_at DATETIME2(0) NOT NULL;`);
  }

  await p.request().query(`
    IF NOT EXISTS (
      SELECT 1 FROM sys.default_constraints dc
      JOIN sys.columns c ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id
      WHERE dc.parent_object_id = OBJECT_ID('dbo.checks') AND c.name = 'created_at'
    )
    BEGIN
      ALTER TABLE dbo.checks ADD CONSTRAINT DF_checks_created_at DEFAULT (SYSDATETIME()) FOR created_at;
    END
  `);
}

async function ensureChecksChecklistId(p) {
  const has = await colExists(p, 'dbo.checks', 'checklist_id');

  if (!has) {
    await p.request().query(`ALTER TABLE dbo.checks ADD checklist_id INT NULL;`);
  }

  await p.request().query(`
    IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_checks_checklists')
    BEGIN
      ALTER TABLE dbo.checks
      ADD CONSTRAINT FK_checks_checklists
      FOREIGN KEY (checklist_id) REFERENCES dbo.checklists(id);
    END
  `);
}

async function ensureItemsChecklistId(p) {
  const has = await colExists(p, 'dbo.items', 'checklist_id');

  if (!has) {
    await p.request().query(`ALTER TABLE dbo.items ADD checklist_id INT NULL;`);
  }

  await p.request().query(`
    IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_items_checklists')
    BEGIN
      ALTER TABLE dbo.items
      ADD CONSTRAINT FK_items_checklists
      FOREIGN KEY (checklist_id) REFERENCES dbo.checklists(id);
    END
  `);

  await p.request().query(`
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_items_checklist_id' AND object_id = OBJECT_ID('dbo.items'))
      CREATE INDEX IX_items_checklist_id ON dbo.items(checklist_id);
  `);
}

async function ensureAnswersColumns(p) {
  const obs = await colExists(p, 'dbo.answers', 'observation');
  const photo = await colExists(p, 'dbo.answers', 'photo_url');
  const taken = await colExists(p, 'dbo.answers', 'photo_taken_at');
  const upd = await colExists(p, 'dbo.answers', 'updated_at');

  if (!obs) await p.request().query(`ALTER TABLE dbo.answers ADD observation NVARCHAR(MAX) NULL`);
  if (!photo) await p.request().query(`ALTER TABLE dbo.answers ADD photo_url NVARCHAR(1000) NULL`);
  if (!taken) await p.request().query(`ALTER TABLE dbo.answers ADD photo_taken_at DATETIME2 NULL`);
  if (!upd) {
    await p.request().query(`
      ALTER TABLE dbo.answers ADD updated_at DATETIME2(0) NOT NULL
      CONSTRAINT DF_answers_updated_at DEFAULT (SYSDATETIME())
    `);
  }
}

async function ensureAnswersUnique(p) {
  await p.request().query(`
    IF NOT EXISTS (
      SELECT 1 FROM sys.indexes
      WHERE name = 'UX_answers_check_item' AND object_id = OBJECT_ID('dbo.answers')
    )
    CREATE UNIQUE INDEX UX_answers_check_item ON dbo.answers(check_id, item_id);
  `);
}

async function ensureAnswerPhotosTable(p) {
  const exists = await tableExists(p, 'dbo', 'answer_photos');

  if (!exists) {
    await p.request().query(`
      CREATE TABLE dbo.answer_photos(
        id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        check_id INT NOT NULL,
        item_id INT NOT NULL,
        photo_url NVARCHAR(1000) NOT NULL,
        original_name NVARCHAR(255) NULL,
        mime_type NVARCHAR(100) NULL,
        size_bytes INT NULL,
        sort_order INT NOT NULL CONSTRAINT DF_answer_photos_sort DEFAULT (0),
        created_at DATETIME2(0) NOT NULL CONSTRAINT DF_answer_photos_created_at DEFAULT (SYSDATETIME())
      );
    `);
  }

  await p.request().query(`
    IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_answer_photos_checks')
    BEGIN
      ALTER TABLE dbo.answer_photos
      ADD CONSTRAINT FK_answer_photos_checks FOREIGN KEY (check_id) REFERENCES dbo.checks(id) ON DELETE CASCADE;
    END

    IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_answer_photos_items')
    BEGIN
      ALTER TABLE dbo.answer_photos
      ADD CONSTRAINT FK_answer_photos_items FOREIGN KEY (item_id) REFERENCES dbo.items(id);
    END

    IF NOT EXISTS (
      SELECT 1 FROM sys.indexes
      WHERE name = 'IX_answer_photos_check_item' AND object_id = OBJECT_ID('dbo.answer_photos')
    )
    CREATE INDEX IX_answer_photos_check_item ON dbo.answer_photos(check_id, item_id, sort_order, id);
  `);

  // Migra fotos existentes de answers.photo_url a la tabla nueva, sin duplicar.
  await p.request().query(`
    INSERT INTO dbo.answer_photos(check_id, item_id, photo_url, sort_order, created_at)
    SELECT a.check_id, a.item_id, a.photo_url, 0, SYSDATETIME()
    FROM dbo.answers a
    WHERE a.photo_url IS NOT NULL
      AND LTRIM(RTRIM(a.photo_url)) <> N''
      AND NOT EXISTS (
        SELECT 1
        FROM dbo.answer_photos ap
        WHERE ap.check_id = a.check_id
          AND ap.item_id = a.item_id
          AND ap.photo_url = a.photo_url
      );
  `);
}

function getFilesByField(files) {
  const map = new Map();
  for (const f of Array.isArray(files) ? files : []) {
    if (!f || !f.fieldname) continue;
    if (!map.has(f.fieldname)) map.set(f.fieldname, []);
    map.get(f.fieldname).push(f);
  }
  return map;
}

async function saveAnswerPhotos(trx, { files, destDir, checkId, itemId }) {
  const list = (Array.isArray(files) ? files : []).filter(f => f && f.path);
  if (!list.length) return [];

  // Los rename/copy de varias fotos no necesitan ejecutarse uno por uno.
  const saved = await Promise.all(list.map(async (f, idx) => {
    const ext = (path.extname(f.originalname || '') || '.jpg').toLowerCase();
    const finalName = `item_${itemId}_${Date.now()}_${idx}_${Math.random().toString(16).slice(2)}${ext}`;
    const finalPath = path.join(destDir, finalName);

    await moveFile(f.path, finalPath);

    return {
      photoUrl: `/uploads/checks/${checkId}/${finalName}`,
      originalName: f.originalname || null,
      mimeType: f.mimetype || null,
      sizeBytes: Number(f.size || 0) || null,
      sortOrder: idx
    };
  }));

  // Inserta todas las fotos del item en una sola ida a SQL.
  const request = new mssql.Request(trx)
    .input('check_id', mssql.Int, Number(checkId))
    .input('item_id', mssql.Int, Number(itemId));

  const values = saved.map((x, idx) => {
    request
      .input(`photo_url_${idx}`, mssql.NVarChar(1000), x.photoUrl)
      .input(`original_name_${idx}`, mssql.NVarChar(255), x.originalName)
      .input(`mime_type_${idx}`, mssql.NVarChar(100), x.mimeType)
      .input(`size_bytes_${idx}`, mssql.Int, x.sizeBytes)
      .input(`sort_order_${idx}`, mssql.Int, x.sortOrder);

    return `(
      @check_id,
      @item_id,
      @photo_url_${idx},
      @original_name_${idx},
      @mime_type_${idx},
      @size_bytes_${idx},
      @sort_order_${idx},
      SYSDATETIME()
    )`;
  });

  await request.query(`
    INSERT INTO dbo.answer_photos
      (check_id, item_id, photo_url, original_name, mime_type, size_bytes, sort_order, created_at)
    VALUES ${values.join(',')};
  `);

  return saved;
}

function parsePhotoUrlsJson(value, fallbackUrl = null) {
  let urls = [];

  try {
    const arr = value ? JSON.parse(String(value)) : [];
    if (Array.isArray(arr)) {
      urls = arr
        .map(x => typeof x === 'string' ? x : x?.url)
        .map(x => String(x || '').trim())
        .filter(Boolean);
    }
  } catch {}

  const fb = String(fallbackUrl || '').trim();
  if (fb && !urls.includes(fb)) urls.unshift(fb);

  return [...new Set(urls)];
}

async function ensurePendientesTable(p) {
  const exists = await tableExists(p, 'dbo', 'pendientes');

  if (!exists) {
    await p.request().query(`
      CREATE TABLE dbo.pendientes(
        id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        check_id INT NOT NULL,
        item_id INT NOT NULL,
        status NVARCHAR(20) NOT NULL CONSTRAINT DF_pendientes_status DEFAULT (N'pendiente'),
        note NVARCHAR(MAX) NULL,
        created_at DATETIME2(0) NOT NULL CONSTRAINT DF_pendientes_created_at DEFAULT (SYSDATETIME()),
        updated_at DATETIME2(0) NOT NULL CONSTRAINT DF_pendientes_updated_at DEFAULT (SYSDATETIME()),
        completed_at DATETIME2(0) NULL,
        approved_by NVARCHAR(150) NULL,
        approved_signature_url NVARCHAR(1000) NULL,
        approved_at DATETIME2(0) NULL
      );
    `);
  }

  await p.request().query(`
    IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_pendientes_checks')
    BEGIN
      ALTER TABLE dbo.pendientes
      ADD CONSTRAINT FK_pendientes_checks FOREIGN KEY (check_id) REFERENCES dbo.checks(id);
    END

    IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_pendientes_items')
    BEGIN
      ALTER TABLE dbo.pendientes
      ADD CONSTRAINT FK_pendientes_items FOREIGN KEY (item_id) REFERENCES dbo.items(id);
    END

    IF NOT EXISTS (
      SELECT 1 FROM sys.indexes WHERE name = 'UX_pendientes_check_item' AND object_id = OBJECT_ID('dbo.pendientes')
    )
    CREATE UNIQUE INDEX UX_pendientes_check_item ON dbo.pendientes(check_id, item_id);

    IF NOT EXISTS (
      SELECT 1 FROM sys.indexes WHERE name = 'IX_pendientes_status' AND object_id = OBJECT_ID('dbo.pendientes')
    )
    CREATE INDEX IX_pendientes_status ON dbo.pendientes(status, updated_at);

    IF NOT EXISTS (
      SELECT 1 FROM sys.indexes WHERE name = 'IX_pendientes_check' AND object_id = OBJECT_ID('dbo.pendientes')
    )
    CREATE INDEX IX_pendientes_check ON dbo.pendientes(check_id);
  `);
}

async function ensurePendientesApprovalColumns(p) {
  const by = await colExists(p, 'dbo.pendientes', 'approved_by');
  const sig = await colExists(p, 'dbo.pendientes', 'approved_signature_url');
  const at = await colExists(p, 'dbo.pendientes', 'approved_at');

  if (!by) await p.request().query(`ALTER TABLE dbo.pendientes ADD approved_by NVARCHAR(150) NULL;`);
  if (!sig) await p.request().query(`ALTER TABLE dbo.pendientes ADD approved_signature_url NVARCHAR(1000) NULL;`);
  if (!at) await p.request().query(`ALTER TABLE dbo.pendientes ADD approved_at DATETIME2(0) NULL;`);
}

async function ensurePendientesStatusConstraint(p) {
  await p.request().query(`
    IF NOT EXISTS (
      SELECT 1
      FROM sys.check_constraints
      WHERE name = 'CK_pendientes_status'
        AND parent_object_id = OBJECT_ID('dbo.pendientes')
    )
    BEGIN
      ALTER TABLE dbo.pendientes
      ADD CONSTRAINT CK_pendientes_status
      CHECK (status IN (N'pendiente', N'revision', N'completado'));
    END
  `);
}

async function ensurePendientesOpenTable(p) {
  const exists = await tableExists(p, 'dbo', 'pendientes_open');

  if (!exists) {
    await p.request().query(`
      CREATE TABLE dbo.pendientes_open(
        id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        station_id INT NOT NULL,
        checklist_id INT NULL,
        item_id INT NOT NULL,
        status NVARCHAR(20) NOT NULL CONSTRAINT DF_popen_status DEFAULT (N'pendiente'),
        note NVARCHAR(MAX) NULL,
        opened_check_id INT NULL,
        last_check_id INT NULL,
        opened_at DATETIME2(0) NOT NULL CONSTRAINT DF_popen_opened_at DEFAULT (SYSDATETIME()),
        updated_at DATETIME2(0) NOT NULL CONSTRAINT DF_popen_updated_at DEFAULT (SYSDATETIME()),
        approved_by NVARCHAR(150) NULL,
        approved_signature_url NVARCHAR(1000) NULL,
        approved_at DATETIME2(0) NULL
      );
    `);
  }

  await p.request().query(`
    IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_popen_stations')
    BEGIN
      ALTER TABLE dbo.pendientes_open
      ADD CONSTRAINT FK_popen_stations FOREIGN KEY (station_id) REFERENCES dbo.stations(id);
    END

    IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_popen_checklists')
    BEGIN
      ALTER TABLE dbo.pendientes_open
      ADD CONSTRAINT FK_popen_checklists FOREIGN KEY (checklist_id) REFERENCES dbo.checklists(id);
    END

    IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_popen_items')
    BEGIN
      ALTER TABLE dbo.pendientes_open
      ADD CONSTRAINT FK_popen_items FOREIGN KEY (item_id) REFERENCES dbo.items(id);
    END

    IF NOT EXISTS (
      SELECT 1 FROM sys.indexes
      WHERE name = 'UX_popen_station_check_item' AND object_id = OBJECT_ID('dbo.pendientes_open')
    )
    CREATE UNIQUE INDEX UX_popen_station_check_item
    ON dbo.pendientes_open(station_id, checklist_id, item_id);

    IF NOT EXISTS (
      SELECT 1 FROM sys.indexes
      WHERE name = 'IX_popen_status' AND object_id = OBJECT_ID('dbo.pendientes_open')
    )
    CREATE INDEX IX_popen_status ON dbo.pendientes_open(status, updated_at);
  `);
}

async function ensurePendientesOpenStatusConstraint(p) {
  await p.request().query(`
    IF NOT EXISTS (
      SELECT 1
      FROM sys.check_constraints
      WHERE name = 'CK_popen_status'
        AND parent_object_id = OBJECT_ID('dbo.pendientes_open')
    )
    BEGIN
      ALTER TABLE dbo.pendientes_open
      ADD CONSTRAINT CK_popen_status
      CHECK (status IN (N'pendiente', N'revision', N'completado'));
    END
  `);
}

async function upsertPendienteStatus(trx, { checkId, itemId, note, status }) {
  const st = String(status || '').trim().toLowerCase();
  if (!['pendiente', 'revision', 'completado'].includes(st)) throw new Error('status inválido');

  const r = new mssql.Request(trx);
  r.input('check_id', mssql.Int, Number(checkId));
  r.input('item_id', mssql.Int, Number(itemId));
  r.input('note', mssql.NVarChar(mssql.MAX), note || null);
  r.input('status', mssql.NVarChar(20), st);

  await r.query(`
    MERGE dbo.pendientes AS T
    USING (SELECT @check_id AS check_id, @item_id AS item_id) AS S
    ON (T.check_id = S.check_id AND T.item_id = S.item_id)
    WHEN MATCHED THEN
      UPDATE SET
        status = @status,
        note = COALESCE(@note, T.note),
        updated_at = SYSDATETIME(),
        completed_at = CASE WHEN @status = N'completado' THEN SYSDATETIME() ELSE NULL END,
        approved_by = CASE WHEN @status = N'completado' THEN T.approved_by ELSE NULL END,
        approved_signature_url = CASE WHEN @status = N'completado' THEN T.approved_signature_url ELSE NULL END,
        approved_at = CASE WHEN @status = N'completado' THEN T.approved_at ELSE NULL END
    WHEN NOT MATCHED THEN
      INSERT (check_id, item_id, status, note, created_at, updated_at, completed_at, approved_by, approved_signature_url, approved_at)
      VALUES (
        @check_id, @item_id, @status, @note, SYSDATETIME(), SYSDATETIME(),
        CASE WHEN @status = N'completado' THEN SYSDATETIME() ELSE NULL END,
        NULL, NULL, NULL
      );
  `);
}

async function completePendienteByCheckItem(trx, { checkId, itemId, note, approvedBy, approvedSignatureUrl }) {
  await upsertPendienteStatus(trx, { checkId, itemId, note, status: 'pendiente' });

  await new mssql.Request(trx)
    .input('check_id', mssql.Int, Number(checkId))
    .input('item_id', mssql.Int, Number(itemId))
    .input('note', mssql.NVarChar(mssql.MAX), note || null)
    .input('approved_by', mssql.NVarChar(150), approvedBy || null)
    .input('approved_signature_url', mssql.NVarChar(1000), approvedSignatureUrl || null)
    .query(`
      UPDATE dbo.pendientes
      SET status = N'completado',
          note = COALESCE(@note, note),
          updated_at = SYSDATETIME(),
          completed_at = SYSDATETIME(),
          approved_by = @approved_by,
          approved_signature_url = @approved_signature_url,
          approved_at = SYSDATETIME()
      WHERE check_id = @check_id AND item_id = @item_id;
    `);

  await new mssql.Request(trx)
    .input('check_id', mssql.Int, Number(checkId))
    .input('item_id', mssql.Int, Number(itemId))
    .query(`
      MERGE dbo.answers AS T
      USING (SELECT @check_id AS check_id, @item_id AS item_id) AS S
      ON (T.check_id = S.check_id AND T.item_id = S.item_id)
      WHEN MATCHED THEN
        UPDATE SET complies = 1, updated_at = SYSDATETIME()
      WHEN NOT MATCHED THEN
        INSERT (check_id, item_id, complies, observation, photo_url, photo_taken_at, updated_at)
        VALUES (@check_id, @item_id, 1, NULL, NULL, NULL, SYSDATETIME());
    `);
}

async function completePendienteAndFixAnswer(trx, { pendienteId, note, approvedBy, approvedSignatureUrl }) {
  const got = await new mssql.Request(trx)
    .input('id', mssql.Int, Number(pendienteId))
    .query(`SELECT TOP 1 id, check_id, item_id FROM dbo.pendientes WHERE id = @id`);

  if (!got.recordset.length) throw new Error('Pendiente no encontrado');
  const row = got.recordset[0];

  await completePendienteByCheckItem(trx, {
    checkId: row.check_id,
    itemId: row.item_id,
    note,
    approvedBy,
    approvedSignatureUrl
  });
}

async function maybeCompletePendienteWhenCompliesIs1(trx, { checkId, itemId }) {
  await new mssql.Request(trx)
    .input('check_id', mssql.Int, Number(checkId))
    .input('item_id', mssql.Int, Number(itemId))
    .query(`
      UPDATE dbo.pendientes
      SET status = N'completado',
          updated_at = SYSDATETIME(),
          completed_at = SYSDATETIME()
      WHERE check_id = @check_id AND item_id = @item_id;
    `);
}

async function getOpenMapForChecklist(trx, { stationId, checklistId }) {
  const q = await new mssql.Request(trx)
    .input('sid', mssql.Int, Number(stationId))
    .input('cid', mssql.Int, Number(checklistId))
    .query(`
      SELECT item_id, status
      FROM dbo.pendientes_open
      WHERE station_id = @sid
        AND checklist_id = @cid
        AND status IN (N'pendiente', N'revision')
    `);

  return new Map(q.recordset.map(r => [Number(r.item_id), String(r.status)]));
}

async function upsertPendienteOpen(trx, { stationId, checklistId, itemId, status, note, checkId }) {
  const st = String(status || '').trim().toLowerCase();
  if (!['pendiente', 'revision', 'completado'].includes(st)) throw new Error('status open inválido');

  const r = new mssql.Request(trx);
  r.input('station_id', mssql.Int, Number(stationId));
  r.input('checklist_id', mssql.Int, Number(checklistId));
  r.input('item_id', mssql.Int, Number(itemId));
  r.input('status', mssql.NVarChar(20), st);
  r.input('note', mssql.NVarChar(mssql.MAX), note ?? null);
  r.input('check_id', mssql.Int, Number(checkId));

  await r.query(`
    MERGE dbo.pendientes_open AS T
    USING (SELECT @station_id AS station_id, @checklist_id AS checklist_id, @item_id AS item_id) AS S
    ON (T.station_id = S.station_id AND T.checklist_id = S.checklist_id AND T.item_id = S.item_id)
    WHEN MATCHED THEN
      UPDATE SET
        status = @status,
        note = COALESCE(@note, T.note),
        last_check_id = @check_id,
        updated_at = SYSDATETIME(),
        opened_at = CASE WHEN T.status = N'completado' AND @status <> N'completado' THEN SYSDATETIME() ELSE T.opened_at END,
        opened_check_id = CASE WHEN T.status = N'completado' AND @status <> N'completado' THEN @check_id ELSE T.opened_check_id END,
        approved_by = CASE WHEN @status = N'completado' THEN T.approved_by ELSE NULL END,
        approved_signature_url = CASE WHEN @status = N'completado' THEN T.approved_signature_url ELSE NULL END,
        approved_at = CASE WHEN @status = N'completado' THEN T.approved_at ELSE NULL END
    WHEN NOT MATCHED THEN
      INSERT (station_id, checklist_id, item_id, status, note, opened_check_id, last_check_id, opened_at, updated_at)
      VALUES (@station_id, @checklist_id, @item_id, @status, @note, @check_id, @check_id, SYSDATETIME(), SYSDATETIME());
  `);
}

async function getOpenRowById(trx, openId) {
  const q = await new mssql.Request(trx)
    .input('id', mssql.Int, Number(openId))
    .query(`SELECT TOP 1 * FROM dbo.pendientes_open WHERE id = @id`);

  return q.recordset[0] || null;
}

async function setOpenStatusById(trx, { openId, status, note }) {
  const st = String(status || '').trim().toLowerCase();
  if (!['pendiente', 'revision', 'completado'].includes(st)) throw new Error('status open inválido');

  await new mssql.Request(trx)
    .input('id', mssql.Int, Number(openId))
    .input('status', mssql.NVarChar(20), st)
    .input('note', mssql.NVarChar(mssql.MAX), note ?? null)
    .query(`
      UPDATE dbo.pendientes_open
      SET status = @status,
          note = COALESCE(@note, note),
          updated_at = SYSDATETIME(),
          approved_by = CASE WHEN @status = N'completado' THEN approved_by ELSE NULL END,
          approved_signature_url = CASE WHEN @status = N'completado' THEN approved_signature_url ELSE NULL END,
          approved_at = CASE WHEN @status = N'completado' THEN approved_at ELSE NULL END
      WHERE id = @id
    `);
}

async function completeOpenById(trx, { openId, approvedBy, approvedSignatureUrl, note }) {
  const got = await new mssql.Request(trx)
    .input('id', mssql.Int, Number(openId))
    .query(`
      SELECT TOP 1
        id,
        last_check_id,
        item_id
      FROM dbo.pendientes_open
      WHERE id = @id;
    `);

  if (!got.recordset.length) {
    throw new Error('Pendiente open no encontrado');
  }

  const row = got.recordset[0];
  const checkId = Number(row.last_check_id || 0);
  const itemId = Number(row.item_id || 0);

  if (!checkId || !itemId) {
    throw new Error('Pendiente open inválido: falta last_check_id o item_id');
  }

  await new mssql.Request(trx)
    .input('check_id', mssql.Int, checkId)
    .input('item_id', mssql.Int, itemId)
    .query(`
      MERGE dbo.answers AS T
      USING (SELECT @check_id AS check_id, @item_id AS item_id) AS S
      ON (T.check_id = S.check_id AND T.item_id = S.item_id)
      WHEN MATCHED THEN
        UPDATE SET
          complies = 1,
          updated_at = SYSDATETIME()
      WHEN NOT MATCHED THEN
        INSERT (check_id, item_id, complies, observation, photo_url, photo_taken_at, updated_at)
        VALUES (@check_id, @item_id, 1, NULL, NULL, NULL, SYSDATETIME());
    `);

  await new mssql.Request(trx)
    .input('check_id', mssql.Int, checkId)
    .input('item_id', mssql.Int, itemId)
    .input('note', mssql.NVarChar(mssql.MAX), note ?? null)
    .input('approved_by', mssql.NVarChar(150), approvedBy || null)
    .input('approved_signature_url', mssql.NVarChar(1000), approvedSignatureUrl || null)
    .query(`
      MERGE dbo.pendientes AS T
      USING (SELECT @check_id AS check_id, @item_id AS item_id) AS S
      ON (T.check_id = S.check_id AND T.item_id = S.item_id)
      WHEN MATCHED THEN
        UPDATE SET
          status = N'completado',
          note = COALESCE(@note, T.note),
          updated_at = SYSDATETIME(),
          completed_at = SYSDATETIME(),
          approved_by = @approved_by,
          approved_signature_url = @approved_signature_url,
          approved_at = SYSDATETIME()
      WHEN NOT MATCHED THEN
        INSERT (
          check_id,
          item_id,
          status,
          note,
          created_at,
          updated_at,
          completed_at,
          approved_by,
          approved_signature_url,
          approved_at
        )
        VALUES (
          @check_id,
          @item_id,
          N'completado',
          @note,
          SYSDATETIME(),
          SYSDATETIME(),
          SYSDATETIME(),
          @approved_by,
          @approved_signature_url,
          SYSDATETIME()
        );
    `);

  await new mssql.Request(trx)
    .input('id', mssql.Int, Number(openId))
    .input('note', mssql.NVarChar(mssql.MAX), note ?? null)
    .input('approved_by', mssql.NVarChar(150), approvedBy || null)
    .input('approved_signature_url', mssql.NVarChar(1000), approvedSignatureUrl || null)
    .query(`
      UPDATE dbo.pendientes_open
      SET status = N'completado',
          note = COALESCE(@note, note),
          updated_at = SYSDATETIME(),
          approved_by = @approved_by,
          approved_signature_url = @approved_signature_url,
          approved_at = SYSDATETIME()
      WHERE id = @id;
    `);
}

async function completeOpenByKey(
  trx,
  { stationId, checklistId, itemId, checkId, approvedBy, approvedSignatureUrl, note }
) {
  await new mssql.Request(trx)
    .input('station_id', mssql.Int, Number(stationId))
    .input('checklist_id', mssql.Int, checklistId == null ? null : Number(checklistId))
    .input('item_id', mssql.Int, Number(itemId))
    .input('check_id', mssql.Int, Number(checkId))
    .input('note', mssql.NVarChar(mssql.MAX), note ?? null)
    .input('approved_by', mssql.NVarChar(150), approvedBy || null)
    .input('approved_signature_url', mssql.NVarChar(1000), approvedSignatureUrl || null)
    .query(`
      MERGE dbo.pendientes_open AS T
      USING (
        SELECT
          @station_id AS station_id,
          @checklist_id AS checklist_id,
          @item_id AS item_id
      ) AS S
      ON (
        T.station_id = S.station_id
        AND T.item_id = S.item_id
        AND (
          (T.checklist_id = S.checklist_id)
          OR (T.checklist_id IS NULL AND S.checklist_id IS NULL)
        )
      )
      WHEN MATCHED THEN
        UPDATE SET
          status = N'completado',
          note = COALESCE(@note, T.note),
          last_check_id = @check_id,
          updated_at = SYSDATETIME(),
          approved_by = @approved_by,
          approved_signature_url = @approved_signature_url,
          approved_at = SYSDATETIME()
      WHEN NOT MATCHED THEN
        INSERT (
          station_id, checklist_id, item_id,
          status, note,
          opened_check_id, last_check_id,
          opened_at, updated_at,
          approved_by, approved_signature_url, approved_at
        )
        VALUES (
          @station_id, @checklist_id, @item_id,
          N'completado', @note,
          @check_id, @check_id,
          SYSDATETIME(), SYSDATETIME(),
          @approved_by, @approved_signature_url, SYSDATETIME()
        );
    `);
}

async function getCheckHeadForOpen(pOrTrx, checkId) {
  const q = await new mssql.Request(pOrTrx)
    .input('id', mssql.Int, Number(checkId))
    .query(`SELECT TOP 1 id, station_id, checklist_id FROM dbo.checks WHERE id = @id`);

  return q.recordset[0] || null;
}

async function initDb(p) {
  await ensureChecklistsTable(p);
  await ensureChecksCreatedAt(p);
  await ensureChecksChecklistId(p);
  await ensureItemsChecklistId(p);
  await ensureAnswersColumns(p);
  await ensureAnswersUnique(p);
  await ensureAnswerPhotosTable(p);
  await ensurePendientesTable(p);
  await ensurePendientesApprovalColumns(p);
  await ensurePendientesStatusConstraint(p);
  await ensurePendientesOpenTable(p);
  await ensurePendientesOpenStatusConstraint(p);
}

async function getChecklists(p) {
  const q = await p.request().query(`
    SELECT id, code, name
    FROM dbo.checklists
    ORDER BY name
  `);
  return q.recordset;
}

async function getStations(p) {
  const q = await p.request().query(`
    SELECT id, name
    FROM dbo.stations
    ORDER BY name
  `);
  return q.recordset;
}

async function getEmployeesForDatalist(p) {
  const q = await p.request().query(`
    SELECT TOP 100 id, full_name
    FROM dbo.employees
    ORDER BY full_name
  `);
  return q.recordset;
}

async function getChecklistStructure(p, checklistId) {
  const q = await p.request()
    .input('cid', mssql.Int, checklistId)
    .query(`
      SELECT
        c.id AS category_id,
        c.name AS category_name,
        i.id AS item_id,
        i.order_index,
        i.[text] AS item_text
      FROM dbo.items i
      JOIN dbo.categories c ON c.id = i.category_id
      WHERE i.checklist_id = @cid
      ORDER BY c.id, i.order_index, i.id
    `);

  return q.recordset;
}

function groupCats(structureRows) {
  const cats = [];
  const map = new Map();

  for (const row of structureRows) {
    if (!map.has(row.category_id)) {
      const c = { id: row.category_id, name: row.category_name, items: [] };
      map.set(row.category_id, c);
      cats.push(c);
    }

    map.get(row.category_id).items.push({
      id: row.item_id,
      order: row.order_index,
      text: row.item_text
    });
  }

  return cats;
}

async function upsertEmployee(trx, fullName) {
  const name = String(fullName || '').trim();
  if (!name) throw new Error('Empleado requerido');

  const found = await new mssql.Request(trx)
    .input('n', mssql.NVarChar(150), name)
    .query(`SELECT TOP 1 id FROM dbo.employees WHERE full_name = @n`);

  if (found.recordset.length) return found.recordset[0].id;

  const ins = await new mssql.Request(trx)
    .input('n', mssql.NVarChar(150), name)
    .query(`INSERT INTO dbo.employees(full_name) OUTPUT inserted.id VALUES (@n)`);

  return ins.recordset[0].id;
}

const PUBLIC_DIR = path.join(__dirname, 'public');
app.use(express.static(PUBLIC_DIR, { index: 'index.html', extensions: ['html'] }));

app.get('/', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));
app.get('/bitacora', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'bitacora.html')));
app.get('/pendientes', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'apendientes.html')));
app.get('/pendientesjg', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'pendientesjg.html')));
app.get('/aprobar', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'aprobar.html')));
app.get('/ajustes', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'ajustes.html')));
app.get('/detalle/:id', (req, res) => res.redirect(`/detalle.html?id=${encodeURIComponent(req.params.id)}`));
app.get('/sw.js', (req, res) => {
  res.type('application/javascript');
  res.setHeader('Service-Worker-Allowed', '/');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(path.join(PUBLIC_DIR, 'sw.js'));
});

app.get('/api/mail/test', async (req, res) => {
  try {
    const to = getPendientesNotifyEmails();
    if (!to.length) return res.status(400).json({ error: 'PENDIENTES_NOTIFY_EMAILS vacío y DEFAULT_NOTIFY_EMAILS vacío' });
    if (!isMailConfigured()) return res.status(400).json({ error: 'SMTP no configurado' });

    await getMailTransporter().sendMail({
      from: getMailFrom(),
      to: to.join(','),
      subject: 'Prueba de correo - App Pendientes',
      html: `<div style="font-family:Arial,sans-serif;padding:18px"><h2>Correo funcionando</h2><p>Las notificaciones por correo de App Pendientes están configuradas correctamente.</p></div>`
    });

    res.json({ ok: true, sent: true, to });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


app.get('/api/mail/test-evaluacion', async (req, res) => {
  try {
    const to = getEvaluacionesNotifyEmails();
    if (!to.length) return res.status(400).json({ error: 'EVALUACIONES_NOTIFY_EMAILS vacío y DEFAULT_NOTIFY_EMAILS vacío' });
    if (!isSmtpConfigured()) return res.status(400).json({ error: 'SMTP no configurado' });

    await getMailTransporter().sendMail({
      from: getMailFrom(),
      to: to.join(','),
      subject: 'Prueba de correo - Evaluaciones',
      html: `<div style="font-family:Arial,sans-serif;padding:18px"><h2>Correo funcionando</h2><p>Las notificaciones por correo de evaluaciones están configuradas correctamente.</p></div>`
    });

    res.json({ ok: true, sent: true, to });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


const SETTINGS_KEYS = [
  'APP_NAME',
  'NODE_ENV',
  'HOST',
  'PORT',
  'LAN_IP',
  'SQL_SERVER',
  'SQL_PORT',
  'SQL_DATABASE',
  'SQL_USER',
  'SQL_PASSWORD',
  'SQL_ENCRYPT',
  'SQL_TRUST_CERT',
  'SSL_ENABLED',
  'SSL_KEY_PATH',
  'SSL_CERT_PATH',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_SECURE',
  'SMTP_USER',
  'SMTP_PASS',
  'MAIL_FROM',
  'PUBLIC_APP_URL',
  'DEFAULT_NOTIFY_EMAILS',
  'PENDIENTES_NOTIFY_EMAILS',
  'PENDIENTES_EMAIL_CHECKLIST_CODES',
  'EVALUACIONES_NOTIFY_EMAILS',
  'EVALUACIONES_EMAIL_DELAY_MS',
  'ADMIN_SETTINGS_PIN'
];

const SETTINGS_INFO = {
  APP_NAME: 'Nombre del sistema que se muestra en el proyecto.',
  NODE_ENV: 'Modo de ejecución del backend. Normalmente development o production.',
  HOST: 'Dirección donde escucha el backend. Normalmente 0.0.0.0.',
  PORT: 'Puerto donde corre el backend. En este proyecto normalmente 3888.',
  LAN_IP: 'IP local del servidor donde está publicado el sistema.',
  SQL_SERVER: 'IP o nombre del servidor SQL Server.',
  SQL_PORT: 'Puerto de SQL Server. Normalmente 1433.',
  SQL_DATABASE: 'Nombre de la base de datos que usa el checklist.',
  SQL_USER: 'Usuario de SQL Server.',
  SQL_PASSWORD: 'Contraseña del usuario de SQL Server.',
  SQL_ENCRYPT: 'Cifrado para SQL Server. En red local normalmente false.',
  SQL_TRUST_CERT: 'Permite confiar en el certificado de SQL Server. En red local normalmente true.',
  SSL_ENABLED: 'Activa HTTPS en el backend. 1 activado, 0 desactivado.',
  SSL_KEY_PATH: 'Ruta del archivo de llave privada SSL.',
  SSL_CERT_PATH: 'Ruta del certificado SSL.',
  SMTP_HOST: 'Servidor SMTP que envía correos.',
  SMTP_PORT: 'Puerto SMTP. Zoho normalmente usa 465.',
  SMTP_SECURE: 'true para puerto 465, false para 587.',
  SMTP_USER: 'Cuenta de correo usada para enviar notificaciones.',
  SMTP_PASS: 'Contraseña o app password del correo SMTP.',
  MAIL_FROM: 'Nombre y correo que aparecerán como remitente.',
  PUBLIC_APP_URL: 'URL base que se usa para crear los links de los correos.',
  DEFAULT_NOTIFY_EMAILS: 'Correos generales de respaldo para notificaciones.',
  PENDIENTES_NOTIFY_EMAILS: 'Correos que reciben avisos cuando se generan o realizan pendientes.',
  PENDIENTES_EMAIL_CHECKLIST_CODES: 'Códigos de checklist que mandan correos de pendientes. Usa ES_FUNC,JG_PUNTOS_REVISION o * para todos.',
  EVALUACIONES_NOTIFY_EMAILS: 'Correos que reciben avisos cuando se guarda una evaluación.',
  EVALUACIONES_EMAIL_DELAY_MS: 'Milisegundos que espera antes de mandar el resumen de evaluaciones por estación. Usa 90000 para 90 segundos o 0 para inmediato.',
  ADMIN_SETTINGS_PIN: 'PIN para entrar y guardar cambios en ajustes.'
};

function getEnvPath() {
  return path.join(__dirname, '.env');
}

function requireSettingsPin(req, res, next) {
  const pin = String(req.headers['x-admin-pin'] || req.body?.pin || req.query?.pin || '').trim();
  const realPin = String(process.env.ADMIN_SETTINGS_PIN || '').trim();

  if (!realPin) {
    return res.status(500).json({ error: 'ADMIN_SETTINGS_PIN no está configurado en el .env' });
  }

  if (!pin || pin !== realPin) {
    return res.status(401).json({ error: 'PIN incorrecto' });
  }

  next();
}

function readEnvObject() {
  const envPath = getEnvPath();
  const raw = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  const obj = {};

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const idx = line.indexOf('=');
    if (idx === -1) continue;

    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1).trim();

    obj[key] = value;
  }

  return obj;
}

function updateEnvFile(updates) {
  const envPath = getEnvPath();
  const raw = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  const lines = raw.split(/\r?\n/);
  const allowedUpdates = {};

  for (const key of SETTINGS_KEYS) {
    if (Object.prototype.hasOwnProperty.call(updates, key)) {
      allowedUpdates[key] = String(updates[key] ?? '').trim();
    }
  }

  const used = new Set();
  const newLines = lines.map(line => {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('#') || !line.includes('=')) {
      return line;
    }

    const idx = line.indexOf('=');
    const key = line.slice(0, idx).trim();

    if (Object.prototype.hasOwnProperty.call(allowedUpdates, key)) {
      used.add(key);
      return `${key}=${allowedUpdates[key]}`;
    }

    return line;
  });

  for (const [key, value] of Object.entries(allowedUpdates)) {
    if (!used.has(key)) {
      newLines.push(`${key}=${value}`);
    }
  }

  fs.writeFileSync(envPath, newLines.join('\n'), 'utf8');

  for (const [key, value] of Object.entries(allowedUpdates)) {
    process.env[key] = value;
  }

  mailTransporter = null;
}

app.get('/api/settings', requireSettingsPin, (req, res) => {
  const envObj = readEnvObject();
  const settings = SETTINGS_KEYS.map(key => ({
    key,
    value: envObj[key] ?? process.env[key] ?? '',
    description: SETTINGS_INFO[key] || ''
  }));

  res.json({
    ok: true,
    settings,
    restart_required_note: 'SMTP y correos aplican al guardar. SQL, puerto, SSL y rutas SSL requieren reiniciar el backend.'
  });
});

app.put('/api/settings', requireSettingsPin, (req, res) => {
  try {
    const updates = req.body?.settings || req.body || {};
    updateEnvFile(updates);

    res.json({
      ok: true,
      message: 'Ajustes guardados correctamente.',
      restart_required_note: 'Si cambió SQL_SERVER, SQL_DATABASE, SQL_USER, SQL_PASSWORD, PORT, SSL_ENABLED, SSL_KEY_PATH o SSL_CERT_PATH, reinicie el backend.'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function pickDefaultChecklist(p, checklists) {
  if (!checklists || !checklists.length) return null;

  const totalsQ = await p.request().query(`
    SELECT checklist_id, COUNT(*) AS total
    FROM dbo.items
    WHERE checklist_id IS NOT NULL
    GROUP BY checklist_id
  `);

  const totals = new Map(totalsQ.recordset.map(r => [Number(r.checklist_id), Number(r.total)]));
  const withItems = checklists.find(c => (totals.get(Number(c.id)) || 0) > 0);

  return withItems || checklists[0];
}

app.get('/api/new-data', async (req, res) => {
  try {
    const p = await getPool();

    const checklists = await getChecklists(p);
    const stations = await getStations(p);
    const employees = await getEmployeesForDatalist(p);

    const requested = String(req.query.checklist_code || '').trim();

    let selected = null;
    if (requested) selected = checklists.find(x => x.code === requested) || null;
    if (!selected) selected = await pickDefaultChecklist(p, checklists);

    if (!selected) {
      return res.json({
        checklists: [],
        stations,
        employees,
        selected: null,
        cats: [],
        today: new Date().toISOString().slice(0, 10),
        warn: 'No hay checklists en dbo.checklists.'
      });
    }

    const structure = await getChecklistStructure(p, selected.id);
    const cats = groupCats(structure);

    res.json({
      checklists,
      stations,
      employees,
      selected,
      cats,
      today: new Date().toISOString().slice(0, 10),
      warn: cats.length ? null : `El checklist ${selected.code} no tiene items asignados en dbo.items.checklist_id.`
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/stations', async (req, res) => {
  try {
    const p = await getPool();
    const q = await p.request().query(`SELECT id, name FROM dbo.stations ORDER BY name`);
    res.json(q.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/checklists', async (req, res) => {
  try {
    const p = await getPool();
    const q = await p.request().query(`SELECT id, code, name FROM dbo.checklists ORDER BY name`);
    res.json(q.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/checks', async (req, res) => {
  const {
    from,
    to,
    employee,
    station_id,
    shift,
    checklist_code,
    latest_station,
    only_fail
  } = req.query;

  const latestStation = String(latest_station || '') === '1';
  const onlyFail = String(only_fail || '') === '1';

  try {
    const p = await getPool();
    let where = '1=1';
    const rq = p.request();

    if (from) {
      where += ' AND ch.[date] >= @from';
      rq.input('from', mssql.Date, new Date(from));
    }

    if (to) {
      where += ' AND ch.[date] <= @to';
      rq.input('to', mssql.Date, new Date(to));
    }

    if (station_id) {
      where += ' AND ch.station_id = @sid';
      rq.input('sid', mssql.Int, Number(station_id));
    }

    if (shift) {
      where += ' AND ch.shift = @shift';
      rq.input('shift', mssql.NVarChar(50), String(shift).toLowerCase());
    }

    if (employee) {
      where += ' AND e.full_name LIKE @emp';
      rq.input('emp', mssql.NVarChar(150), `%${employee}%`);
    }

    if (checklist_code) {
      where += ' AND cl.code = @cc';
      rq.input('cc', mssql.NVarChar(50), String(checklist_code));
    }

    rq.input('only_fail', mssql.Bit, onlyFail ? 1 : 0);
    rq.input('latest_station', mssql.Bit, latestStation ? 1 : 0);
    rq.input('lim', mssql.Int, latestStation ? 200 : 80);

    const q = await rq.query(`
      ;WITH Base AS (
        SELECT
          ch.id,
          ch.[date],
          ch.shift,
          ch.score,
          ch.created_at,
          ch.station_id,
          s.name AS station_name,
          e.full_name AS employee_name,
          cl.name AS checklist_name,
          cl.code AS checklist_code,
          ISNULL(aAgg.answered, 0) AS answered,
          ISNULL(aAgg.ok, 0) AS ok,
          ISNULL(aAgg.bad, 0) AS bad,
          CASE WHEN ISNULL(aAgg.bad, 0) > 0 THEN 1 ELSE 0 END AS HasFail,
          ROW_NUMBER() OVER (
            PARTITION BY ch.station_id
            ORDER BY ch.[date] DESC, ch.id DESC
          ) AS rn_station
        FROM dbo.checks ch
        JOIN dbo.stations s ON s.id = ch.station_id
        JOIN dbo.employees e ON e.id = ch.employee_id
        LEFT JOIN dbo.checklists cl ON cl.id = ch.checklist_id
        OUTER APPLY (
          SELECT
            COUNT(*) AS answered,
            SUM(CASE WHEN a.complies = 1 THEN 1 ELSE 0 END) AS ok,
            SUM(CASE WHEN a.complies = 0 THEN 1 ELSE 0 END) AS bad
          FROM dbo.answers a
          WHERE a.check_id = ch.id
        ) aAgg
        WHERE ${where}
          AND (@only_fail = 0 OR ISNULL(aAgg.bad,0) > 0)
      )
      SELECT TOP (@lim)
        id, [date], shift, score, created_at,
        station_id, station_name,
        employee_name, checklist_name, checklist_code,
        answered, ok, bad, HasFail
      FROM Base
      WHERE (@latest_station = 0 OR rn_station = 1)
      ORDER BY [date] DESC, id DESC;
    `);

    res.json(q.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/checks/:id', async (req, res) => {
  const id = Number(req.params.id || 0);
  if (!id) return res.status(400).json({ error: 'id requerido' });

  try {
    const p = await getPool();

    const headQ = await p.request()
      .input('id', mssql.Int, id)
      .query(`
        SELECT
          ch.id,
          ch.[date],
          ch.shift,
          ch.observations,
          ch.score,
          ch.created_at,
          s.name AS station_name,
          e.full_name AS employee_name,
          cl.name AS checklist_name,
          cl.code AS checklist_code,
          ch.checklist_id
        FROM dbo.checks ch
        JOIN dbo.stations s ON s.id = ch.station_id
        JOIN dbo.employees e ON e.id = ch.employee_id
        LEFT JOIN dbo.checklists cl ON cl.id = ch.checklist_id
        WHERE ch.id = @id
      `);

    if (!headQ.recordset.length) return res.status(404).json({ error: 'No encontrado' });
    const head = headQ.recordset[0];

    const checklistId = head.checklist_id;
    if (!checklistId) return res.json({ head, sections: [], warn: 'Este check no tiene checklist_id asignado.' });

    const rowsQ = await p.request()
      .input('id', mssql.Int, id)
      .input('cid', mssql.Int, checklistId)
      .query(`
        SELECT
          c.name AS category,
          i.id AS item_id,
          i.order_index,
          i.[text] AS item_text,
          a.complies,
          a.observation,
          a.photo_url,
          (
            SELECT ap.photo_url AS [url]
            FROM dbo.answer_photos ap
            WHERE ap.check_id = @id AND ap.item_id = i.id
            ORDER BY ap.sort_order, ap.id
            FOR JSON PATH
          ) AS photos_json,
          pe.approved_by,
          pe.approved_signature_url,
          pe.approved_at
        FROM dbo.items i
        JOIN dbo.categories c ON c.id = i.category_id
        LEFT JOIN dbo.answers a ON a.item_id = i.id AND a.check_id = @id
        LEFT JOIN dbo.pendientes pe ON pe.check_id = @id AND pe.item_id = i.id
        WHERE i.checklist_id = @cid
        ORDER BY c.id, i.order_index, i.id
      `);

    const sections = [];
    let current = null;

    for (const r of rowsQ.recordset) {
      if (!current || current.title !== r.category) {
        current = { title: r.category, items: [] };
        sections.push(current);
      }

      current.items.push({
        item_id: r.item_id,
        text: r.item_text,
        complies: r.complies == null ? null : Number(r.complies),
        observation: r.observation || null,
        photo_url: r.photo_url || null,
        photo_urls: parsePhotoUrlsJson(r.photos_json, r.photo_url),
        approved_by: r.approved_by || null,
        approved_signature_url: r.approved_signature_url || null,
        approved_at: r.approved_at || null
      });
    }

    res.json({ head, sections });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/pendientes-open', async (req, res) => {
  const stationId = Number(req.query.station_id || 0);
  const checklistId = Number(req.query.checklist_id || 0);

  if (!stationId || !checklistId) {
    return res.status(400).json({ error: 'station_id y checklist_id requeridos' });
  }

  try {
    const p = await getPool();
    const q = await p.request()
      .input('sid', mssql.Int, stationId)
      .input('cid', mssql.Int, checklistId)
      .query(`
        SELECT
          id AS pendiente_id,
          station_id,
          checklist_id,
          item_id,
          status,
          note,
          opened_check_id,
          last_check_id,
          opened_at,
          updated_at,
          approved_by,
          approved_signature_url,
          approved_at
        FROM dbo.pendientes_open
        WHERE station_id = @sid
          AND checklist_id = @cid
          AND status IN (N'pendiente', N'revision')
        ORDER BY updated_at DESC, id DESC;
      `);

    res.json(q.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/pendientes', async (req, res) => {
  const {
    status = 'pendiente',
    station_id = '',
    employee = '',
    from = '',
    to = '',
    shift = '',
    checklist_code = ''
  } = req.query;

  try {
    const p = await getPool();
    const rq = p.request();
    let where = '1=1';

    if (status && status !== 'all') {
      where += ' AND X.status = @status';
      rq.input('status', mssql.NVarChar(20), String(status));
    }

    if (station_id) {
      where += ' AND X.station_id = @sid';
      rq.input('sid', mssql.Int, Number(station_id));
    }

    if (employee) {
      where += ' AND X.employee_name LIKE @emp';
      rq.input('emp', mssql.NVarChar(150), `%${String(employee)}%`);
    }

    if (from) {
      where += ' AND X.[date] >= @from';
      rq.input('from', mssql.Date, new Date(from));
    }

    if (to) {
      where += ' AND X.[date] <= @to';
      rq.input('to', mssql.Date, new Date(to));
    }

    if (shift) {
      where += ' AND X.shift = @shift';
      rq.input('shift', mssql.NVarChar(50), String(shift).toLowerCase());
    }

    if (checklist_code) {
      where += ' AND X.checklist_code = @cc';
      rq.input('cc', mssql.NVarChar(50), String(checklist_code));
    }

    const q = await rq.query(`
      ;WITH OpenRows AS (
        SELECT
          po.id AS pendiente_id,
          po.status,
          po.note,
          po.opened_at AS created_at,
          po.updated_at,
          CAST(NULL AS DATETIME2(0)) AS completed_at,
          po.approved_by,
          po.approved_signature_url,
          po.approved_at,
          ch.id AS check_id,
          ch.[date],
          ch.shift,
          ch.score,
          ch.station_id,
          s.name AS station_name,
          e.full_name AS employee_name,
          cl.code AS checklist_code,
          cl.name AS checklist_name,
          c.name AS category_name,
          i.id AS item_id,
          i.[text] AS item_text,
          a.complies AS answer_complies,
          a.observation AS answer_observation,
          a.photo_url AS answer_photo_url,
          CAST(N'open' AS NVARCHAR(20)) AS source
        FROM dbo.pendientes_open po
        JOIN dbo.checks ch ON ch.id = po.last_check_id
        JOIN dbo.items i ON i.id = po.item_id
        JOIN dbo.categories c ON c.id = i.category_id
        JOIN dbo.stations s ON s.id = ch.station_id
        JOIN dbo.employees e ON e.id = ch.employee_id
        LEFT JOIN dbo.checklists cl ON cl.id = ch.checklist_id
        LEFT JOIN dbo.answers a ON a.check_id = ch.id AND a.item_id = po.item_id
      ),
      LegacyLatest AS (
        SELECT
          pendiente_id,
          status,
          note,
          created_at,
          updated_at,
          completed_at,
          approved_by,
          approved_signature_url,
          approved_at,
          check_id,
          [date],
          shift,
          score,
          station_id,
          station_name,
          employee_name,
          checklist_code,
          checklist_name,
          category_name,
          item_id,
          item_text,
          answer_complies,
          answer_observation,
          answer_photo_url,
          source
        FROM (
          SELECT
            pe.id AS pendiente_id,
            pe.status,
            pe.note,
            pe.created_at,
            pe.updated_at,
            pe.completed_at,
            pe.approved_by,
            pe.approved_signature_url,
            pe.approved_at,
            ch.id AS check_id,
            ch.[date],
            ch.shift,
            ch.score,
            ch.station_id,
            s.name AS station_name,
            e.full_name AS employee_name,
            cl.code AS checklist_code,
            cl.name AS checklist_name,
            c.name AS category_name,
            i.id AS item_id,
            i.[text] AS item_text,
            a.complies AS answer_complies,
            a.observation AS answer_observation,
            a.photo_url AS answer_photo_url,
            CAST(N'pendientes' AS NVARCHAR(20)) AS source,
            ROW_NUMBER() OVER (
              PARTITION BY ch.station_id, ch.checklist_id, pe.item_id
              ORDER BY pe.updated_at DESC, pe.id DESC
            ) AS rn
          FROM dbo.pendientes pe
          JOIN dbo.checks ch ON ch.id = pe.check_id
          JOIN dbo.items i ON i.id = pe.item_id
          JOIN dbo.categories c ON c.id = i.category_id
          JOIN dbo.stations s ON s.id = ch.station_id
          JOIN dbo.employees e ON e.id = ch.employee_id
          LEFT JOIN dbo.checklists cl ON cl.id = ch.checklist_id
          LEFT JOIN dbo.answers a ON a.check_id = pe.check_id AND a.item_id = pe.item_id
          WHERE pe.status IN (N'pendiente', N'revision')
            AND NOT EXISTS (
              SELECT 1
              FROM dbo.pendientes_open po
              WHERE po.station_id = ch.station_id
                AND po.checklist_id = ch.checklist_id
                AND po.item_id = pe.item_id
            )
        ) Z
        WHERE Z.rn = 1
      ),
      FallbackRojo AS (
        SELECT
          CAST(NULL AS INT) AS pendiente_id,
          CAST(N'pendiente' AS NVARCHAR(20)) AS status,
          a.observation AS note,
          ISNULL(ch.created_at, SYSDATETIME()) AS created_at,
          SYSDATETIME() AS updated_at,
          CAST(NULL AS DATETIME2(0)) AS completed_at,
          CAST(NULL AS NVARCHAR(150)) AS approved_by,
          CAST(NULL AS NVARCHAR(1000)) AS approved_signature_url,
          CAST(NULL AS DATETIME2(0)) AS approved_at,
          ch.id AS check_id,
          ch.[date],
          ch.shift,
          ch.score,
          ch.station_id,
          s.name AS station_name,
          e.full_name AS employee_name,
          cl.code AS checklist_code,
          cl.name AS checklist_name,
          c.name AS category_name,
          i.id AS item_id,
          i.[text] AS item_text,
          a.complies AS answer_complies,
          a.observation AS answer_observation,
          a.photo_url AS answer_photo_url,
          CAST(N'answers' AS NVARCHAR(20)) AS source
        FROM dbo.answers a
        JOIN dbo.checks ch ON ch.id = a.check_id
        JOIN dbo.items i ON i.id = a.item_id
        JOIN dbo.categories c ON c.id = i.category_id
        JOIN dbo.stations s ON s.id = ch.station_id
        JOIN dbo.employees e ON e.id = ch.employee_id
        LEFT JOIN dbo.checklists cl ON cl.id = ch.checklist_id
        WHERE a.complies = 0
          AND NOT EXISTS (
            SELECT 1 FROM dbo.pendientes p2
            WHERE p2.check_id = a.check_id AND p2.item_id = a.item_id
          )
          AND NOT EXISTS (
            SELECT 1 FROM dbo.pendientes_open po
            WHERE po.station_id = ch.station_id
              AND po.checklist_id = ch.checklist_id
              AND po.item_id = a.item_id
          )
      ),
      X AS (
        SELECT
          pendiente_id, status, note, created_at, updated_at, completed_at,
          approved_by, approved_signature_url, approved_at,
          check_id, [date], shift, score, station_id, station_name, employee_name,
          checklist_code, checklist_name,
          category_name, item_id, item_text,
          answer_complies, answer_observation, answer_photo_url,
          source
        FROM OpenRows
        UNION ALL
        SELECT
          pendiente_id, status, note, created_at, updated_at, completed_at,
          approved_by, approved_signature_url, approved_at,
          check_id, [date], shift, score, station_id, station_name, employee_name,
          checklist_code, checklist_name,
          category_name, item_id, item_text,
          answer_complies, answer_observation, answer_photo_url,
          source
        FROM LegacyLatest
        UNION ALL
        SELECT
          pendiente_id, status, note, created_at, updated_at, completed_at,
          approved_by, approved_signature_url, approved_at,
          check_id, [date], shift, score, station_id, station_name, employee_name,
          checklist_code, checklist_name,
          category_name, item_id, item_text,
          answer_complies, answer_observation, answer_photo_url,
          source
        FROM FallbackRojo
      )
      SELECT TOP 500 *
      FROM X
      WHERE ${where}
      ORDER BY
        CASE WHEN X.status = 'pendiente' THEN 0 ELSE 1 END,
        X.updated_at DESC,
        X.check_id DESC,
        X.item_id DESC;
    `);

    res.json(q.recordset);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/pendientes/:id', async (req, res) => {
  const id = Number(req.params.id || 0);
  const status = String(req.body.status || '').trim().toLowerCase();
  const note = req.body.note == null ? null : String(req.body.note);
  const signerName = String(req.body.signer_name || '').trim() || null;
  const signaturePng = req.body.signature_png ? String(req.body.signature_png) : null;

  if (!id) return res.status(400).json({ error: 'id requerido' });
  if (!['pendiente', 'revision', 'completado'].includes(status)) {
    return res.status(400).json({ error: 'status inválido (pendiente|revision|completado)' });
  }

  let trx;
  let mailEvent = null;

  try {
    const p = await getPool();
    trx = new mssql.Transaction(p);
    await trx.begin();

    const openRow = await getOpenRowById(trx, id);

    if (openRow) {
      const checkId = Number(openRow.last_check_id || 0);
      const itemId = Number(openRow.item_id || 0);

      if (!checkId || !itemId) throw new Error('pendiente_open inválido (sin last_check_id/item_id)');

      if (status === 'completado') {
        const sigUrl = signaturePng
          ? await saveSignaturePng({ checkId, itemId, signaturePngDataUrl: signaturePng })
          : null;

        await completePendienteByCheckItem(trx, {
          checkId,
          itemId,
          note,
          approvedBy: signerName,
          approvedSignatureUrl: sigUrl
        });

        await completeOpenById(trx, {
          openId: id,
          approvedBy: signerName,
          approvedSignatureUrl: sigUrl,
          note
        });
      } else {
        await setOpenStatusById(trx, { openId: id, status, note });
        await upsertPendienteStatus(trx, { checkId, itemId, note, status });
        if (status === 'revision') mailEvent = { type: 'revision', checkId, itemId, note, status };
      }

      await trx.commit();
      const email = mailEvent ? await sendPendingEmailSafe({ ...mailEvent, req }) : null;
      return res.json({ ok: true, mode: 'open', email_sent: email ? email.sent : false, emailSent: email ? email.sent : false, email_error: email ? email.error || null : null, emailError: email ? email.error || null : null });
    }

    if (status === 'completado') {
      const got = await new mssql.Request(trx)
        .input('id', mssql.Int, id)
        .query(`SELECT TOP 1 id, check_id, item_id FROM dbo.pendientes WHERE id = @id`);

      if (!got.recordset.length) throw new Error('Pendiente no encontrado');
      const row = got.recordset[0];

      const sigUrl = signaturePng
        ? await saveSignaturePng({ checkId: row.check_id, itemId: row.item_id, signaturePngDataUrl: signaturePng })
        : null;

      await completePendienteAndFixAnswer(trx, {
        pendienteId: id,
        note,
        approvedBy: signerName,
        approvedSignatureUrl: sigUrl
      });
    } else {
      await new mssql.Request(trx)
        .input('id', mssql.Int, id)
        .input('note', mssql.NVarChar(mssql.MAX), note)
        .input('status', mssql.NVarChar(20), status)
        .query(`
          UPDATE dbo.pendientes
          SET status = @status,
              note = COALESCE(@note, note),
              updated_at = SYSDATETIME(),
              completed_at = NULL,
              approved_by = NULL,
              approved_signature_url = NULL,
              approved_at = NULL
          WHERE id = @id
        `);

      if (status === 'revision') {
        const info = await new mssql.Request(trx)
          .input('id', mssql.Int, id)
          .query(`SELECT TOP 1 check_id, item_id FROM dbo.pendientes WHERE id = @id`);
        const r = info.recordset[0];
        if (r) mailEvent = { type: 'revision', checkId: r.check_id, itemId: r.item_id, note, status };
      }
    }

    await trx.commit();
    const email = mailEvent ? await sendPendingEmailSafe({ ...mailEvent, req }) : null;
    res.json({ ok: true, mode: 'legacy', email_sent: email ? email.sent : false, emailSent: email ? email.sent : false, email_error: email ? email.error || null : null, emailError: email ? email.error || null : null });
  } catch (err) {
    try {
      if (trx) await trx.rollback();
    } catch {}

    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/pendientes', async (req, res) => {
  const checkId = Number(req.body.check_id || 0);
  const itemId = Number(req.body.item_id || 0);
  const status = String(req.body.status || '').trim().toLowerCase();
  const note = req.body.note == null ? null : String(req.body.note);
  const signerName = String(req.body.signer_name || '').trim() || null;
  const signaturePng = req.body.signature_png ? String(req.body.signature_png) : null;

  if (!checkId || !itemId) return res.status(400).json({ error: 'check_id e item_id requeridos' });
  if (!['pendiente', 'revision', 'completado'].includes(status)) {
    return res.status(400).json({ error: 'status inválido (pendiente|revision|completado)' });
  }

  let trx;
  let mailEvent = null;

  try {
    const p = await getPool();
    trx = new mssql.Transaction(p);
    await trx.begin();

    const head = await getCheckHeadForOpen(trx, checkId);
    const stationId = Number(head?.station_id || 0);
    const checklistId = Number(head?.checklist_id || 0);

    if (status === 'completado') {
      const sigUrl = signaturePng
        ? await saveSignaturePng({ checkId, itemId, signaturePngDataUrl: signaturePng })
        : null;

      await completePendienteByCheckItem(trx, {
        checkId,
        itemId,
        note,
        approvedBy: signerName,
        approvedSignatureUrl: sigUrl
      });

      if (stationId && checklistId) {
        await completeOpenByKey(trx, {
          stationId,
          checklistId,
          itemId,
          checkId,
          approvedBy: signerName,
          approvedSignatureUrl: sigUrl,
          note
        });
      }
    } else {
      await upsertPendienteStatus(trx, { checkId, itemId, note, status });

      await new mssql.Request(trx)
        .input('check_id', mssql.Int, Number(checkId))
        .input('item_id', mssql.Int, Number(itemId))
        .query(`
          UPDATE dbo.pendientes
          SET approved_by = NULL,
              approved_signature_url = NULL,
              approved_at = NULL,
              completed_at = NULL
          WHERE check_id = @check_id AND item_id = @item_id AND status <> N'completado';
        `);

      if (stationId && checklistId) {
        await upsertPendienteOpen(trx, {
          stationId,
          checklistId,
          itemId,
          status,
          note,
          checkId
        });
      }

      if (status === 'revision') mailEvent = { type: 'revision', checkId, itemId, note, status };
    }

    await trx.commit();
    const email = mailEvent ? await sendPendingEmailSafe({ ...mailEvent, req }) : null;
    res.json({ ok: true, email_sent: email ? email.sent : false, emailSent: email ? email.sent : false, email_error: email ? email.error || null : null, emailError: email ? email.error || null : null });
  } catch (err) {
    try {
      if (trx) await trx.rollback();
    } catch {}

    res.status(500).json({ error: err.message });
  }
});

app.post('/api/pendientes/:id/revision', upload.single('photo'), async (req, res) => {
  const id = Number(req.params.id || 0);
  const note = req.body.note == null ? null : String(req.body.note);
  const status = 'revision';

  if (!id) return res.status(400).json({ error: 'id requerido' });

  let trx;

  try {
    const p = await getPool();
    trx = new mssql.Transaction(p);
    await trx.begin();

    const openRow = await getOpenRowById(trx, id);

    let checkId;
    let itemId;

    if (openRow) {
      checkId = Number(openRow.last_check_id || 0);
      itemId = Number(openRow.item_id || 0);
    } else {
      const got = await new mssql.Request(trx)
        .input('id', mssql.Int, id)
        .query(`SELECT TOP 1 id, check_id, item_id FROM dbo.pendientes WHERE id = @id`);

      if (!got.recordset.length) throw new Error('Pendiente no encontrado');

      checkId = Number(got.recordset[0].check_id);
      itemId = Number(got.recordset[0].item_id);
    }

    let photoUrl = null;
    let photoTakenAt = null;

    if (req.file && req.file.path) {
      const destDir = path.join(CHECKS_DIR, String(checkId));
      fs.mkdirSync(destDir, { recursive: true });

      const ext = (path.extname(req.file.originalname || '') || '.jpg').toLowerCase();
      const finalName = `rev_item_${itemId}_${Date.now()}${ext}`;
      const finalPath = path.join(destDir, finalName);

      await moveFile(req.file.path, finalPath);
      photoUrl = `/uploads/checks/${checkId}/${finalName}`;
      photoTakenAt = new Date();

      await new mssql.Request(trx)
        .input('check_id', mssql.Int, Number(checkId))
        .input('item_id', mssql.Int, Number(itemId))
        .input('photo_url', mssql.NVarChar(1000), photoUrl)
        .input('photo_taken_at', mssql.DateTime2, photoTakenAt)
        .query(`
          MERGE dbo.answers AS T
          USING (SELECT @check_id AS check_id, @item_id AS item_id) AS S
          ON (T.check_id = S.check_id AND T.item_id = S.item_id)
          WHEN MATCHED THEN
            UPDATE SET photo_url = @photo_url, photo_taken_at = @photo_taken_at, updated_at = SYSDATETIME()
          WHEN NOT MATCHED THEN
            INSERT (check_id, item_id, complies, observation, photo_url, photo_taken_at, updated_at)
            VALUES (@check_id, @item_id, 0, NULL, @photo_url, @photo_taken_at, SYSDATETIME());
        `);
    }

    if (openRow) {
      await setOpenStatusById(trx, { openId: id, status, note });
      await upsertPendienteStatus(trx, { checkId, itemId, note, status });
    } else {
      await new mssql.Request(trx)
        .input('id', mssql.Int, id)
        .input('note', mssql.NVarChar(mssql.MAX), note)
        .input('status', mssql.NVarChar(20), status)
        .query(`
          UPDATE dbo.pendientes
          SET status = @status,
              note = COALESCE(@note, note),
              updated_at = SYSDATETIME(),
              completed_at = NULL,
              approved_by = NULL,
              approved_signature_url = NULL,
              approved_at = NULL
          WHERE id = @id
        `);
    }

    await trx.commit();

    const email = await sendPendingEmailSafe({
      type: 'revision',
      checkId,
      itemId,
      note,
      status,
      photoUrl,
      req
    });

    res.json({ ok: true, photo_url: photoUrl, email_sent: email.sent, emailSent: email.sent, email_error: email.error || null, emailError: email.error || null });
  } catch (err) {
    try {
      if (trx) await trx.rollback();
    } catch {}

    try {
      if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    } catch {}

    res.status(500).json({ error: err.message });
  }
});

app.post('/submit', upload.any(), async (req, res) => {
  let trx;
  let committed = false;

  try {
    const p = await getPool();

    const checklistCode = String(req.body.checklist_code || '').trim();
    const stationId = Number(req.body.station_id || 0);
    const employeeName = String(req.body.employee_name || '').trim();
    const shift = String(req.body.shift || '').trim().toLowerCase();
    const dateStr = String(req.body.date || '').slice(0, 10);
    const checkObs = String(req.body.check_observations || '').trim() || null;

    if (!checklistCode) throw new Error('Checklist requerido');
    if (!stationId) throw new Error('Estación requerida');
    if (!employeeName) throw new Error('Empleado requerido');
    if (!dateStr) throw new Error('Fecha requerida');
    if (!shift) throw new Error('Turno requerido');

    const checklistQ = await p.request()
      .input('code', mssql.NVarChar(50), checklistCode)
      .query(`SELECT TOP 1 id, code, name FROM dbo.checklists WHERE code = @code`);

    if (!checklistQ.recordset.length) throw new Error('Checklist no encontrado');
    const checklist = checklistQ.recordset[0];

    const itemsQ = await p.request()
      .input('cid', mssql.Int, checklist.id)
      .query(`
        SELECT i.id AS item_id
        FROM dbo.items i
        WHERE i.checklist_id = @cid
        ORDER BY i.category_id, i.order_index, i.id
      `);

    const itemIds = itemsQ.recordset.map(r => r.item_id);
    if (!itemIds.length) throw new Error(`Este checklist (${checklist.code}) no tiene items asignados (dbo.items.checklist_id)`);

    const files = Array.isArray(req.files) ? req.files : [];
    const filesByField = getFilesByField(files);

    trx = new mssql.Transaction(p);
    await trx.begin();

    const stQ = await new mssql.Request(trx)
      .input('id', mssql.Int, stationId)
      .query(`SELECT id FROM dbo.stations WHERE id = @id`);

    if (!stQ.recordset.length) throw new Error('Estación no encontrada');

    const employeeId = await upsertEmployee(trx, employeeName);

    const insCheck = await new mssql.Request(trx)
      .input('station_id', mssql.Int, stationId)
      .input('employee_id', mssql.Int, employeeId)
      .input('shift', mssql.NVarChar(50), shift)
      .input('date', mssql.Date, new Date(dateStr))
      .input('observations', mssql.NVarChar(mssql.MAX), checkObs)
      .input('checklist_id', mssql.Int, checklist.id)
      .query(`
        INSERT INTO dbo.checks (station_id, employee_id, shift, [date], observations, score, checklist_id)
        OUTPUT inserted.id
        VALUES (@station_id, @employee_id, @shift, @date, @observations, NULL, @checklist_id)
      `);

    const checkId = insCheck.recordset[0].id;

    const destDir = path.join(CHECKS_DIR, String(checkId));
    fs.mkdirSync(destDir, { recursive: true });

    const openMap = await getOpenMapForChecklist(trx, { stationId, checklistId: checklist.id });

    let okCount = 0;
    const pendingEmailEvents = [];

    for (const itemId of itemIds) {
      const openStatus = openMap.get(Number(itemId));
      const ansKey = `ans_${itemId}`;
      const obsKey = `obs_${itemId}`;
      const photoKey = `photo_${itemId}`;

      const raw = String(req.body[ansKey] ?? '').trim();
      if (raw !== '0' && raw !== '1') throw new Error(`Falta respuesta en item ${itemId}`);

      const complies = raw === '1' ? 1 : 0;
      if (complies === 1) okCount++;

      const observation = String(req.body[obsKey] || '').trim() || null;

      let photoUrl = null;
      let photoTakenAt = null;

      const savedPhotos = await saveAnswerPhotos(trx, {
        files: filesByField.get(photoKey) || [],
        destDir,
        checkId,
        itemId
      });

      if (savedPhotos.length) {
        photoUrl = savedPhotos[0].photoUrl;
        photoTakenAt = new Date();
      }

      await new mssql.Request(trx)
        .input('check_id', mssql.Int, checkId)
        .input('item_id', mssql.Int, itemId)
        .input('complies', mssql.Bit, complies)
        .input('observation', mssql.NVarChar(mssql.MAX), observation)
        .input('photo_url', mssql.NVarChar(1000), photoUrl)
        .input('photo_taken_at', mssql.DateTime2, photoTakenAt)
        .query(`
          MERGE dbo.answers AS T
          USING (SELECT @check_id AS check_id, @item_id AS item_id) AS S
          ON (T.check_id = S.check_id AND T.item_id = S.item_id)
          WHEN MATCHED THEN
            UPDATE SET
              complies = @complies,
              observation = @observation,
              photo_url = @photo_url,
              photo_taken_at = @photo_taken_at,
              updated_at = SYSDATETIME()
          WHEN NOT MATCHED THEN
            INSERT (check_id, item_id, complies, observation, photo_url, photo_taken_at, updated_at)
            VALUES (@check_id, @item_id, @complies, @observation, @photo_url, @photo_taken_at, SYSDATETIME());
        `);

      if (complies === 0) {
        await upsertPendienteStatus(trx, {
          checkId,
          itemId,
          note: observation || null,
          status: 'pendiente'
        });

        await upsertPendienteOpen(trx, {
          stationId,
          checklistId: checklist.id,
          itemId,
          status: openStatus || 'pendiente',
          note: observation || null,
          checkId
        });

        // Dispara correo solo cuando nace un pendiente nuevo.
        // El correo será un resumen por estación e incluirá también los pendientes abiertos anteriores.
        if (!openStatus) {
          pendingEmailEvents.push({
            type: 'nuevo',
            checkId,
            itemId,
            note: observation || null,
            status: 'pendiente',
            photoUrl,
            isNew: true
          });
        }
      } else {
        if (openStatus) {
          await upsertPendienteOpen(trx, {
            stationId,
            checklistId: checklist.id,
            itemId,
            status: openStatus,
            note: null,
            checkId
          });
        }

        await maybeCompletePendienteWhenCompliesIs1(trx, { checkId, itemId });
      }
    }

    const total = itemIds.length;
    const score = total ? Math.round((okCount / total) * 100) : null;

    await new mssql.Request(trx)
      .input('id', mssql.Int, checkId)
      .input('score', mssql.Int, score)
      .query(`UPDATE dbo.checks SET score = @score WHERE id = @id`);

    await trx.commit();
    committed = true;
    trx = null;

    // Calcula la URL antes de responder; así no retenemos el req completo.
    const mailBaseUrl = getBaseUrl(req);

    // 303 evita que el navegador intente repetir el POST al redirigir.
    res.redirect(303, `/detalle.html?id=${encodeURIComponent(checkId)}`);

    // Los correos se procesan sin bloquear el guardado ni la redirección.
    queuePostCommitNotifications({
      pendingEmailEvents,
      checkId,
      baseUrl: mailBaseUrl
    });

    return;
  } catch (err) {
    try {
      const files = Array.isArray(req.files) ? req.files : [];
      for (const f of files) {
        if (f?.path && fs.existsSync(f.path)) fs.unlinkSync(f.path);
      }
    } catch {}

    try {
      if (trx && !committed) await trx.rollback();
    } catch {}

    if (res.headersSent) {
      console.error('Error después de responder /submit:', err);
      return;
    }

    res.status(500).type('html').send(`
      <div style="font-family:system-ui;padding:16px">
        <h3>Error</h3>
        <pre>${esc(err.message)}</pre>
        <a href="/">Volver</a>
      </div>
    `);
  }
});

/* =========================
   REPORTES POR FECHA
   Integrado directamente en server.js
   ========================= */
app.get('/reportes', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'reportes.html')));


function asYMDOrNull(value) {
  const s = String(value || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function cleanText(value) {
  return String(value ?? "").replace(/[\r\n]+/g, " ").trim();
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function fmtYMDToDMY(value) {
  const s = String(value || "").slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-");
    return `${d}/${m}/${y}`;
  }
  return s || "-";
}

function parseEmailList(value) {
  const unique = [...new Set(String(value || "")
    .split(/[;,\n ]+/)
    .map((x) => x.trim())
    .filter(Boolean))];

  const valid = [];
  const invalid = [];

  for (const email of unique) {
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) valid.push(email);
    else invalid.push(email);
  }

  return { valid, invalid };
}

function getMailer() {
  const port = Number(process.env.SMTP_PORT || 465);

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

function reportesGetBaseUrl(req) {
  return String(process.env.PUBLIC_APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
}

function normalizeParams(req) {
  const desde = asYMDOrNull(req.query.desde || req.query.from || req.body?.desde || req.body?.from);
  const hasta = asYMDOrNull(req.query.hasta || req.query.to || req.body?.hasta || req.body?.to);

  if (!desde) {
    const err = new Error("desde inválido, usa YYYY-MM-DD");
    err.statusCode = 400;
    throw err;
  }

  if (!hasta) {
    const err = new Error("hasta inválido, usa YYYY-MM-DD");
    err.statusCode = 400;
    throw err;
  }

  if (desde > hasta) {
    const err = new Error("La fecha desde no puede ser mayor que hasta.");
    err.statusCode = 400;
    throw err;
  }

  function intOrNull(...names) {
    for (const name of names) {
      const raw = req.query[name] ?? req.body?.[name];
      if (raw === undefined || raw === null || raw === "") continue;
      const n = Number(raw);
      if (!Number.isFinite(n)) {
        const err = new Error(`${name} inválido`);
        err.statusCode = 400;
        throw err;
      }
      return n;
    }
    return null;
  }

  function intListOrNull(...names) {
    for (const name of names) {
      const raw = req.query[name] ?? req.body?.[name];
      if (raw === undefined || raw === null || raw === "") continue;

      const values = String(raw)
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);

      const ids = values.map((value) => {
        const n = Number(value);

        if (!Number.isInteger(n) || n <= 0) {
          const err = new Error(`${name} inválido`);
          err.statusCode = 400;
          throw err;
        }

        return n;
      });

      return [...new Set(ids)].join(",");
    }

    return null;
  }

  const resultado = String(req.query.resultado || req.body?.resultado || "").trim().toUpperCase();
  if (resultado && !["CUMPLE", "NO_CUMPLE"].includes(resultado)) {
    const err = new Error("resultado inválido");
    err.statusCode = 400;
    throw err;
  }

  const conObs = String(req.query.conObs ?? req.body?.conObs ?? "").trim();
  const conFoto = String(req.query.conFoto ?? req.body?.conFoto ?? "").trim();

  const stationIds =
    intListOrNull("stationIds", "estacionIds") ||
    (() => {
      const stationId = intOrNull("stationId", "estacionId");
      return stationId == null ? null : String(stationId);
    })();

  return {
    desde,
    hasta,
    stationIds,
    employeeId: intOrNull("employeeId", "colaboradorId"),
    checklistId: intOrNull("checklistId"),
    turno: String(req.query.turno || req.body?.turno || "").trim() || null,
    resultado: resultado || null,
    conObs: conObs === "1" || conObs === "0" ? conObs : null,
    conFoto: conFoto === "1" || conFoto === "0" ? conFoto : null,
  };
}

async function getReportePorFechaData(req) {
  const p = normalizeParams(req);
  const pool = await getPool();

  const detalleQ = await pool.request()
    .input("Desde", mssql.VarChar(10), p.desde)
    .input("Hasta", mssql.VarChar(10), p.hasta)
    .input("StationIds", mssql.NVarChar(mssql.MAX), p.stationIds)
    .input("EmployeeId", mssql.Int, p.employeeId)
    .input("ChecklistId", mssql.Int, p.checklistId)
    .input("Turno", mssql.NVarChar(50), p.turno)
    .input("Resultado", mssql.VarChar(20), p.resultado)
    .input("ConObs", mssql.VarChar(1), p.conObs)
    .input("ConFoto", mssql.VarChar(1), p.conFoto)
    .query(`
      SELECT
        ch.id AS check_id,
        CONVERT(varchar(10), ch.[date], 23) AS fecha,
        ch.shift AS turno,
        ch.score AS calificacion,
        ch.observations AS observacion_general,
        ch.created_at,

        st.id AS station_id,
        st.name AS estacion,

        emp.id AS employee_id,
        emp.full_name AS colaborador,

        cl.id AS checklist_id,
        cl.code AS checklist_code,
        cl.name AS checklist,

        cat.id AS category_id,
        cat.name AS categoria,

        it.id AS item_id,
        it.order_index,
        it.text AS item,

        ans.id AS answer_id,
        CAST(ans.complies AS int) AS cumple,
        CASE WHEN ans.complies = 1 THEN 'CUMPLE' ELSE 'NO CUMPLE' END AS resultado,
        ans.observation AS observacion_item,
        ans.photo_url,
        ans.photo_taken_at,

        COALESCE(f.total_fotos, 0) AS total_fotos,
        f.fotos
      FROM dbo.checks ch
      INNER JOIN dbo.stations st
        ON st.id = ch.station_id
      INNER JOIN dbo.employees emp
        ON emp.id = ch.employee_id
      LEFT JOIN dbo.checklists cl
        ON cl.id = ch.checklist_id
      INNER JOIN dbo.answers ans
        ON ans.check_id = ch.id
      INNER JOIN dbo.items it
        ON it.id = ans.item_id
      INNER JOIN dbo.categories cat
        ON cat.id = it.category_id
      OUTER APPLY (
        SELECT
          COUNT(*) AS total_fotos,
          STUFF((
            SELECT ' | ' + ap2.photo_url
            FROM dbo.answer_photos ap2
            WHERE ap2.check_id = ch.id
              AND ap2.item_id = it.id
            ORDER BY ap2.sort_order, ap2.id
            FOR XML PATH(''), TYPE
          ).value('.', 'nvarchar(max)'), 1, 3, '') AS fotos
        FROM dbo.answer_photos ap
        WHERE ap.check_id = ch.id
          AND ap.item_id = it.id
      ) f
      WHERE ch.[date] >= CONVERT(date, @Desde, 23)
        AND ch.[date] <= CONVERT(date, @Hasta, 23)
        AND (
          @StationIds IS NULL
          OR ch.station_id IN (
            SELECT TRY_CONVERT(int, LTRIM(RTRIM(value)))
            FROM STRING_SPLIT(@StationIds, ',')
          )
        )
        AND (@EmployeeId IS NULL OR ch.employee_id = @EmployeeId)
        AND (@ChecklistId IS NULL OR ch.checklist_id = @ChecklistId)
        AND (@Turno IS NULL OR ch.shift = @Turno)
        AND (
          @Resultado IS NULL
          OR (@Resultado = 'CUMPLE' AND ans.complies = 1)
          OR (@Resultado = 'NO_CUMPLE' AND ans.complies = 0)
        )
        AND (
          @ConObs IS NULL
          OR (@ConObs = '1' AND (
              NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(max), ans.observation))), '') IS NOT NULL
              OR NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(max), ch.observations))), '') IS NOT NULL
          ))
          OR (@ConObs = '0' AND (
              NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(max), ans.observation))), '') IS NULL
              AND NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(max), ch.observations))), '') IS NULL
          ))
        )
        AND (
          @ConFoto IS NULL
          OR (@ConFoto = '1' AND COALESCE(f.total_fotos, 0) > 0)
          OR (@ConFoto = '0' AND COALESCE(f.total_fotos, 0) = 0)
        )
      ORDER BY
        ch.[date] DESC,
        st.name,
        emp.full_name,
        cl.name,
        cat.id,
        it.order_index;
    `);

  const detalle = detalleQ.recordset || [];

const liberadosQ = await pool.request()
  .input("Desde", mssql.VarChar(10), p.desde)
  .input("Hasta", mssql.VarChar(10), p.hasta)
  .input("StationIds", mssql.NVarChar(mssql.MAX), p.stationIds)
  .input("ChecklistId", mssql.Int, p.checklistId)
  .query(`
    SELECT TOP 500
      po.id AS pendiente_id,
      'pendientes_open' AS origen,
      po.station_id,
      po.checklist_id,
      po.item_id,
      st.name AS estacion,
      cl.name AS checklist,
      cat.name AS categoria,
      it.[text] AS pendiente,
      po.status,
      po.opened_at AS fecha_apertura,
      COALESCE(po.approved_at, po.updated_at) AS fecha_liberado,
      po.approved_by AS liberado_por,
      po.note AS observacion,
      po.opened_check_id AS check_origen,
      po.last_check_id AS check_ultimo
    FROM dbo.pendientes_open po
    INNER JOIN dbo.stations st
      ON st.id = po.station_id
    LEFT JOIN dbo.checklists cl
      ON cl.id = po.checklist_id
    INNER JOIN dbo.items it
      ON it.id = po.item_id
    INNER JOIN dbo.categories cat
      ON cat.id = it.category_id
    WHERE po.status = N'completado'
      AND CONVERT(date, COALESCE(po.approved_at, po.updated_at))
          BETWEEN CONVERT(date, @Desde, 23) AND CONVERT(date, @Hasta, 23)
      AND (
        @StationIds IS NULL
        OR po.station_id IN (
          SELECT TRY_CONVERT(int, LTRIM(RTRIM(value)))
          FROM STRING_SPLIT(@StationIds, ',')
        )
      )
      AND (@ChecklistId IS NULL OR po.checklist_id = @ChecklistId)
    ORDER BY COALESCE(po.approved_at, po.updated_at) DESC;
  `);

const pendientesLiberados = liberadosQ.recordset || [];

const checkMap = new Map();
  const stationMap = new Map();
  const observaciones = [];
  const obsGeneralSeen = new Set();

  let totalCumple = 0;
  let totalNoCumple = 0;
  let totalFotos = 0;

  for (const row of detalle) {
    const checkId = Number(row.check_id);
    const stationId = Number(row.station_id);

    if (!checkMap.has(checkId)) {
      checkMap.set(checkId, {
        id: checkId,
        station_id: stationId,
        estacion: row.estacion,
        score: Number(row.calificacion || 0),
      });
    }

    if (!stationMap.has(stationId)) {
      stationMap.set(stationId, {
        station_id: stationId,
        estacion: row.estacion,
        checks: new Set(),
        totalCumple: 0,
        totalNoCumple: 0,
        scores: new Map(),
        totalObservaciones: 0,
        totalFotos: 0,
      });
    }

    const st = stationMap.get(stationId);
    st.checks.add(checkId);
    st.scores.set(checkId, Number(row.calificacion || 0));

    if (Number(row.cumple) === 1) {
      totalCumple += 1;
      st.totalCumple += 1;
    } else {
      totalNoCumple += 1;
      st.totalNoCumple += 1;
    }

    totalFotos += Number(row.total_fotos || 0);
    st.totalFotos += Number(row.total_fotos || 0);

    const obsItem = cleanText(row.observacion_item);
    if (obsItem) {
      observaciones.push({
        tipo: "Observación del ítem",
        fecha: row.fecha,
        estacion: row.estacion,
        colaborador: row.colaborador,
        checklist: row.checklist,
        categoria: row.categoria,
        item: row.item,
        observacion: obsItem,
      });
      st.totalObservaciones += 1;
    }

    const obsGeneral = cleanText(row.observacion_general);
    const obsKey = `${checkId}:general`;
    if (obsGeneral && !obsGeneralSeen.has(obsKey)) {
      obsGeneralSeen.add(obsKey);
      observaciones.push({
        tipo: "Observación general",
        fecha: row.fecha,
        estacion: row.estacion,
        colaborador: row.colaborador,
        checklist: row.checklist,
        categoria: "",
        item: "",
        observacion: obsGeneral,
      });
      st.totalObservaciones += 1;
    }
  }

  const scores = [...checkMap.values()].map((c) => Number(c.score || 0));
  const promedioGeneral = scores.length
    ? scores.reduce((a, b) => a + b, 0) / scores.length
    : 0;

  const resumenPorEstacion = [...stationMap.values()]
    .map((s) => {
      const scoreVals = [...s.scores.values()];
      const promedio = scoreVals.length
        ? scoreVals.reduce((a, b) => a + b, 0) / scoreVals.length
        : 0;

      return {
        station_id: s.station_id,
        estacion: s.estacion,
        totalChecklists: s.checks.size,
        totalCumple: s.totalCumple,
        totalNoCumple: s.totalNoCumple,
        promedio,
        totalObservaciones: s.totalObservaciones,
        totalFotos: s.totalFotos,
      };
    })
    .sort((a, b) => String(a.estacion).localeCompare(String(b.estacion)));

  return {
  filtros: p,
  resumenGeneral: {
    totalChecklists: checkMap.size,
    totalEstaciones: stationMap.size,
    totalRespuestas: detalle.length,
    totalCumple,
    totalNoCumple,
    promedioGeneral,
    totalObservaciones: observaciones.length,
    totalFotos,
    totalPendientesLiberados: pendientesLiberados.length
  },
  resumenPorEstacion,
  detalle,
  detalleNoCumple: detalle.filter((x) => Number(x.cumple) === 0),
  pendientesLiberados,
  observaciones,
};
}
function sendPdf(doc) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

async function crearPdfReporte(req, data) {
  const doc = new PDFDocument({
    size: "LETTER",
    layout: "landscape",
    margin: 30,
    bufferPages: true
  });

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const width = right - left;
  const bottom = doc.page.height - 46;

  function clean(value) {
    const s = cleanText(value);
    return s || "-";
  }

  function fmtDateTimeMX(value) {
    if (!value) return "-";

    const d = new Date(value);

    if (Number.isNaN(+d)) {
      return String(value || "-");
    }

    return d.toLocaleString("es-MX", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function pageHeader() {
    doc.rect(0, 0, doc.page.width, 64).fill("#111827");

    doc.font("Helvetica-Bold")
      .fontSize(18)
      .fillColor("#ffffff")
      .text("Reporte de checklists", left, 18, { width: 360 });

    doc.font("Helvetica")
      .fontSize(8.5)
      .fillColor("#cbd5e1")
      .text(
        `Rango: ${fmtYMDToDMY(data.filtros.desde)} a ${fmtYMDToDMY(data.filtros.hasta)}`,
        left,
        42,
        { width: 360 }
      );

    doc.font("Helvetica-Bold")
      .fontSize(9)
      .fillColor("#ffffff")
      .text("Checklist Estaciones", right - 250, 21, {
        width: 250,
        align: "right"
      });

    doc.font("Helvetica")
      .fontSize(7.8)
      .fillColor("#cbd5e1")
      .text(`Generado: ${new Date().toLocaleString("es-MX")}`, right - 250, 42, {
        width: 250,
        align: "right"
      });

    doc.y = 84;
  }

  function newPage() {
    doc.addPage();
    pageHeader();
  }

  function ensure(h = 40) {
    if (doc.y + h > bottom) newPage();
  }

  function section(title) {
    ensure(36);

    doc.moveDown(0.4);

    doc.font("Helvetica-Bold")
      .fontSize(12.5)
      .fillColor("#0f172a")
      .text(title, left, doc.y, { width });

    doc.moveTo(left, doc.y + 4)
      .lineTo(right, doc.y + 4)
      .strokeColor("#cbd5e1")
      .lineWidth(0.8)
      .stroke();

    doc.y += 14;
  }

  function textHeight(text, w, size = 7.5, bold = false) {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size);
    return doc.heightOfString(clean(text), { width: w - 8 }) + 10;
  }

  function cell(text, x, y, w, h, options = {}) {
    const {
      fill = "#ffffff",
      stroke = "#e2e8f0",
      color = "#0f172a",
      bold = false,
      size = 7.5,
      align = "left"
    } = options;

    doc.rect(x, y, w, h).fillAndStroke(fill, stroke);

    doc.font(bold ? "Helvetica-Bold" : "Helvetica")
      .fontSize(size)
      .fillColor(color)
      .text(clean(text), x + 4, y + 5, {
        width: w - 8,
        height: h - 9,
        align,
        ellipsis: true
      });
  }

  function drawTable(headers, rows, colWidths, options = {}) {
    const headerH = options.headerH || 22;
    const minRowH = options.minRowH || 24;
    const maxRowH = options.maxRowH || 80;
    const fontSize = options.fontSize || 7.2;
    const aligns = options.aligns || [];

    function drawHeader() {
      ensure(headerH + minRowH);

      let x = left;
      const y = doc.y;

      for (let i = 0; i < headers.length; i++) {
        cell(headers[i], x, y, colWidths[i], headerH, {
          fill: "#0f172a",
          stroke: "#0f172a",
          color: "#ffffff",
          bold: true,
          size: 7.3,
          align: aligns[i] || "center"
        });

        x += colWidths[i];
      }

      doc.y = y + headerH;
    }

    drawHeader();

    if (!rows.length) {
      cell("Sin registros", left, doc.y, width, minRowH, {
        fill: "#ffffff",
        color: "#64748b",
        size: 7.5
      });

      doc.y += minRowH;
      return;
    }

    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];

      let rowH = minRowH;

      for (let c = 0; c < row.length; c++) {
        rowH = Math.max(rowH, textHeight(row[c], colWidths[c], fontSize, c === 0));
      }

      rowH = Math.min(rowH, maxRowH);

      if (doc.y + rowH > bottom) {
        newPage();
        drawHeader();
      }

      let x = left;
      const y = doc.y;
      const fill = r % 2 === 0 ? "#ffffff" : "#f8fafc";

      for (let c = 0; c < row.length; c++) {
        cell(row[c], x, y, colWidths[c], rowH, {
          fill,
          size: fontSize,
          align: aligns[c] || "left",
          bold: c === 0
        });

        x += colWidths[c];
      }

      doc.y = y + rowH;
    }
  }

  pageHeader();

  const r = data.resumenGeneral || {};
  const pendientesLiberados = Array.isArray(data.pendientesLiberados)
    ? data.pendientesLiberados
    : [];

  section("Resumen general");

  drawTable(
    [
      "Checklists",
      "Estaciones",
      "Respuestas",
      "Cumple",
      "No cumple",
      "Liberados",
      "Promedio",
      "Fotos"
    ],
    [[
      r.totalChecklists || 0,
      r.totalEstaciones || 0,
      r.totalRespuestas || 0,
      r.totalCumple || 0,
      r.totalNoCumple || 0,
      r.totalPendientesLiberados || pendientesLiberados.length || 0,
      `${Math.round(r.promedioGeneral || 0)}%`,
      r.totalFotos || 0
    ]],
    [85, 85, 95, 80, 85, 80, 90, width - 600],
    {
      minRowH: 28,
      maxRowH: 28,
      fontSize: 8,
      aligns: ["center", "center", "center", "center", "center", "center", "center", "center"]
    }
  );

  section("Resumen por estación");

  drawTable(
    ["Estación", "Checks", "Cumple", "No cumple", "Promedio", "Obs.", "Fotos"],
    (data.resumenPorEstacion || []).map((row) => [
      row.estacion,
      row.totalChecklists,
      row.totalCumple,
      row.totalNoCumple,
      `${Math.round(row.promedio || 0)}%`,
      row.totalObservaciones,
      row.totalFotos
    ]),
    [260, 70, 80, 90, 85, 70, width - 655],
    {
      minRowH: 25,
      maxRowH: 38,
      fontSize: 7.4,
      aligns: ["left", "center", "center", "center", "center", "center", "center"]
    }
  );

  section("Detalle de NO CUMPLE");

  if (!data.detalleNoCumple || !data.detalleNoCumple.length) {
    drawTable(
      ["Resultado"],
      [["No se detectaron puntos en NO CUMPLE en el rango seleccionado."]],
      [width],
      {
        minRowH: 32,
        maxRowH: 40,
        fontSize: 8
      }
    );
  } else {
    drawTable(
      ["Fecha / Estación", "Colaborador", "Checklist", "Punto NO CUMPLE", "Observación"],
      data.detalleNoCumple.map((f) => {
        const tieneFoto = Number(f.total_fotos || 0) > 0;
        const obs = cleanText(f.observacion_item || f.observacion_general || "Sin observación");
        const evidencia = tieneFoto ? " | Evidencia: Sí" : "";

        return [
          `${fmtYMDToDMY(f.fecha)} · ${f.estacion}`,
          f.colaborador,
          f.checklist || "-",
          `${f.categoria || "-"} · ${f.item || "-"}`,
          `${obs}${evidencia}`
        ];
      }),
      [120, 105, 130, 190, width - 545],
      {
        minRowH: 34,
        maxRowH: 88,
        fontSize: 6.9,
        aligns: ["left", "left", "left", "left", "left"]
      }
    );
  }

  section("Pendientes liberados");

  if (!pendientesLiberados.length) {
    drawTable(
      ["Resultado"],
      [["No se liberaron pendientes en el rango seleccionado."]],
      [width],
      {
        minRowH: 32,
        maxRowH: 40,
        fontSize: 8
      }
    );
  } else {
    drawTable(
      [
        "Fecha liberado",
        "Estación",
        "Checklist",
        "Pendiente liberado",
        "Liberado por",
        "Observación"
      ],
      pendientesLiberados.map((p) => [
        fmtDateTimeMX(p.fecha_liberado),
        p.estacion || "-",
        p.checklist || "-",
        `${p.categoria || "-"} · ${p.pendiente || "-"}`,
        p.liberado_por || "-",
        p.observacion || "-"
      ]),
      [92, 105, 120, 205, 90, width - 612],
      {
        minRowH: 34,
        maxRowH: 88,
        fontSize: 6.8,
        aligns: ["left", "left", "left", "left", "left", "left"]
      }
    );
  }

  section("Observaciones");

  if (!data.observaciones || !data.observaciones.length) {
    drawTable(
      ["Resultado"],
      [["No hay observaciones registradas en el rango seleccionado."]],
      [width],
      {
        minRowH: 32,
        maxRowH: 40,
        fontSize: 8
      }
    );
  } else {
    drawTable(
      ["Fecha / Estación", "Tipo / Colaborador", "Detalle", "Observación"],
      data.observaciones.map((obs) => [
        `${fmtYMDToDMY(obs.fecha)} · ${obs.estacion}`,
        `${obs.tipo} · ${obs.colaborador || "-"}`,
        `${obs.categoria || "-"}${obs.item ? ` · ${obs.item}` : ""}`,
        obs.observacion
      ]),
      [130, 170, 180, width - 480],
      {
        minRowH: 34,
        maxRowH: 88,
        fontSize: 6.9,
        aligns: ["left", "left", "left", "left"]
      }
    );
  }

  const range = doc.bufferedPageRange();

  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);

    doc.rect(0, doc.page.height - 34, doc.page.width, 34).fill("#f8fafc");

    doc.font("Helvetica")
      .fontSize(7)
      .fillColor("#64748b")
      .text(`Página ${i + 1} de ${range.count}`, left, doc.page.height - 23, {
        width,
        align: "center"
      });

    doc.font("Helvetica")
      .fontSize(7)
      .fillColor("#94a3b8")
      .text("Reporte generado automáticamente por Checklist Estaciones", left, doc.page.height - 23, {
        width,
        align: "left"
      });
  }

  return sendPdf(doc);
}

function buildEmailHtml(data, message) {
  const r = data.resumenGeneral;

  const estacionesRows = data.resumenPorEstacion.map((row) => `
    <tr>
      <td style="padding:8px;border:1px solid #e2e8f0"><b>${escapeHtml(row.estacion)}</b></td>
      <td style="padding:8px;border:1px solid #e2e8f0;text-align:center">${row.totalChecklists}</td>
      <td style="padding:8px;border:1px solid #e2e8f0;text-align:center">${row.totalCumple}</td>
      <td style="padding:8px;border:1px solid #e2e8f0;text-align:center">${row.totalNoCumple}</td>
      <td style="padding:8px;border:1px solid #e2e8f0;text-align:center">${Math.round(row.promedio || 0)}%</td>
    </tr>`).join("");

  const fallasHtml = data.detalleNoCumple.length
    ? data.detalleNoCumple.slice(0, 40).map((f) => `
      <li style="margin-bottom:8px">
        <b>${escapeHtml(fmtYMDToDMY(f.fecha))} · ${escapeHtml(f.estacion)}:</b>
        ${escapeHtml(f.categoria)} · ${escapeHtml(f.item)}<br>
        <span style="color:#64748b">Obs: ${escapeHtml(f.observacion_item || f.observacion_general || "Sin observación")}</span>
      </li>`).join("")
    : `<li style="color:#166534;font-weight:bold">No se detectaron fallas.</li>`;

  return `
    <div style="font-family:Arial,sans-serif;line-height:1.45;color:#0f172a">
      <h2 style="margin-bottom:4px">Reporte de checklists</h2>
      <div style="font-size:13px;color:#475569">
        Rango: ${escapeHtml(fmtYMDToDMY(data.filtros.desde))} a ${escapeHtml(fmtYMDToDMY(data.filtros.hasta))}
      </div>
      ${message ? `<p style="white-space:pre-wrap">${escapeHtml(message)}</p>` : ""}
      <p>
        <b>Checklists:</b> ${r.totalChecklists}<br>
        <b>Respuestas:</b> ${r.totalRespuestas}<br>
        <b>Cumple:</b> ${r.totalCumple}<br>
        <b>No cumple:</b> ${r.totalNoCumple}<br>
        <b>Promedio:</b> ${Math.round(r.promedioGeneral || 0)}%
      </p>
      <h3>Resumen por estación</h3>
      <table style="width:100%;border-collapse:collapse;font-size:13px">
        <thead>
          <tr>
            <th style="padding:8px;border:1px solid #cbd5e1;background:#eff6ff;text-align:left">Estación</th>
            <th style="padding:8px;border:1px solid #cbd5e1;background:#eff6ff">Checklists</th>
            <th style="padding:8px;border:1px solid #cbd5e1;background:#eff6ff">Cumple</th>
            <th style="padding:8px;border:1px solid #cbd5e1;background:#eff6ff">No cumple</th>
            <th style="padding:8px;border:1px solid #cbd5e1;background:#eff6ff">Promedio</th>
          </tr>
        </thead>
        <tbody>${estacionesRows || `<tr><td colspan="5" style="padding:8px;border:1px solid #e2e8f0">Sin registros</td></tr>`}</tbody>
      </table>
      <h3>Detalle de no cumple</h3>
      <ul>${fallasHtml}</ul>
      <p style="font-size:12px;color:#64748b">Se adjunta el reporte en PDF.</p>
    </div>`;
}

app.get("/api/reportes/catalogos", async (req, res) => {
  try {
    const pool = await getPool();
    const [stations, employees, checklists] = await Promise.all([
      pool.request().query("SELECT id, name FROM dbo.stations ORDER BY name"),
      pool.request().query("SELECT id, full_name FROM dbo.employees ORDER BY full_name"),
      pool.request().query("SELECT id, code, name FROM dbo.checklists WHERE ISNULL(is_active, 1) = 1 ORDER BY name"),
    ]);

    res.json({
      stations: stations.recordset || [],
      employees: employees.recordset || [],
      checklists: checklists.recordset || [],
    });
  } catch (e) {
    console.error("GET /api/reportes/catalogos ERROR:", e);
    res.status(500).json({ error: String(e.message || e) });
  }
});

app.get("/api/reportes/por-fecha", async (req, res) => {
  try {
    const data = await getReportePorFechaData(req);
    res.json(data);
  } catch (e) {
    console.error("GET /api/reportes/por-fecha ERROR:", e);
    res.status(e.statusCode || 500).json({ error: String(e.message || e) });
  }
});

app.get("/api/reportes/por-fecha/pdf", async (req, res) => {
  try {
    const data = await getReportePorFechaData(req);
    const pdf = await crearPdfReporte(req, data);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="reporte_checklists_${data.filtros.desde}_a_${data.filtros.hasta}.pdf"`);
    res.send(pdf);
  } catch (e) {
    console.error("GET /api/reportes/por-fecha/pdf ERROR:", e);
    res.status(e.statusCode || 500).json({ error: String(e.message || e) });
  }
});

app.get("/api/reportes/por-fecha/excel", async (req, res) => {
  try {
    const data = await getReportePorFechaData(req);
    const wb = new ExcelJS.Workbook();
    wb.creator = "Checklist";
    wb.created = new Date();

    const resumen = wb.addWorksheet("Resumen");
    resumen.columns = [
      { header: "Concepto", key: "concepto", width: 28 },
      { header: "Valor", key: "valor", width: 20 },
    ];
    const r = data.resumenGeneral;
    resumen.addRows([
      { concepto: "Desde", valor: data.filtros.desde },
      { concepto: "Hasta", valor: data.filtros.hasta },
      { concepto: "Checklists", valor: r.totalChecklists },
      { concepto: "Estaciones", valor: r.totalEstaciones },
      { concepto: "Respuestas", valor: r.totalRespuestas },
      { concepto: "Cumple", valor: r.totalCumple },
      { concepto: "No cumple", valor: r.totalNoCumple },
      { concepto: "Promedio", valor: Math.round(r.promedioGeneral || 0) + "%" },
      { concepto: "Observaciones", valor: r.totalObservaciones },
      { concepto: "Fotos", valor: r.totalFotos },
    ]);

    const porEstacion = wb.addWorksheet("Por estación");
    porEstacion.columns = [
      { header: "Estación", key: "estacion", width: 30 },
      { header: "Checklists", key: "totalChecklists", width: 14 },
      { header: "Cumple", key: "totalCumple", width: 12 },
      { header: "No cumple", key: "totalNoCumple", width: 14 },
      { header: "Promedio", key: "promedio", width: 14 },
      { header: "Observaciones", key: "totalObservaciones", width: 16 },
      { header: "Fotos", key: "totalFotos", width: 12 },
    ];
    porEstacion.addRows(data.resumenPorEstacion.map((x) => ({ ...x, promedio: Math.round(x.promedio || 0) + "%" })));

    const detalle = wb.addWorksheet("Detalle");
    detalle.columns = [
      { header: "Fecha", key: "fecha", width: 13 },
      { header: "Estación", key: "estacion", width: 26 },
      { header: "Colaborador", key: "colaborador", width: 28 },
      { header: "Turno", key: "turno", width: 14 },
      { header: "Checklist", key: "checklist", width: 32 },
      { header: "Categoría", key: "categoria", width: 32 },
      { header: "Ítem", key: "item", width: 45 },
      { header: "Resultado", key: "resultado", width: 14 },
      { header: "Observación ítem", key: "observacion_item", width: 55 },
      { header: "Observación general", key: "observacion_general", width: 55 },
      { header: "Fotos", key: "fotos", width: 60 },
    ];
    detalle.addRows(data.detalle);

    const obs = wb.addWorksheet("Observaciones");
    obs.columns = [
      { header: "Fecha", key: "fecha", width: 13 },
      { header: "Estación", key: "estacion", width: 26 },
      { header: "Colaborador", key: "colaborador", width: 28 },
      { header: "Checklist", key: "checklist", width: 32 },
      { header: "Tipo", key: "tipo", width: 22 },
      { header: "Categoría", key: "categoria", width: 32 },
      { header: "Ítem", key: "item", width: 45 },
      { header: "Observación", key: "observacion", width: 80 },
    ];
    obs.addRows(data.observaciones);

    for (const ws of wb.worksheets) {
      ws.getRow(1).font = { bold: true };
      ws.getRow(1).alignment = { vertical: "middle" };
      ws.views = [{ state: "frozen", ySplit: 1 }];
    }

    const buffer = await wb.xlsx.writeBuffer();
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="reporte_checklists_${data.filtros.desde}_a_${data.filtros.hasta}.xlsx"`);
    res.send(Buffer.from(buffer));
  } catch (e) {
    console.error("GET /api/reportes/por-fecha/excel ERROR:", e);
    res.status(e.statusCode || 500).json({ error: String(e.message || e) });
  }
});

app.post("/api/reportes/por-fecha/enviar-correo", async (req, res) => {
  try {
    const parsed = parseEmailList(req.body?.to || req.body?.emailTo || req.body?.correos || "");
    if (!parsed.valid.length) return res.status(400).json({ error: "Escribe al menos un correo válido." });
    if (parsed.invalid.length) return res.status(400).json({ error: `Correos inválidos: ${parsed.invalid.join(", ")}` });

    if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
      return res.status(400).json({ error: "SMTP no configurado en .env" });
    }

    const data = await getReportePorFechaData(req);
    const pdf = await crearPdfReporte(req, data);
    const subject = cleanText(req.body?.subject || `Reporte de checklists ${data.filtros.desde} a ${data.filtros.hasta}`);
    const message = String(req.body?.message || "Adjunto reporte del rango seleccionado.").trim();

    await getMailer().sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to: parsed.valid.join(","),
      subject,
      html: buildEmailHtml(data, message),
      text: `Reporte de checklists ${data.filtros.desde} a ${data.filtros.hasta}\nSe adjunta PDF.`,
      attachments: [{
        filename: `reporte_checklists_${data.filtros.desde}_a_${data.filtros.hasta}.pdf`,
        content: pdf,
        contentType: "application/pdf",
      }],
    });

    res.json({ ok: true, message: "Correo enviado correctamente.", sentTo: parsed.valid });
  } catch (e) {
    console.error("POST /api/reportes/por-fecha/enviar-correo ERROR:", e);
    res.status(e.statusCode || 500).json({ error: String(e.message || e) });
  }
});

/* ===== FIN REPORTES POR FECHA ===== */

app.get('/debug/db', async (req, res) => {
  try {
    const p = await getPool();

    const who = await p.request().query(`SELECT DB_NAME() AS dbname, @@SERVERNAME AS servername`);
    const counts = await p.request().query(`
      SELECT
        (SELECT COUNT(*) FROM dbo.checklists) AS checklists,
        (SELECT COUNT(*) FROM dbo.categories) AS categories,
        (SELECT COUNT(*) FROM dbo.items) AS items,
        (SELECT COUNT(*) FROM dbo.stations) AS stations,
        (SELECT COUNT(*) FROM dbo.employees) AS employees,
        (SELECT COUNT(*) FROM dbo.checks) AS checks,
        (SELECT COUNT(*) FROM dbo.answers) AS answers,
        (SELECT COUNT(*) FROM dbo.answer_photos) AS answer_photos,
        (SELECT COUNT(*) FROM dbo.pendientes) AS pendientes,
        (SELECT COUNT(*) FROM dbo.pendientes_open) AS pendientes_open
    `);

    res.type('html').send(`
      <pre>
WHOAMI:
  server: ${who.recordset[0].servername}
  database: ${who.recordset[0].dbname}

COUNTS:
${JSON.stringify(counts.recordset[0], null, 2)}
      </pre>
    `);
  } catch (err) {
    res.status(500).type('text').send('Error debug:\n' + err.stack);
  }
});

app.get('/seed/modern', async (req, res) => {
  try {
    const p = await getPool();

    await p.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.checklists WHERE code = N'ES_FUNC')
        INSERT dbo.checklists(code, name) VALUES (N'ES_FUNC', N'REVISION FUNCIONAMIENTO E.S.');
      IF NOT EXISTS (SELECT 1 FROM dbo.checklists WHERE code = N'JG_PUNTOS_REVISION')
        INSERT dbo.checklists(code, name) VALUES (N'JG_PUNTOS_REVISION', N'JG - PUNTOS DE REVISION');
    `);

    await p.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.stations)
      BEGIN
        INSERT dbo.stations(name) VALUES (N'Estación Centro'), (N'Estación Norte');
      END
    `);

    await p.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.employees)
      BEGIN
        INSERT dbo.employees(full_name) VALUES (N'Empleado Demo');
      END
    `);

    res.send(`Seed OK. Ve a <a href="/">/</a> o <a href="/debug/db">/debug/db</a>.`);
  } catch (err) {
    res.status(500).send('Error seed: ' + err.message);
  }
});

function getLocalNetworkUrls(protocol, port) {
  const nets = os.networkInterfaces();
  const urls = [];

  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      const family = typeof net.family === 'string' ? net.family : String(net.family);
      if (family === 'IPv4' && !net.internal) {
        urls.push(`${protocol}://${net.address}:${port}`);
      }
    }
  }

  return urls;
}

const PORT = Number(process.env.PORT || 3888);
const HOST = process.env.HOST || '127.0.0.1';
const SSL_ENABLED = String(process.env.SSL_ENABLED || '0') === '1';

function startHttp() {
  app.listen(PORT, HOST, () => {
    console.log(`✅ Backend listo: http://localhost:${PORT}`);

    const urls = getLocalNetworkUrls('http', PORT);
    for (const url of urls) {
      console.log(`🌐 Red local: ${url}`);
    }

    console.log(isMailConfigured() ? '📧 Notificaciones por correo activas' : '⚠️ Notificaciones por correo sin configurar');
  });
}

function startHttps() {
  const rawKeyPath = String(process.env.SSL_KEY_PATH || '').trim();
  const rawCertPath = String(process.env.SSL_CERT_PATH || '').trim();

  if (!rawKeyPath || !rawCertPath) {
    throw new Error('Faltan SSL_KEY_PATH y/o SSL_CERT_PATH en el .env');
  }

  const keyPath = path.resolve(rawKeyPath);
  const certPath = path.resolve(rawCertPath);

  if (!fs.existsSync(keyPath)) {
    throw new Error(`No existe SSL_KEY_PATH: ${keyPath}`);
  }

  if (!fs.existsSync(certPath)) {
    throw new Error(`No existe SSL_CERT_PATH: ${certPath}`);
  }

  const httpsOptions = {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath)
  };

  if (process.env.SSL_CA_PATH) {
    const caPath = path.resolve(process.env.SSL_CA_PATH);
    if (!fs.existsSync(caPath)) {
      throw new Error(`No existe SSL_CA_PATH: ${caPath}`);
    }
    httpsOptions.ca = fs.readFileSync(caPath);
  }

  https.createServer(httpsOptions, app).listen(PORT, HOST, () => {
    console.log(`✅ Backend listo: https://localhost:${PORT}`);

    const urls = getLocalNetworkUrls('https', PORT);
    for (const url of urls) {
      console.log(`🌐 Red local: ${url}`);
    }

    console.log(isMailConfigured() ? '📧 Notificaciones por correo activas' : '⚠️ Notificaciones por correo sin configurar');
  });
}

async function startApp() {
  try {
    console.log('🔌 Conectando e inicializando SQL...');
    await getPool();
    console.log('✅ SQL lista');

    if (SSL_ENABLED) {
      startHttps();
    } else {
      startHttp();
    }
  } catch (err) {
    console.error('❌ No se pudo iniciar el backend:', err);
    process.exitCode = 1;
  }
}

void startApp();
