import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sql from "mssql";
import { getPool } from "./db.js";
import nodemailer from "nodemailer";
import PDFDocument from "pdfkit";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ✅ Carga .env desde la raíz, un nivel arriba de /server
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const app = express();

/* =========================
   CONFIG
   ========================= */
const PORT = Number(process.env.PORT || 4086);
const DEV_PORT = Number(process.env.VITE_DEV_PORT || 5176);
const LAN_IP = process.env.LAN_IP || process.env.HOST || "10.20.20.154";

const extraCorsOrigins = String(process.env.CORS_ORIGINS || "")
  .split(/[;,\n ]+/)
  .map((x) => x.trim())
  .filter(Boolean);

const devOrigins = [
  `http://localhost:${DEV_PORT}`,
  `http://127.0.0.1:${DEV_PORT}`,
  `http://${LAN_IP}:${DEV_PORT}`,
  `https://${LAN_IP}:${DEV_PORT}`,
  `http://${LAN_IP}:3888`,
  `https://${LAN_IP}:3888`,
  `http://localhost:3888`,
  `https://localhost:3888`,
  `http://127.0.0.1:3888`,
  `https://127.0.0.1:3888`,
  process.env.PUBLIC_APP_URL,
  process.env.VITE_API_URL,
  ...extraCorsOrigins,
].filter(Boolean);

const uniqueDevOrigins = [...new Set(devOrigins.map((x) => String(x).replace(/\/+$/, "")))];

function isAllowedDevOrigin(origin) {
  if (!origin) return true;

  const cleanOrigin = String(origin).replace(/\/+$/, "");
  if (uniqueDevOrigins.includes(cleanOrigin)) return true;

  // ✅ Permite puertos locales/LAN en desarrollo para evitar "Failed to fetch" por CORS.
  // OJO: si abres el frontend en HTTPS y llamas al backend en HTTP, el navegador puede bloquear
  // por "mixed content" antes de llegar al backend. En ese caso abre el frontend en HTTP.
  if (process.env.NODE_ENV !== "production") {
    return /^https?:\/\/(localhost|127\.0\.0\.1|10\.20\.20\.154)(:\d+)?$/i.test(cleanOrigin);
  }

  return false;
}

/* =========================
   CORS
   ========================= */
app.use(
  cors({
    origin(origin, callback) {
      if (isAllowedDevOrigin(origin)) {
        return callback(null, true);
      }

      console.log("CORS bloqueado:", origin);
      return callback(new Error(`CORS bloqueado: ${origin}`));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-admin-pin"],
  })
);

app.use(express.json({ limit: "15mb" }));

/* =========================
   RUTA RAÍZ
   ========================= */
app.get("/", (req, res) => {
  if (process.env.NODE_ENV !== "production") {
    return res.redirect(`http://${LAN_IP}:${DEV_PORT}`);
  }

  return res.send("API corriendo ✅");
});

/* =========================
   HELPERS GENERALES
   ========================= */
function parseDataUrl(dataUrl) {
  if (!dataUrl) return { buf: null, mime: null };

  const m = String(dataUrl).match(/^data:([^;]+);base64,(.+)$/);

  if (!m) {
    throw new Error("Firma inválida (dataURL)");
  }

  return {
    mime: m[1],
    buf: Buffer.from(m[2], "base64"),
  };
}

function isYMD(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(s || "").trim());
}

function asYMDOrNull(s) {
  if (!s) return null;

  const v = String(s).trim();

  return isYMD(v) ? v : null;
}


function parseEstacionIds(source = {}) {
  const raw =
    source.estacionIds ??
    source.stationIds ??
    source.estacionId ??
    source.stationId ??
    "";

  const values = (Array.isArray(raw) ? raw : [raw])
    .flatMap((value) => String(value ?? "").split(","))
    .map((value) => value.trim())
    .filter(Boolean);

  if (!values.length) {
    return { ok: true, ids: [], csv: null };
  }

  const ids = [];

  for (const value of values) {
    if (!/^\d+$/.test(value)) {
      return { ok: false, ids: [], csv: null };
    }

    const id = Number(value);

    if (!Number.isSafeInteger(id) || id <= 0) {
      return { ok: false, ids: [], csv: null };
    }

    ids.push(id);
  }

  const uniqueIds = [...new Set(ids)];

  return {
    ok: true,
    ids: uniqueIds,
    csv: uniqueIds.join(","),
  };
}

function filterRowsByEstacionIds(rows = [], ids = []) {
  const selected = new Set(
    (Array.isArray(ids) ? ids : [])
      .map((id) => Number(id))
      .filter((id) => Number.isSafeInteger(id) && id > 0)
  );

  if (!selected.size) {
    return Array.isArray(rows) ? rows : [];
  }

  return (Array.isArray(rows) ? rows : []).filter((row) => {
    const id = Number(
      row?.EstacionId ??
      row?.estacionId ??
      row?.estacion_id
    );

    return Number.isSafeInteger(id) && selected.has(id);
  });
}

/* =========================
   AJUSTES .ENV
   ========================= */
const ENV_PATH = path.resolve(__dirname, "../.env");

const SETTINGS_KEYS = [
  "SQL_USER",
  "SQL_PASSWORD",
  "SQL_ENCRYPT",
  "SQL_TRUST_CERT",

  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_PASS",
  "MAIL_FROM",
  "PUBLIC_APP_URL",
  "DEFAULT_NOTIFY_EMAILS",
];

function maskSecret(key, value) {
  if (!value) return "";

  if (
    key.includes("PASSWORD") ||
    key.includes("PASS") ||
    key.includes("SECRET") ||
    key.includes("TOKEN")
  ) {
    return "********";
  }

  return value;
}

function assertSettingsPin(req) {
  const pin = String(req.headers["x-admin-pin"] || "").trim();
  const expected = String(process.env.ADMIN_SETTINGS_PIN || "").trim();

  if (!expected) {
    const err = new Error("ADMIN_SETTINGS_PIN no está configurado en .env");
    err.statusCode = 500;
    throw err;
  }

  if (!pin || pin !== expected) {
    const err = new Error("PIN de administrador inválido");
    err.statusCode = 401;
    throw err;
  }
}

async function readEnvFile() {
  try {
    return await fs.readFile(ENV_PATH, "utf8");
  } catch {
    return "";
  }
}

function parseEnvText(text) {
  const obj = {};

  for (const line of String(text || "").split(/\r?\n/)) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) continue;

    const eq = line.indexOf("=");

    if (eq === -1) continue;

    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1);

    obj[key] = value;
  }

  return obj;
}

function setEnvValueInText(text, key, value) {
  const lines = String(text || "").split(/\r?\n/);
  const re = new RegExp(`^\\s*${key}\\s*=`);
  let found = false;

  const nextLines = lines.map((line) => {
    if (re.test(line)) {
      found = true;
      return `${key}=${value ?? ""}`;
    }

    return line;
  });

  if (!found) {
    nextLines.push(`${key}=${value ?? ""}`);
  }

  return nextLines.join("\n");
}

/* =========================
   EMAIL NOTIFICACIONES
   ========================= */
function escapeHtml(v) {
  return String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function parseEmailList(value) {
  const arr = String(value || "")
    .split(/[,\n; ]+/)
    .map((x) => x.trim())
    .filter(Boolean);

  const unique = [...new Set(arr)];

  const valid = [];
  const invalid = [];

  for (const email of unique) {
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      valid.push(email);
    } else {
      invalid.push(email);
    }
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

function getAppUrl(req) {
  const base =
    process.env.PUBLIC_APP_URL ||
    `${req.protocol}://${req.get("host")}`;

  return String(base).replace(/\/+$/, "");
}

async function enviarCorreoEvaluacionPromotores({
  req,
  correos,
  checklistId,
  colaboradorNombre,
  fecha,
  estacionNombre,
  turno,
  calificacion,
}) {
  if (!correos?.length) return { skipped: true };

  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    throw new Error("SMTP no configurado en .env");
  }

  const colaborador = colaboradorNombre || "Un colaborador";
  const url = `${getAppUrl(req)}/?bitacora=${encodeURIComponent(checklistId)}`;

  const subject = `Evaluación Promotores - encuesta realizada por ${colaborador}`;

  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.5;color:#0f172a">
      <h2 style="margin-bottom:8px">Evaluación Promotores</h2>

      <p>
        <b>${escapeHtml(colaborador)}</b> realizó una bitácora/checklist.
      </p>

      <table style="border-collapse:collapse;margin-top:12px">
        <tr>
          <td style="padding:4px 12px 4px 0"><b>Fecha:</b></td>
          <td>${escapeHtml(fecha)}</td>
        </tr>

        <tr>
          <td style="padding:4px 12px 4px 0"><b>Estación:</b></td>
          <td>${escapeHtml(estacionNombre || "Sin estación")}</td>
        </tr>

        <tr>
          <td style="padding:4px 12px 4px 0"><b>Turno:</b></td>
          <td>${escapeHtml(turno || "")}</td>
        </tr>

        <tr>
          <td style="padding:4px 12px 4px 0"><b>Calificación:</b></td>
          <td>${escapeHtml(calificacion)}%</td>
        </tr>
      </table>

      <p style="margin-top:22px">
        <a href="${escapeHtml(url)}"
           style="display:inline-block;background:#2563eb;color:white;
                  padding:12px 18px;border-radius:10px;text-decoration:none;
                  font-weight:bold">
          Ver más
        </a>
      </p>

      <p style="font-size:12px;color:#64748b;margin-top:20px">
        Si el botón no abre, copia esta liga:<br>
        ${escapeHtml(url)}
      </p>
    </div>
  `;

  const text = `
Evaluación Promotores

${colaborador} realizó una bitácora/checklist.

Fecha: ${fecha}
Estación: ${estacionNombre || "Sin estación"}
Turno: ${turno || ""}
Calificación: ${calificacion}%

Ver más:
${url}
  `.trim();

  await getMailer().sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: correos.join(","),
    subject,
    html,
    text,
  });

  return { sent: true };
}

/* =========================
   HEALTH
   ========================= */
app.get("/api/health", async (req, res) => {
  try {
    const pool = await getPool();

    const r = await pool.request().query("SELECT DB_NAME() AS db");

    res.json({
      ok: true,
      port: PORT,
      db: r.recordset?.[0]?.db,
      time: new Date().toISOString(),
    });
  } catch (e) {
    console.error("HEALTH ERROR:", e);

    res.status(500).json({
      ok: false,
      error: String(e.message || e),
    });
  }
});

/* =========================
   ESTACIONES
   ========================= */
app.get("/api/estaciones", async (req, res) => {
  try {
    const pool = await getPool();

    const r = await pool.request().query(`
      SELECT EstacionId, Nombre
      FROM dbo.Estaciones
      WHERE Activa = 1
      ORDER BY Nombre
    `);

    res.json(r.recordset);
  } catch (e) {
    console.error("ESTACIONES ERROR:", e);

    res.status(500).json({
      ok: false,
      error: String(e.message || e),
    });
  }
});

/* =========================
   DEFINICIONES CHECKLIST
   ========================= */
app.get("/api/checklist-definiciones", async (req, res) => {
  try {
    const pool = await getPool();

    const r = await pool.request().query(`
      SELECT DefinicionId, Categoria, OrdenCategoria, OrdenItem, ItemNombre
      FROM dbo.ChecklistDefiniciones
      WHERE Activo = 1
      ORDER BY OrdenCategoria, OrdenItem
    `);

    res.json(r.recordset);
  } catch (e) {
    console.error("DEFINICIONES ERROR:", e);

    res.status(500).json({
      ok: false,
      error: String(e.message || e),
    });
  }
});

/* =========================
   BITÁCORA LISTA
   ========================= */
app.get("/api/checklists", async (req, res) => {
  try {
    const estacionId = req.query.estacionId ? Number(req.query.estacionId) : null;
    const turno = (req.query.turno || "").toString().trim().toUpperCase();
    const colaborador = (req.query.colaborador || "").toString().trim();

    const fromStr = asYMDOrNull(req.query.from);
    const toStr = asYMDOrNull(req.query.to);

    if (req.query.estacionId && !Number.isFinite(estacionId)) {
      return res.status(400).json({ error: "estacionId inválido" });
    }

    if (req.query.from && !fromStr) {
      return res.status(400).json({ error: "from inválido (usa YYYY-MM-DD)" });
    }

    if (req.query.to && !toStr) {
      return res.status(400).json({ error: "to inválido (usa YYYY-MM-DD)" });
    }

    const top = 200;

    const pool = await getPool();

    const r = await pool
      .request()
      .input("Top", sql.Int, top)
      .input("EstacionId", sql.Int, Number.isFinite(estacionId) ? estacionId : null)
      .input("Turno", sql.VarChar(3), turno ? turno.slice(0, 3) : null)
      .input("FromDate", sql.VarChar(10), fromStr)
      .input("ToDate", sql.VarChar(10), toStr)
      .input("Colaborador", sql.NVarChar(240), colaborador ? colaborador : null)
      .query(`
        SELECT TOP (@Top)
          c.ChecklistId,
          c.EstacionId,
          e.Nombre AS EstacionNombre,
          CONVERT(varchar(10), c.Fecha, 23) AS Fecha,
          c.Turno,
          c.ColaboradorNombre,
          c.SupervisorNombre,
          c.EncargadoNombre,
          c.ObservacionesGenerales,
          c.Calificacion,
          COALESCE(f.FailItems, 0) AS FailItems,
          COALESCE(f.TotalItems, 0) AS TotalItems,
          CAST(CASE WHEN COALESCE(f.FailItems, 0) > 0 THEN 1 ELSE 0 END AS bit) AS HasFail
        FROM dbo.Checklists c
        LEFT JOIN dbo.Estaciones e
          ON e.EstacionId = c.EstacionId
        LEFT JOIN (
          SELECT
            ChecklistId,
            SUM(CASE WHEN Cumple = 0 THEN 1 ELSE 0 END) AS FailItems,
            COUNT(*) AS TotalItems
          FROM dbo.ChecklistItems
          GROUP BY ChecklistId
        ) f
          ON f.ChecklistId = c.ChecklistId
        WHERE 1=1
          AND (@EstacionId IS NULL OR c.EstacionId = @EstacionId)
          AND (@Turno IS NULL OR c.Turno = @Turno)
          AND (@FromDate IS NULL OR c.Fecha >= CONVERT(date, @FromDate, 23))
          AND (@ToDate IS NULL OR c.Fecha <= CONVERT(date, @ToDate, 23))
          AND (@Colaborador IS NULL OR c.ColaboradorNombre LIKE '%' + @Colaborador + '%')
        ORDER BY c.Fecha DESC, c.ChecklistId DESC;
      `);

    return res.json(r.recordset);
  } catch (e) {
    console.error("GET /api/checklists ERROR:", e);

    return res.status(500).json({
      error: String(e.message || e),
    });
  }
});



/* =========================
   REPORTES: RESUMEN POR FECHAS
   ========================= */
app.get("/api/reportes/resumen", async (req, res) => {
  try {
    const stationFilter = parseEstacionIds(req.query);

    if (!stationFilter.ok) {
      return res.status(400).json({ error: "estacionIds inválido" });
    }

    const turno = (req.query.turno || "").toString().trim().toUpperCase();

    const fromStr = asYMDOrNull(req.query.from);
    const toStr = asYMDOrNull(req.query.to);

    if (req.query.from && !fromStr) {
      return res.status(400).json({ error: "from inválido (usa YYYY-MM-DD)" });
    }

    if (req.query.to && !toStr) {
      return res.status(400).json({ error: "to inválido (usa YYYY-MM-DD)" });
    }

    const pool = await getPool();

    const r = await pool
      .request()
      .input("EstacionIds", sql.NVarChar(sql.MAX), stationFilter.csv)
      .input("Turno", sql.VarChar(3), turno ? turno.slice(0, 3) : null)
      .input("FromDate", sql.VarChar(10), fromStr)
      .input("ToDate", sql.VarChar(10), toStr)
      .query(`
        WITH ItemsResumen AS (
          SELECT
            ChecklistId,
            SUM(CASE WHEN Cumple = 0 THEN 1 ELSE 0 END) AS TotalFallas,
            COUNT(*) AS TotalItems
          FROM dbo.ChecklistItems
          GROUP BY ChecklistId
        )
        SELECT
          c.EstacionId,
          COALESCE(e.Nombre, 'Sin estación') AS EstacionNombre,
          COUNT(*) AS TotalChecklists,
          SUM(CASE WHEN COALESCE(i.TotalFallas, 0) = 0 THEN 1 ELSE 0 END) AS TotalCumple,
          SUM(CASE WHEN COALESCE(i.TotalFallas, 0) > 0 THEN 1 ELSE 0 END) AS TotalNoCumple,
          SUM(COALESCE(i.TotalFallas, 0)) AS TotalFallas,
          AVG(CAST(c.Calificacion AS decimal(10,2))) AS PromedioCalificacion
        FROM dbo.Checklists c
        LEFT JOIN dbo.Estaciones e
          ON e.EstacionId = c.EstacionId
        LEFT JOIN ItemsResumen i
          ON i.ChecklistId = c.ChecklistId
        WHERE 1=1
          AND (
            @EstacionIds IS NULL
            OR c.EstacionId IN (
              SELECT TRY_CONVERT(int, LTRIM(RTRIM(value)))
              FROM STRING_SPLIT(@EstacionIds, ',')
            )
          )
          AND (@Turno IS NULL OR c.Turno = @Turno)
          AND (@FromDate IS NULL OR c.Fecha >= CONVERT(date, @FromDate, 23))
          AND (@ToDate IS NULL OR c.Fecha <= CONVERT(date, @ToDate, 23))
        GROUP BY
          c.EstacionId,
          e.Nombre
        ORDER BY
          e.Nombre;
      `);

    const rows = filterRowsByEstacionIds(
      r.recordset || [],
      stationFilter.ids
    );

    return res.json(rows);
  } catch (e) {
    console.error("GET /api/reportes/resumen ERROR:", e);
    return res.status(500).json({ error: String(e.message || e) });
  }
});

/* =========================
   REPORTES: DETALLE DE FALLAS
   ========================= */
app.get("/api/reportes/fallas", async (req, res) => {
  try {
    const stationFilter = parseEstacionIds(req.query);

    if (!stationFilter.ok) {
      return res.status(400).json({ error: "estacionIds inválido" });
    }

    const turno = (req.query.turno || "").toString().trim().toUpperCase();

    const fromStr = asYMDOrNull(req.query.from);
    const toStr = asYMDOrNull(req.query.to);

    if (req.query.from && !fromStr) {
      return res.status(400).json({ error: "from inválido (usa YYYY-MM-DD)" });
    }

    if (req.query.to && !toStr) {
      return res.status(400).json({ error: "to inválido (usa YYYY-MM-DD)" });
    }

    const pool = await getPool();

    const r = await pool
      .request()
      .input("EstacionIds", sql.NVarChar(sql.MAX), stationFilter.csv)
      .input("Turno", sql.VarChar(3), turno ? turno.slice(0, 3) : null)
      .input("FromDate", sql.VarChar(10), fromStr)
      .input("ToDate", sql.VarChar(10), toStr)
      .query(`
        SELECT
          c.ChecklistId,
          c.EstacionId,
          COALESCE(e.Nombre, 'Sin estación') AS EstacionNombre,
          CONVERT(varchar(10), c.Fecha, 23) AS Fecha,
          c.Turno,
          c.ColaboradorNombre,
          c.Calificacion,
          i.Categoria,
          i.OrdenCategoria,
          i.OrdenItem,
          i.ItemNombre,
          i.Observaciones
        FROM dbo.Checklists c
        INNER JOIN dbo.ChecklistItems i
          ON i.ChecklistId = c.ChecklistId
        LEFT JOIN dbo.Estaciones e
          ON e.EstacionId = c.EstacionId
        WHERE i.Cumple = 0
          AND (
            @EstacionIds IS NULL
            OR c.EstacionId IN (
              SELECT TRY_CONVERT(int, LTRIM(RTRIM(value)))
              FROM STRING_SPLIT(@EstacionIds, ',')
            )
          )
          AND (@Turno IS NULL OR c.Turno = @Turno)
          AND (@FromDate IS NULL OR c.Fecha >= CONVERT(date, @FromDate, 23))
          AND (@ToDate IS NULL OR c.Fecha <= CONVERT(date, @ToDate, 23))
        ORDER BY
          e.Nombre,
          c.Fecha DESC,
          c.ChecklistId DESC,
          i.OrdenCategoria,
          i.OrdenItem;
      `);

    const rows = filterRowsByEstacionIds(
      r.recordset || [],
      stationFilter.ids
    );

    return res.json(rows);
  } catch (e) {
    console.error("GET /api/reportes/fallas ERROR:", e);
    return res.status(500).json({ error: String(e.message || e) });
  }
});



/* =========================
   REPORTES: ENVIAR POR CORREO CON PDF
   ========================= */
function fmtYMDToDMY(v) {
  const s = String(v || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-");
    return `${d}/${m}/${y}`;
  }
  return s || "-";
}

function moneySafeText(v) {
  return String(v ?? "").replace(/[\r\n]+/g, " ").trim();
}

function groupFallasByChecklist(fallas = []) {
  const map = new Map();

  for (const f of fallas) {
    const key = String(f.ChecklistId || "sin-id");

    if (!map.has(key)) {
      map.set(key, {
        ChecklistId: f.ChecklistId,
        EstacionNombre: f.EstacionNombre || "Sin estación",
        Fecha: f.Fecha,
        Turno: f.Turno,
        ColaboradorNombre: f.ColaboradorNombre || "Sin colaborador",
        Calificacion: f.Calificacion,
        fallas: [],
      });
    }

    map.get(key).fallas.push(f);
  }

  return [...map.values()].sort((a, b) => {
    const fa = String(a.Fecha || "");
    const fb = String(b.Fecha || "");
    if (fa !== fb) return fb.localeCompare(fa);
    return Number(b.ChecklistId || 0) - Number(a.ChecklistId || 0);
  });
}

function pdfBufferFromDoc(doc) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

async function crearPdfReporteChecklist({ req, resumen, fallas, fromStr, toStr, estacionLabel, turno }) {
  const doc = new PDFDocument({ size: "LETTER", margin: 36, bufferPages: true });
  const appUrl = getAppUrl(req);
  const pageWidth = doc.page.width;
  const usableWidth = pageWidth - doc.page.margins.left - doc.page.margins.right;

  const line = () => {
    doc.moveTo(36, doc.y).lineTo(pageWidth - 36, doc.y).strokeColor("#cbd5e1").stroke();
    doc.moveDown(0.7);
  };

  const ensureSpace = (height = 90) => {
    if (doc.y + height > doc.page.height - 44) doc.addPage();
  };

  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(18).text("Reporte de checklists", { align: "left" });
  doc.moveDown(0.3);
  doc.font("Helvetica").fontSize(9).fillColor("#475569")
    .text(`Rango: ${fmtYMDToDMY(fromStr)} a ${fmtYMDToDMY(toStr)} | Estación: ${estacionLabel || "Todas"} | Turno: ${turno || "Todos"}`);
  doc.text(`Generado: ${new Date().toLocaleString("es-MX")}`);
  doc.moveDown(0.7);
  line();

  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(12).text("Resumen por estación");
  doc.moveDown(0.4);

  const col = {
    estacion: 36,
    registros: 260,
    fallas: 372,
    promedio: 470,
  };

  doc.fontSize(8).font("Helvetica-Bold").fillColor("#0f172a");
  doc.text("Estación", col.estacion, doc.y, { width: 210 });
  doc.text("Registros realizados", col.registros, doc.y, { width: 90, align: "center" });
  doc.text("Total no cumple", col.fallas, doc.y, { width: 82, align: "center" });
  doc.text("Promedio estación", col.promedio, doc.y, { width: 90, align: "center" });
  doc.moveDown(0.5);
  line();

  if (!resumen.length) {
    doc.font("Helvetica").fontSize(10).fillColor("#64748b").text("No se encontraron registros para el rango seleccionado.");
  } else {
    for (const r of resumen) {
      ensureSpace(24);
      const y = doc.y;
      doc.font("Helvetica").fontSize(8.5).fillColor("#0f172a");
      doc.text(moneySafeText(r.EstacionNombre || "Sin estación"), col.estacion, y, { width: 210 });
      doc.text(String(r.TotalChecklists ?? 0), col.registros, y, { width: 90, align: "center" });
      doc.text(String(r.TotalFallas ?? 0), col.fallas, y, { width: 82, align: "center" });
      doc.text(`${Math.round(Number(r.PromedioCalificacion || 0))}%`, col.promedio, y, { width: 90, align: "center" });
      doc.y = y + 18;
    }
  }

  doc.moveDown(0.8);
  line();
  doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(12).text("Detalle de fallas encontradas");
  doc.moveDown(0.5);

  const grupos = groupFallasByChecklist(fallas);

  if (!grupos.length) {
    doc.font("Helvetica").fontSize(10).fillColor("#166534").text("No se detectaron fallas en el rango seleccionado.");
  }

  for (const g of grupos) {
    ensureSpace(95);
    const bitacoraUrl = `${appUrl}/?bitacora=${encodeURIComponent(g.ChecklistId)}`;

    doc.font("Helvetica-Bold").fontSize(10).fillColor("#0f172a")
      .text(`${g.EstacionNombre} | Bitácora #${g.ChecklistId}`);
    doc.font("Helvetica").fontSize(8.5).fillColor("#475569")
      .text(`${fmtYMDToDMY(g.Fecha)} | Turno ${g.Turno || "-"} | ${g.ColaboradorNombre} | Calificación ${g.Calificacion ?? 0}%`);
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#2563eb")
      .text("Ver bitácora", { link: bitacoraUrl, underline: true });
    doc.font("Helvetica").fontSize(7.5).fillColor("#64748b").text(bitacoraUrl);
    doc.moveDown(0.3);

    for (const f of g.fallas) {
      ensureSpace(44);
      doc.font("Helvetica-Bold").fontSize(8).fillColor("#c2410c").text(moneySafeText(f.Categoria || "Sin categoría"));
      doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#0f172a").text(moneySafeText(f.ItemNombre || "Sin ítem"));
      doc.font("Helvetica").fontSize(8).fillColor("#475569").text(`Obs: ${moneySafeText(f.Observaciones || "Sin observación")}`, { width: usableWidth });
      doc.moveDown(0.35);
    }

    doc.moveDown(0.5);
    line();
  }

  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(i);
    doc.font("Helvetica").fontSize(7).fillColor("#64748b")
      .text(`Página ${i + 1} de ${pages.count}`, 36, doc.page.height - 28, { align: "center" });
  }

  return pdfBufferFromDoc(doc);
}

function buildReporteEmailHtml({ req, resumen, fallas, fromStr, toStr, estacionLabel, turno, message }) {
  const appUrl = getAppUrl(req);
  const totalRegistros = resumen.reduce((acc, r) => acc + Number(r.TotalChecklists || 0), 0);
  const totalFallas = resumen.reduce((acc, r) => acc + Number(r.TotalFallas || 0), 0);
  const grupos = groupFallasByChecklist(fallas);

  const resumenRows = resumen.map((r) => `
    <tr>
      <td style="padding:8px;border:1px solid #e2e8f0"><b>${escapeHtml(r.EstacionNombre || "Sin estación")}</b></td>
      <td style="padding:8px;border:1px solid #e2e8f0;text-align:center">${Number(r.TotalChecklists || 0)}</td>
      <td style="padding:8px;border:1px solid #e2e8f0;text-align:center">${Number(r.TotalFallas || 0)}</td>
      <td style="padding:8px;border:1px solid #e2e8f0;text-align:center">${Math.round(Number(r.PromedioCalificacion || 0))}%</td>
    </tr>`).join("");

  const fallasHtml = grupos.length ? grupos.map((g) => {
    const url = `${appUrl}/?bitacora=${encodeURIComponent(g.ChecklistId)}`;
    const items = g.fallas.map((f) => `
      <li style="margin-bottom:8px">
        <b>${escapeHtml(f.Categoria || "Sin categoría")}:</b> ${escapeHtml(f.ItemNombre || "Sin ítem")}<br>
        <span style="color:#64748b">Obs: ${escapeHtml(f.Observaciones || "Sin observación")}</span>
      </li>`).join("");

    return `
      <div style="border:1px solid #e2e8f0;border-radius:12px;padding:12px;margin:12px 0;background:#ffffff">
        <div style="font-weight:bold;color:#0f172a">${escapeHtml(g.EstacionNombre)} | Bitácora #${escapeHtml(g.ChecklistId)}</div>
        <div style="font-size:12px;color:#64748b;margin-top:3px">${escapeHtml(fmtYMDToDMY(g.Fecha))} | Turno ${escapeHtml(g.Turno || "-")} | ${escapeHtml(g.ColaboradorNombre)} | Calificación ${escapeHtml(g.Calificacion ?? 0)}%</div>
        <p style="margin:10px 0">
          <a href="${escapeHtml(url)}" style="display:inline-block;background:#2563eb;color:white;padding:9px 12px;border-radius:9px;text-decoration:none;font-weight:bold">Ver bitácora</a>
        </p>
        <ul style="margin-top:8px">${items}</ul>
      </div>`;
  }).join("") : `<div style="padding:12px;border-radius:10px;background:#dcfce7;color:#166534;font-weight:bold">No se detectaron fallas en el rango seleccionado.</div>`;

  return `
    <div style="font-family:Arial,sans-serif;line-height:1.45;color:#0f172a">
      <h2 style="margin-bottom:4px">Reporte de checklists</h2>
      <div style="font-size:13px;color:#475569">
        Rango: ${escapeHtml(fmtYMDToDMY(fromStr))} a ${escapeHtml(fmtYMDToDMY(toStr))}<br>
        Estación: ${escapeHtml(estacionLabel || "Todas")} | Turno: ${escapeHtml(turno || "Todos")}
      </div>

      ${message ? `<p style="margin-top:16px;white-space:pre-wrap">${escapeHtml(message)}</p>` : ""}

      <p><b>Registros realizados:</b> ${totalRegistros}<br><b>Total no cumple:</b> ${totalFallas}</p>

      <h3>Resumen por estación</h3>
      <table style="width:100%;border-collapse:collapse;font-size:13px">
        <thead>
          <tr>
            <th style="padding:8px;border:1px solid #cbd5e1;background:#eff6ff;text-align:left">Estación</th>
            <th style="padding:8px;border:1px solid #cbd5e1;background:#eff6ff">Registros realizados</th>
            <th style="padding:8px;border:1px solid #cbd5e1;background:#eff6ff">Total no cumple</th>
            <th style="padding:8px;border:1px solid #cbd5e1;background:#eff6ff">Promedio de la estación</th>
          </tr>
        </thead>
        <tbody>${resumenRows || `<tr><td colspan="4" style="padding:8px;border:1px solid #e2e8f0">Sin registros</td></tr>`}</tbody>
      </table>

      <h3>Detalle de fallas</h3>
      ${fallasHtml}

      <p style="font-size:12px;color:#64748b;margin-top:18px">Se adjunta el reporte en PDF.</p>
    </div>`;
}

app.post("/api/reportes/enviar-correo", async (req, res) => {
  try {
    const body = req.body || {};
    const destinatariosRaw = body.to || body.emailTo || body.destinatarios || "";
    const subject = String(body.subject || "Reporte de Checklists ARY").trim();
    const message = String(body.message || "Adjunto reporte PDF del rango seleccionado.").trim();

    const stationFilter = parseEstacionIds(body);

    if (!stationFilter.ok) {
      return res.status(400).json({ error: "estacionIds inválido" });
    }

    const turno = String(body.turno || "").trim().toUpperCase();
    const fromStr = asYMDOrNull(body.from);
    const toStr = asYMDOrNull(body.toDate || body.toFecha || body.hasta);

    if (!fromStr) return res.status(400).json({ error: "from inválido (usa YYYY-MM-DD)" });
    if (!toStr) return res.status(400).json({ error: "toDate inválido (usa YYYY-MM-DD)" });

    const parsed = parseEmailList(destinatariosRaw);
    if (!parsed.valid.length) return res.status(400).json({ error: "Escribe al menos un correo válido." });
    if (parsed.invalid.length) return res.status(400).json({ error: `Correos inválidos: ${parsed.invalid.join(", ")}` });

    if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
      return res.status(400).json({ error: "SMTP no configurado en .env" });
    }

    const pool = await getPool();

    const resumenQ = await pool.request()
      .input("EstacionIds", sql.NVarChar(sql.MAX), stationFilter.csv)
      .input("Turno", sql.VarChar(3), turno ? turno.slice(0, 3) : null)
      .input("FromDate", sql.VarChar(10), fromStr)
      .input("ToDate", sql.VarChar(10), toStr)
      .query(`
        WITH ItemsResumen AS (
          SELECT ChecklistId, SUM(CASE WHEN Cumple = 0 THEN 1 ELSE 0 END) AS TotalFallas
          FROM dbo.ChecklistItems
          GROUP BY ChecklistId
        )
        SELECT
          c.EstacionId,
          COALESCE(e.Nombre, 'Sin estación') AS EstacionNombre,
          COUNT(*) AS TotalChecklists,
          SUM(COALESCE(i.TotalFallas, 0)) AS TotalFallas,
          AVG(CAST(c.Calificacion AS decimal(10,2))) AS PromedioCalificacion
        FROM dbo.Checklists c
        LEFT JOIN dbo.Estaciones e ON e.EstacionId = c.EstacionId
        LEFT JOIN ItemsResumen i ON i.ChecklistId = c.ChecklistId
        WHERE (
            @EstacionIds IS NULL
            OR c.EstacionId IN (
              SELECT TRY_CONVERT(int, LTRIM(RTRIM(value)))
              FROM STRING_SPLIT(@EstacionIds, ',')
            )
          )
          AND (@Turno IS NULL OR c.Turno = @Turno)
          AND c.Fecha >= CONVERT(date, @FromDate, 23)
          AND c.Fecha <= CONVERT(date, @ToDate, 23)
        GROUP BY c.EstacionId, e.Nombre
        ORDER BY e.Nombre;
      `);

    const fallasQ = await pool.request()
      .input("EstacionIds", sql.NVarChar(sql.MAX), stationFilter.csv)
      .input("Turno", sql.VarChar(3), turno ? turno.slice(0, 3) : null)
      .input("FromDate", sql.VarChar(10), fromStr)
      .input("ToDate", sql.VarChar(10), toStr)
      .query(`
        SELECT
          c.ChecklistId,
          c.EstacionId,
          COALESCE(e.Nombre, 'Sin estación') AS EstacionNombre,
          CONVERT(varchar(10), c.Fecha, 23) AS Fecha,
          c.Turno,
          c.ColaboradorNombre,
          c.Calificacion,
          i.Categoria,
          i.OrdenCategoria,
          i.OrdenItem,
          i.ItemNombre,
          i.Observaciones
        FROM dbo.Checklists c
        INNER JOIN dbo.ChecklistItems i ON i.ChecklistId = c.ChecklistId
        LEFT JOIN dbo.Estaciones e ON e.EstacionId = c.EstacionId
        WHERE i.Cumple = 0
          AND (
            @EstacionIds IS NULL
            OR c.EstacionId IN (
              SELECT TRY_CONVERT(int, LTRIM(RTRIM(value)))
              FROM STRING_SPLIT(@EstacionIds, ',')
            )
          )
          AND (@Turno IS NULL OR c.Turno = @Turno)
          AND c.Fecha >= CONVERT(date, @FromDate, 23)
          AND c.Fecha <= CONVERT(date, @ToDate, 23)
        ORDER BY e.Nombre, c.Fecha DESC, c.ChecklistId DESC, i.OrdenCategoria, i.OrdenItem;
      `);

    const resumen = filterRowsByEstacionIds(
      resumenQ.recordset || [],
      stationFilter.ids
    );

    const fallas = filterRowsByEstacionIds(
      fallasQ.recordset || [],
      stationFilter.ids
    );

    let estacionLabel = "Todas";

    if (stationFilter.ids.length) {
      const nombres = resumen
        .map((row) => row.EstacionNombre)
        .filter(Boolean);

      estacionLabel = nombres.length
        ? nombres.join(", ")
        : stationFilter.ids.map((id) => `Estación ${id}`).join(", ");
    }

    const pdfBuffer = await crearPdfReporteChecklist({ req, resumen, fallas, fromStr, toStr, estacionLabel, turno });
    const html = buildReporteEmailHtml({ req, resumen, fallas, fromStr, toStr, estacionLabel, turno, message });
    const text = `Reporte de checklists\nRango: ${fmtYMDToDMY(fromStr)} a ${fmtYMDToDMY(toStr)}\nSe adjunta PDF.\n`;

    await getMailer().sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to: parsed.valid.join(","),
      subject,
      html,
      text,
      attachments: [
        {
          filename: `reporte_checklists_${fromStr}_a_${toStr}.pdf`,
          content: pdfBuffer,
          contentType: "application/pdf",
        },
      ],
    });

    return res.json({ ok: true, message: "Correo enviado correctamente.", sentTo: parsed.valid });
  } catch (e) {
    console.error("POST /api/reportes/enviar-correo ERROR:", e);
    return res.status(500).json({ error: String(e.message || e) });
  }
});


/* =========================
   BITÁCORA DETALLE
   ========================= */
app.get("/api/checklists/:id", async (req, res) => {
  try {
    const id = String(req.params.id || "").trim();

    if (!/^\d+$/.test(id)) {
      return res.status(400).json({ error: "ID inválido" });
    }

    const pool = await getPool();

    const headerQ = await pool
      .request()
      .input("ChecklistId", sql.BigInt, id)
      .query(`
        SELECT TOP 1
          c.ChecklistId,
          c.EstacionId,
          e.Nombre AS EstacionNombre,
          CONVERT(varchar(10), c.Fecha, 23) AS Fecha,
          c.Turno,
          c.ColaboradorNombre,
          c.SupervisorNombre,
          c.EncargadoNombre,
          c.ObservacionesGenerales,
          c.Calificacion,

          c.SupervisorFirma,
          c.SupervisorFirmaMime,
          c.EncargadoFirma,
          c.EncargadoFirmaMime,

          COALESCE(f.FailItems, 0) AS FailItems,
          COALESCE(f.TotalItems, 0) AS TotalItems,
          CAST(CASE WHEN COALESCE(f.FailItems, 0) > 0 THEN 1 ELSE 0 END AS bit) AS HasFail
        FROM dbo.Checklists c
        LEFT JOIN dbo.Estaciones e
          ON e.EstacionId = c.EstacionId
        LEFT JOIN (
          SELECT
            ChecklistId,
            SUM(CASE WHEN Cumple = 0 THEN 1 ELSE 0 END) AS FailItems,
            COUNT(*) AS TotalItems
          FROM dbo.ChecklistItems
          GROUP BY ChecklistId
        ) f
          ON f.ChecklistId = c.ChecklistId
        WHERE c.ChecklistId = @ChecklistId;
      `);

    const header = headerQ.recordset?.[0] || null;

    if (!header) {
      return res.status(404).json({ error: "Checklist no encontrado" });
    }

    const supBuf = header.SupervisorFirma;
    const supMime = header.SupervisorFirmaMime || "image/png";

    const encBuf = header.EncargadoFirma;
    const encMime = header.EncargadoFirmaMime || "image/png";

    const supervisorFirmaDataUrl =
      supBuf && Buffer.isBuffer(supBuf)
        ? `data:${supMime};base64,${supBuf.toString("base64")}`
        : null;

    const encargadoFirmaDataUrl =
      encBuf && Buffer.isBuffer(encBuf)
        ? `data:${encMime};base64,${encBuf.toString("base64")}`
        : null;

    delete header.SupervisorFirma;
    delete header.SupervisorFirmaMime;
    delete header.EncargadoFirma;
    delete header.EncargadoFirmaMime;

    header.SupervisorFirmaDataUrl = supervisorFirmaDataUrl;
    header.EncargadoFirmaDataUrl = encargadoFirmaDataUrl;

    const itemsQ = await pool
      .request()
      .input("ChecklistId", sql.BigInt, id)
      .query(`
        SELECT
          i.DefinicionId,
          i.Categoria,
          i.OrdenCategoria,
          i.OrdenItem,
          i.ItemNombre,
          i.Cumple,
          i.Observaciones
        FROM dbo.ChecklistItems i
        WHERE i.ChecklistId = @ChecklistId
        ORDER BY i.OrdenCategoria, i.OrdenItem, i.DefinicionId;
      `);

    return res.json({
      header,
      items: itemsQ.recordset || [],
    });
  } catch (e) {
    console.error("GET /api/checklists/:id ERROR:", e);

    return res.status(500).json({
      error: String(e.message || e),
    });
  }
});

/* =========================
   GUARDAR CHECKLIST
   ========================= */
app.post("/api/checklists", async (req, res) => {
  try {
    const {
      estacionId,
      turno,
      fecha,
      colaboradorNombre,
      observacionesGenerales,
      calificacion,
      supervisorNombre,
      encargadoNombre,
      supervisorFirmaDataUrl,
      encargadoFirmaDataUrl,
      items,
      notificaciones,
    } = req.body || {};

    /* =========================
       VALIDACIONES GENERALES
       ========================= */

    const estacionIdNumero = Number(estacionId);

    if (!Number.isInteger(estacionIdNumero) || estacionIdNumero <= 0) {
      return res.status(400).json({
        error: "Falta estacionId o no es válido",
      });
    }

    if (!fecha) {
      return res.status(400).json({
        error: "Falta fecha",
      });
    }

    if (!String(colaboradorNombre || "").trim()) {
      return res.status(400).json({
        error: "Falta colaboradorNombre",
      });
    }

    if (!String(supervisorNombre || "").trim()) {
      return res.status(400).json({
        error: "Falta supervisorNombre",
      });
    }

    if (!String(encargadoNombre || "").trim()) {
      return res.status(400).json({
        error: "Falta encargadoNombre",
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        error: "Faltan items",
      });
    }

    const fechaYMD = asYMDOrNull(fecha);

    if (!fechaYMD) {
      return res.status(400).json({
        error: "Fecha inválida. Usa el formato YYYY-MM-DD",
      });
    }

    /* =========================
       NORMALIZAR LOS ÍTEMS
       ========================= */

    const itemsNormalizados = [];
    const definicionesAgregadas = new Set();

    for (let index = 0; index < items.length; index += 1) {
      const item = items[index] || {};
      const definicionId = Number(item.definicionId);

      if (!Number.isInteger(definicionId) || definicionId <= 0) {
        return res.status(400).json({
          error: `El ítem número ${index + 1} no tiene un definicionId válido`,
        });
      }

      if (definicionesAgregadas.has(definicionId)) {
        return res.status(400).json({
          error: `La definición ${definicionId} está repetida`,
        });
      }

      definicionesAgregadas.add(definicionId);

      const cumple =
        item.cumple === true ||
        item.cumple === 1 ||
        item.cumple === "1" ||
        String(item.cumple || "").toLowerCase() === "true";

      const observacionesTexto = String(
        item.observaciones == null ? "" : item.observaciones
      ).trim();

      itemsNormalizados.push({
        definicionId,
        cumple,
        observaciones: observacionesTexto
          ? observacionesTexto.slice(0, 1000)
          : null,
      });
    }

    /* =========================
       CORREOS DE NOTIFICACIÓN
       ========================= */

    let correosNotificacion = [];

    const correosDesdePantalla = String(
      notificaciones?.correos || ""
    ).trim();

    const correosDefault = String(
      process.env.DEFAULT_NOTIFY_EMAILS || ""
    ).trim();

    const fuenteCorreos = [correosDefault, correosDesdePantalla]
      .filter(Boolean)
      .join(",");

    if (fuenteCorreos) {
      const parsed = parseEmailList(fuenteCorreos);

      if (!parsed.valid.length) {
        return res.status(400).json({
          error: "No hay correos válidos para enviar la notificación.",
        });
      }

      if (parsed.invalid.length) {
        return res.status(400).json({
          error: `Correos inválidos: ${parsed.invalid.join(", ")}`,
        });
      }

      // Evitar correos duplicados
      correosNotificacion = [
        ...new Map(
          parsed.valid.map((correo) => [
            String(correo).toLowerCase(),
            correo,
          ])
        ).values(),
      ];
    }

    /* =========================
       PROCESAR FIRMAS
       ========================= */

    const sup = parseDataUrl(supervisorFirmaDataUrl);
    const enc = parseDataUrl(encargadoFirmaDataUrl);

    if (!sup?.buf) {
      return res.status(400).json({
        error: "Falta la firma del supervisor/encargado",
      });
    }

    if (!enc?.buf) {
      return res.status(400).json({
        error: "Falta la firma del promotor",
      });
    }

    const ahora = new Date();
    const turnoNormalizado = String(turno || "MAT")
      .trim()
      .toUpperCase()
      .slice(0, 3);

    const calificacionNormalizada = Number.isFinite(Number(calificacion))
      ? Math.max(0, Math.min(100, Math.round(Number(calificacion))))
      : 0;

    /* =========================
       GUARDAR EN SQL
       ========================= */

    const pool = await getPool();
    const tx = new sql.Transaction(pool);

    let checklistId = null;
    let transaccionConfirmada = false;

    await tx.begin();

    try {
      /* -------------------------
         INSERTAR ENCABEZADO
         ------------------------- */

      const ins = await new sql.Request(tx)
        .input("EstacionId", sql.Int, estacionIdNumero)
        .input("Fecha", sql.VarChar(10), fechaYMD)
        .input("Turno", sql.VarChar(3), turnoNormalizado)
        .input(
          "ColaboradorNombre",
          sql.NVarChar(240),
          String(colaboradorNombre).trim()
        )
        .input(
          "SupervisorNombre",
          sql.NVarChar(240),
          String(supervisorNombre).trim()
        )
        .input(
          "EncargadoNombre",
          sql.NVarChar(240),
          String(encargadoNombre).trim()
        )
        .input(
          "ObservacionesGenerales",
          sql.NVarChar(sql.MAX),
          String(observacionesGenerales || "").trim() || null
        )
        .input(
          "Calificacion",
          sql.Int,
          calificacionNormalizada
        )
        .input(
          "SupervisorFirma",
          sql.VarBinary(sql.MAX),
          sup.buf
        )
        .input(
          "SupervisorFirmaMime",
          sql.NVarChar(100),
          sup.mime || "image/png"
        )
        .input(
          "SupervisorFirmadoEn",
          sql.DateTime2,
          ahora
        )
        .input(
          "EncargadoFirma",
          sql.VarBinary(sql.MAX),
          enc.buf
        )
        .input(
          "EncargadoFirmaMime",
          sql.NVarChar(100),
          enc.mime || "image/png"
        )
        .input(
          "EncargadoFirmadoEn",
          sql.DateTime2,
          ahora
        )
        .query(`
          INSERT INTO dbo.Checklists(
            EstacionId,
            Fecha,
            Turno,
            ColaboradorNombre,
            SupervisorNombre,
            EncargadoNombre,
            ObservacionesGenerales,
            Calificacion,
            SupervisorFirma,
            SupervisorFirmaMime,
            SupervisorFirmadoEn,
            EncargadoFirma,
            EncargadoFirmaMime,
            EncargadoFirmadoEn
          )
          OUTPUT INSERTED.ChecklistId
          VALUES(
            @EstacionId,
            CONVERT(date, @Fecha, 23),
            @Turno,
            @ColaboradorNombre,
            @SupervisorNombre,
            @EncargadoNombre,
            @ObservacionesGenerales,
            @Calificacion,
            @SupervisorFirma,
            @SupervisorFirmaMime,
            @SupervisorFirmadoEn,
            @EncargadoFirma,
            @EncargadoFirmaMime,
            @EncargadoFirmadoEn
          );
        `);

      checklistId = ins.recordset?.[0]?.ChecklistId;

      if (!checklistId) {
        throw new Error("No se pudo obtener ChecklistId");
      }

      /* -------------------------
         INSERTAR TODOS LOS ÍTEMS
         EN UNA SOLA CONSULTA
         ------------------------- */

      const itemRequest = new sql.Request(tx);

      itemRequest.input(
        "ChecklistId",
        sql.BigInt,
        String(checklistId)
      );

      const filasSql = [];

      itemsNormalizados.forEach((item, index) => {
        const definicionParam = `DefinicionId_${index}`;
        const cumpleParam = `Cumple_${index}`;
        const observacionesParam = `Observaciones_${index}`;

        itemRequest.input(
          definicionParam,
          sql.Int,
          item.definicionId
        );

        itemRequest.input(
          cumpleParam,
          sql.Bit,
          item.cumple ? 1 : 0
        );

        itemRequest.input(
          observacionesParam,
          sql.NVarChar(1000),
          item.observaciones
        );

        filasSql.push(`
          (
            @${definicionParam},
            @${cumpleParam},
            @${observacionesParam}
          )
        `);
      });

      const insertarItems = await itemRequest.query(`
        DECLARE @ItemsRecibidos TABLE(
          DefinicionId INT NOT NULL,
          Cumple BIT NOT NULL,
          Observaciones NVARCHAR(1000) NULL
        );

        INSERT INTO @ItemsRecibidos(
          DefinicionId,
          Cumple,
          Observaciones
        )
        VALUES
          ${filasSql.join(",")};

        INSERT INTO dbo.ChecklistItems(
          ChecklistId,
          DefinicionId,
          Categoria,
          OrdenCategoria,
          OrdenItem,
          ItemKey,
          ItemNombre,
          Cumple,
          Observaciones
        )
        SELECT
          @ChecklistId,
          d.DefinicionId,
          d.Categoria,
          d.OrdenCategoria,
          d.OrdenItem,

          /* Evita que ItemKey sea NULL */
          COALESCE(
            NULLIF(LTRIM(RTRIM(d.ItemKey)), N''),
            CONCAT(N'ITEM_', d.DefinicionId)
          ) AS ItemKey,

          d.ItemNombre,
          i.Cumple,
          i.Observaciones
        FROM @ItemsRecibidos AS i
        INNER JOIN dbo.ChecklistDefiniciones AS d
          ON d.DefinicionId = i.DefinicionId;

        SELECT CAST(@@ROWCOUNT AS INT) AS Insertados;
      `);

      const cantidadInsertada = Number(
        insertarItems.recordset?.[0]?.Insertados || 0
      );

      if (cantidadInsertada !== itemsNormalizados.length) {
        throw new Error(
          `Se recibieron ${itemsNormalizados.length} ítems, pero solo se encontraron e insertaron ${cantidadInsertada}. Revisa ChecklistDefiniciones.`
        );
      }

      await tx.commit();
      transaccionConfirmada = true;
    } catch (txErr) {
      if (!transaccionConfirmada) {
        try {
          await tx.rollback();
        } catch (rollbackErr) {
          console.error("ROLLBACK ERROR:", rollbackErr);
        }
      }

      throw txErr;
    }

    /* =========================
       RESPONDER INMEDIATAMENTE
       ========================= */

    const correoEnCola = correosNotificacion.length > 0;

    res.status(201).json({
      checklistId,
      emailSent: false,
      emailQueued: correoEnCola,
      emailError: null,
    });

    /* =========================
       ENVIAR CORREO EN SEGUNDO PLANO
       ========================= */

    if (correoEnCola) {
      setImmediate(async () => {
        try {
          const estacionQ = await pool
            .request()
            .input(
              "EstacionId",
              sql.Int,
              estacionIdNumero
            )
            .query(`
              SELECT TOP 1 Nombre
              FROM dbo.Estaciones
              WHERE EstacionId = @EstacionId;
            `);

          const estacionNombre =
            estacionQ.recordset?.[0]?.Nombre || "";

          const mailResult =
            await enviarCorreoEvaluacionPromotores({
              req,
              correos: correosNotificacion,
              checklistId,
              colaboradorNombre: String(
                colaboradorNombre
              ).trim(),
              fecha: fechaYMD,
              estacionNombre,
              turno: turnoNormalizado,
              calificacion: calificacionNormalizada,
            });

          if (mailResult?.sent) {
            console.log(
              `✅ Correo enviado para checklist #${checklistId}`
            );
          } else {
            console.warn(
              `⚠️ El correo del checklist #${checklistId} no fue enviado`
            );
          }
        } catch (mailErr) {
          console.error(
            `EMAIL ERROR checklist #${checklistId}:`,
            mailErr
          );
        }
      });
    }

    return;
  } catch (e) {
    console.error("POST /api/checklists ERROR:", e);

    if (res.headersSent) {
      return;
    }

    return res.status(500).json({
      error: String(e?.message || e),
    });
  }
});

/* =========================
   AJUSTES: LEER CONFIGURACIÓN
   ========================= */
app.get("/api/settings", async (req, res) => {
  try {
    assertSettingsPin(req);

    const envText = await readEnvFile();
    const parsed = parseEnvText(envText);

    const settings = {};

    for (const key of SETTINGS_KEYS) {
      const value = parsed[key] ?? process.env[key] ?? "";
      settings[key] = maskSecret(key, value);
    }

    return res.json({
      ok: true,
      settings,
      note: "Las contraseñas se muestran ocultas por seguridad.",
    });
  } catch (e) {
    return res.status(e.statusCode || 500).json({
      ok: false,
      error: String(e.message || e),
    });
  }
});

/* =========================
   AJUSTES: GUARDAR CONFIGURACIÓN
   ========================= */
app.put("/api/settings", async (req, res) => {
  try {
    assertSettingsPin(req);

    const incoming = req.body?.settings || {};
    let envText = await readEnvFile();

    for (const key of SETTINGS_KEYS) {
      if (!(key in incoming)) continue;

      let value = String(incoming[key] ?? "").trim();

      // Si viene oculto, no cambia contraseña.
      if (value === "********") continue;

      if (key === "SMTP_PORT" && value && !/^\d+$/.test(value)) {
        return res.status(400).json({
          ok: false,
          error: "SMTP_PORT debe ser numérico.",
        });
      }

      if ((key === "SQL_ENCRYPT" || key === "SQL_TRUST_CERT") && value) {
        const normalized = value.toLowerCase();

        if (!["true", "false"].includes(normalized)) {
          return res.status(400).json({
            ok: false,
            error: `${key} debe ser true o false.`,
          });
        }

        value = normalized;
      }

      envText = setEnvValueInText(envText, key, value);
      process.env[key] = value;
    }

    await fs.writeFile(ENV_PATH, envText, "utf8");

    return res.json({
      ok: true,
      message:
        "Ajustes guardados. Los cambios de correo aplican al siguiente envío. Cambios de SQL requieren reiniciar el backend.",
    });
  } catch (e) {
    return res.status(e.statusCode || 500).json({
      ok: false,
      error: String(e.message || e),
    });
  }
});

/* =========================
   PRODUCCIÓN: SERVIR FRONTEND
   ========================= */
if (process.env.NODE_ENV === "production") {
  const distPath = path.resolve(__dirname, "../client/dist");

  app.use(express.static(distPath));

  app.get(/.*/, (req, res) => {
    res.sendFile(path.join(distPath, "index.html"));
  });
}

/* =========================
   LISTEN
   ========================= */
const HOST = process.env.HOST || "0.0.0.0";

app.listen(PORT, HOST, () => {
  console.log(`API lista en: http://${LAN_IP}:${PORT}`);
});