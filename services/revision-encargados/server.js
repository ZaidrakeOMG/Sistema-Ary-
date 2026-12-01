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
dotenv.config({ path: path.resolve(__dirname, ".env"), quiet: true });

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

// También permite abrir el frontend desde el mismo backend si lo deseas:
// http://10.20.20.154:4025/reportes.html
app.use(express.static(path.resolve(__dirname, "public")));

/* =========================
   RUTA RAÍZ
   ========================= */
app.get("/", (req, res) => {
  return res.sendFile(path.join(__dirname, "public", "index.html"));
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

  const tokens = (Array.isArray(raw) ? raw : [raw])
    .flatMap((value) => String(value ?? "").split(","))
    .map((value) => value.trim())
    .filter(Boolean);

  if (!tokens.length) {
    return { ok: true, ids: [], csv: null };
  }

  const ids = [];

  for (const token of tokens) {
    if (!/^\d+$/.test(token)) {
      return { ok: false, ids: [], csv: null };
    }

    const id = Number(token);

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
    const rawId =
      row?.estacionId ??
      row?.EstacionId ??
      row?.idEstacion ??
      row?.IdEstacion ??
      row?.ID_ESTACION ??
      row?.["ID DE ESTACION"];

    const id = Number(rawId);
    return Number.isSafeInteger(id) && selected.has(id);
  });
}

/* =========================
   AJUSTES .ENV
   ========================= */
const ENV_PATH = path.resolve(__dirname, ".env");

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
      SELECT
        [ID DE ESTACION] AS id,
        [NOMBRE DE ESTACION] AS nombre
      FROM ary.Estaciones
      WHERE [ACTIVA] = 1
      ORDER BY [NOMBRE DE ESTACION]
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
      SELECT DefinicionId, Categoria, OrdenCategoria, OrdenItem, ItemKey, ItemNombre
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

    const fromStr = asYMDOrNull(req.query.from || req.query.desde);
    const toStr = asYMDOrNull(req.query.to || req.query.hasta);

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
    const estacionFilter = parseEstacionIds(req.query);

    if (!estacionFilter.ok) {
      return res.status(400).json({ error: "estacionIds inválido" });
    }

    const estacionIds = estacionFilter.csv;
    const colaborador = String(req.query.colaborador || "").trim();

    const desdeStr = asYMDOrNull(req.query.desde || req.query.from);
    const hastaStr = asYMDOrNull(req.query.hasta || req.query.to);

    if ((req.query.desde || req.query.from) && !desdeStr) {
      return res.status(400).json({ error: "desde inválido (usa YYYY-MM-DD)" });
    }

    if ((req.query.hasta || req.query.to) && !hastaStr) {
      return res.status(400).json({ error: "hasta inválido (usa YYYY-MM-DD)" });
    }

    const pool = await getPool();

    const r = await pool
      .request()
      .input("EstacionIds", sql.NVarChar(sql.MAX), estacionIds)
      .input("Desde", sql.VarChar(10), desdeStr)
      .input("Hasta", sql.VarChar(10), hastaStr)
      .input("Colaborador", sql.NVarChar(240), colaborador || null)
      .query(`
        WITH Respuestas AS (
          SELECT
            d.[ID DE ESTACION] AS estacionId,
            d.[ID DE USUARIO] AS usuarioId,
            d.[SEMANA QUE INICIA] AS semana,
            d.[CATEGORIA] AS categoria,
            d.[ITEM] AS item,
            v.Dia,
            v.Respuesta
          FROM ary.[DETALLE SEMANAL] d
          CROSS APPLY (VALUES
            ('LUNES', d.[LUNES]),
            ('MARTES', d.[MARTES]),
            ('MIERCOLES', d.[MIERCOLES]),
            ('JUEVES', d.[JUEVES]),
            ('VIERNES', d.[VIERNES]),
            ('SABADO', d.[SABADO]),
            ('DOMINGO', d.[DOMINGO])
          ) v(Dia, Respuesta)
          LEFT JOIN ary.Usuarios u
            ON u.[ID DE USUARIO] = d.[ID DE USUARIO]
          WHERE 1=1
            AND (
              @EstacionIds IS NULL
              OR d.[ID DE ESTACION] IN (
                SELECT TRY_CONVERT(int, LTRIM(RTRIM(value)))
                FROM STRING_SPLIT(@EstacionIds, ',')
              )
            )
            AND (@Desde IS NULL OR d.[SEMANA QUE INICIA] >= CONVERT(date, @Desde, 23))
            AND (@Hasta IS NULL OR d.[SEMANA QUE INICIA] <= CONVERT(date, @Hasta, 23))
            AND (@Colaborador IS NULL OR u.[COLABORADOR] LIKE '%' + @Colaborador + '%')
            AND NULLIF(LTRIM(RTRIM(v.Respuesta)), '') IS NOT NULL
        )
        SELECT
          e.[ID DE ESTACION] AS estacionId,
          e.[NOMBRE DE ESTACION] AS estacion,
          COUNT(DISTINCT CONCAT(r.estacionId, '-', r.usuarioId, '-', CONVERT(varchar(10), r.semana, 23))) AS totalEvaluaciones,
          COUNT(*) AS totalRespuestas,
          SUM(CASE WHEN UPPER(LTRIM(RTRIM(r.Respuesta))) = 'SI' THEN 1 ELSE 0 END) AS totalSi,
          SUM(CASE WHEN UPPER(LTRIM(RTRIM(r.Respuesta))) = 'NO' THEN 1 ELSE 0 END) AS totalNo,
          CAST(
            CASE 
              WHEN COUNT(*) = 0 THEN 0
              ELSE (SUM(CASE WHEN UPPER(LTRIM(RTRIM(r.Respuesta))) = 'SI' THEN 1 ELSE 0 END) * 100.0 / COUNT(*))
            END
            AS decimal(10,2)
          ) AS porcentajeCumplimiento
        FROM Respuestas r
        INNER JOIN ary.Estaciones e
          ON e.[ID DE ESTACION] = r.estacionId
        GROUP BY
          e.[ID DE ESTACION],
          e.[NOMBRE DE ESTACION]
        ORDER BY
          e.[NOMBRE DE ESTACION];
      `);

    const rows = filterRowsByEstacionIds(
      r.recordset || [],
      estacionFilter.ids
    );

    return res.json(rows);
  } catch (e) {
    console.error("GET /api/reportes/resumen ERROR:", e);
    return res.status(500).json({ error: String(e.message || e) });
  }
});


async function getReporteSemanalData({ pool, estacionIds, estacionId, fromStr, toStr }) {
  const sqlEstacionIds =
    estacionIds ||
    (Number.isFinite(estacionId) ? String(estacionId) : null);

  const resumenQ = await pool
    .request()
    .input("EstacionIds", sql.NVarChar(sql.MAX), sqlEstacionIds)
    .input("FromDate", sql.VarChar(10), fromStr)
    .input("ToDate", sql.VarChar(10), toStr)
    .query(`
      WITH Respuestas AS (
        SELECT
          d.[ID DE DETALLE SEMANAL] AS detalleId,
          d.[ID DE ESTACION] AS estacionId,
          d.[ID DE USUARIO] AS usuarioId,
          d.[SEMANA QUE INICIA] AS semana,
          d.[CATEGORIA] AS categoria,
          d.[ITEM] AS item,
          v.Dia,
          v.Respuesta,
          UPPER(REPLACE(LTRIM(RTRIM(CONVERT(nvarchar(50), v.Respuesta))), N'Í', N'I')) AS RespuestaNorm
        FROM ary.[DETALLE SEMANAL] d
        CROSS APPLY (VALUES
          ('LUNES', d.[LUNES]),
          ('MARTES', d.[MARTES]),
          ('MIERCOLES', d.[MIERCOLES]),
          ('JUEVES', d.[JUEVES]),
          ('VIERNES', d.[VIERNES]),
          ('SABADO', d.[SABADO]),
          ('DOMINGO', d.[DOMINGO])
        ) v(Dia, Respuesta)
        WHERE 1=1
          AND (
            @EstacionIds IS NULL
            OR d.[ID DE ESTACION] IN (
              SELECT TRY_CONVERT(int, LTRIM(RTRIM(value)))
              FROM STRING_SPLIT(@EstacionIds, ',')
            )
          )
          AND (@FromDate IS NULL OR d.[SEMANA QUE INICIA] >= CONVERT(date, @FromDate, 23))
          AND (@ToDate IS NULL OR d.[SEMANA QUE INICIA] <= CONVERT(date, @ToDate, 23))
          AND NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(50), v.Respuesta))), '') IS NOT NULL
      )
      SELECT
        e.[ID DE ESTACION] AS EstacionId,
        e.[NOMBRE DE ESTACION] AS EstacionNombre,

        COUNT(DISTINCT CONCAT(r.estacionId, '-', r.usuarioId, '-', CONVERT(varchar(10), r.semana, 23))) AS TotalChecklists,

        SUM(CASE 
          WHEN r.RespuestaNorm IN (N'NO', N'N', N'0', N'FALSE', N'FALSO', N'NO CUMPLE') 
          THEN 1 ELSE 0 
        END) AS TotalFallas,

        CAST(
          CASE 
            WHEN COUNT(*) = 0 THEN 0
            ELSE (
              SUM(CASE 
                WHEN r.RespuestaNorm IN (N'SI', N'S', N'1', N'TRUE', N'CUMPLE', N'OK') 
                THEN 1 ELSE 0 
              END) * 100.0 / COUNT(*)
            )
          END
          AS decimal(10,2)
        ) AS PromedioCalificacion
      FROM Respuestas r
      INNER JOIN ary.Estaciones e
        ON e.[ID DE ESTACION] = r.estacionId
      GROUP BY
        e.[ID DE ESTACION],
        e.[NOMBRE DE ESTACION]
      ORDER BY
        e.[NOMBRE DE ESTACION];
    `);

  const fallasQ = await pool
    .request()
    .input("EstacionIds", sql.NVarChar(sql.MAX), sqlEstacionIds)
    .input("FromDate", sql.VarChar(10), fromStr)
    .input("ToDate", sql.VarChar(10), toStr)
    .query(`
      WITH Respuestas AS (
        SELECT
          d.[ID DE DETALLE SEMANAL] AS detalleId,
          d.[ID DE ESTACION] AS estacionId,
          d.[ID DE USUARIO] AS usuarioId,
          d.[SEMANA QUE INICIA] AS semana,
          d.[CATEGORIA] AS categoria,
          d.[ITEM] AS item,
          v.Dia,
          v.Respuesta,
          UPPER(REPLACE(LTRIM(RTRIM(CONVERT(nvarchar(50), v.Respuesta))), N'Í', N'I')) AS RespuestaNorm
        FROM ary.[DETALLE SEMANAL] d
        CROSS APPLY (VALUES
          ('LUNES', d.[LUNES]),
          ('MARTES', d.[MARTES]),
          ('MIERCOLES', d.[MIERCOLES]),
          ('JUEVES', d.[JUEVES]),
          ('VIERNES', d.[VIERNES]),
          ('SABADO', d.[SABADO]),
          ('DOMINGO', d.[DOMINGO])
        ) v(Dia, Respuesta)
        WHERE 1=1
          AND (
            @EstacionIds IS NULL
            OR d.[ID DE ESTACION] IN (
              SELECT TRY_CONVERT(int, LTRIM(RTRIM(value)))
              FROM STRING_SPLIT(@EstacionIds, ',')
            )
          )
          AND (@FromDate IS NULL OR d.[SEMANA QUE INICIA] >= CONVERT(date, @FromDate, 23))
          AND (@ToDate IS NULL OR d.[SEMANA QUE INICIA] <= CONVERT(date, @ToDate, 23))
          AND NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(50), v.Respuesta))), '') IS NOT NULL
      ),
      EvalResumen AS (
        SELECT
          estacionId,
          usuarioId,
          semana,
          MIN(detalleId) AS ChecklistId,
          CAST(
            CASE 
              WHEN COUNT(*) = 0 THEN 0
              ELSE (
                SUM(CASE 
                  WHEN RespuestaNorm IN (N'SI', N'S', N'1', N'TRUE', N'CUMPLE', N'OK') 
                  THEN 1 ELSE 0 
                END) * 100.0 / COUNT(*)
              )
            END
            AS decimal(10,2)
          ) AS Calificacion
        FROM Respuestas
        GROUP BY estacionId, usuarioId, semana
      ),
      Fallas AS (
        SELECT *
        FROM Respuestas
        WHERE RespuestaNorm IN (N'NO', N'N', N'0', N'FALSE', N'FALSO', N'NO CUMPLE')
      )
      SELECT
        er.ChecklistId,
        er.ChecklistId AS checklistId,

        f.estacionId AS EstacionId,
        f.estacionId AS estacionId,

        COALESCE(e.[NOMBRE DE ESTACION], 'Sin estación') AS EstacionNombre,
        COALESCE(e.[NOMBRE DE ESTACION], 'Sin estación') AS estacion,

        CONVERT(varchar(10), f.semana, 23) AS Fecha,
        CONVERT(varchar(10), f.semana, 23) AS fecha,

        '-' AS Turno,
        '-' AS turno,

        COALESCE(u.[COLABORADOR], u.[NOMBRE QUIEN APLICA], 'Sin colaborador') AS ColaboradorNombre,
        COALESCE(u.[COLABORADOR], u.[NOMBRE QUIEN APLICA], 'Sin colaborador') AS colaborador,

        er.Calificacion,
        er.Calificacion AS calificacion,

        f.categoria AS Categoria,
        f.categoria AS categoria,
        f.categoria AS Apartado,
        f.categoria AS apartado,

        DENSE_RANK() OVER (ORDER BY f.categoria) AS OrdenCategoria,

        ROW_NUMBER() OVER (
          PARTITION BY f.estacionId, f.usuarioId, f.semana, f.categoria 
          ORDER BY f.item, f.Dia
        ) AS OrdenItem,

        CONCAT(f.Dia, ' - ', f.item, ' / Respuesta: ', f.Respuesta) AS ItemNombre,
        CONCAT(f.Dia, ' - ', f.item, ' / Respuesta: ', f.Respuesta) AS item,

        COALESCE(sp.[COMENTARIO], obs.[OBSERVACION], '') AS Observaciones,
        COALESCE(sp.[COMENTARIO], obs.[OBSERVACION], '') AS observacion,
        
        COALESCE(obs.[OBSERVACION], '') AS ObservacionApartado,
        COALESCE(obs.[OBSERVACION], '') AS observacionApartado,
        COALESCE(obs.[OBSERVACION], '') AS OBSERVACION_APARTADO,
        obs.[APARTADO] AS ApartadoObservacion,
        obs.[APARTADO] AS apartadoObservacion
      FROM Fallas f
      INNER JOIN EvalResumen er
        ON er.estacionId = f.estacionId
       AND er.usuarioId = f.usuarioId
       AND er.semana = f.semana
      LEFT JOIN ary.Estaciones e
        ON e.[ID DE ESTACION] = f.estacionId
      LEFT JOIN ary.Usuarios u
        ON u.[ID DE USUARIO] = f.usuarioId
      LEFT JOIN ary.SEguimiento_PENDIENTES sp
        ON sp.[ID DE ESTACION] = f.estacionId
       AND sp.[ID DE USUARIO] = f.usuarioId
       AND sp.[SEMANA QUE INICIA] = f.semana
       AND sp.[CATEGORIA] = f.categoria
       AND sp.[ITEM] = f.item
       AND sp.[DIA] = f.Dia
      OUTER APPLY (
        SELECT TOP 1
          oa.[APARTADO],
          oa.[OBSERVACION]
        FROM ary.OBSERVACIONES_APARTADO oa
        WHERE oa.[ID DE ESTACION] = f.estacionId
          AND oa.[ID DE USUARIO] = f.usuarioId
          AND oa.[SEMANA QUE INICIA] = f.semana
          AND LTRIM(RTRIM(oa.[APARTADO])) COLLATE Latin1_General_CI_AI = LTRIM(RTRIM(f.categoria)) COLLATE Latin1_General_CI_AI
          AND NULLIF(LTRIM(RTRIM(oa.[OBSERVACION])), '') IS NOT NULL
      ) obs
      ORDER BY
        e.[NOMBRE DE ESTACION],
        f.semana DESC,
        er.ChecklistId DESC,
        f.categoria,
        f.item,
        f.Dia;
    `);

  // ✅ Se consultan aparte para que salgan aunque el apartado no tenga fallas.
  const observacionesApartadoQ = await pool
    .request()
    .input("EstacionIds", sql.NVarChar(sql.MAX), sqlEstacionIds)
    .input("FromDate", sql.VarChar(10), fromStr)
    .input("ToDate", sql.VarChar(10), toStr)
    .query(`
      WITH Respuestas AS (
        SELECT
          d.[ID DE DETALLE SEMANAL] AS detalleId,
          d.[ID DE ESTACION] AS estacionId,
          d.[ID DE USUARIO] AS usuarioId,
          d.[SEMANA QUE INICIA] AS semana,
          v.Respuesta,
          UPPER(REPLACE(LTRIM(RTRIM(CONVERT(nvarchar(50), v.Respuesta))), N'Í', N'I')) AS RespuestaNorm
        FROM ary.[DETALLE SEMANAL] d
        CROSS APPLY (VALUES
          ('LUNES', d.[LUNES]),
          ('MARTES', d.[MARTES]),
          ('MIERCOLES', d.[MIERCOLES]),
          ('JUEVES', d.[JUEVES]),
          ('VIERNES', d.[VIERNES]),
          ('SABADO', d.[SABADO]),
          ('DOMINGO', d.[DOMINGO])
        ) v(Dia, Respuesta)
        WHERE 1=1
          AND (
            @EstacionIds IS NULL
            OR d.[ID DE ESTACION] IN (
              SELECT TRY_CONVERT(int, LTRIM(RTRIM(value)))
              FROM STRING_SPLIT(@EstacionIds, ',')
            )
          )
          AND (@FromDate IS NULL OR d.[SEMANA QUE INICIA] >= CONVERT(date, @FromDate, 23))
          AND (@ToDate IS NULL OR d.[SEMANA QUE INICIA] <= CONVERT(date, @ToDate, 23))
          AND NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(50), v.Respuesta))), '') IS NOT NULL
      ),
      EvalResumen AS (
        SELECT
          estacionId,
          usuarioId,
          semana,
          MIN(detalleId) AS ChecklistId,
          CAST(
            CASE 
              WHEN COUNT(*) = 0 THEN 0
              ELSE (
                SUM(CASE 
                  WHEN RespuestaNorm IN (N'SI', N'S', N'1', N'TRUE', N'CUMPLE', N'OK') 
                  THEN 1 ELSE 0 
                END) * 100.0 / COUNT(*)
              )
            END
            AS decimal(10,2)
          ) AS Calificacion
        FROM Respuestas
        GROUP BY estacionId, usuarioId, semana
      )
      SELECT
        er.ChecklistId,
        er.ChecklistId AS checklistId,

        obs.[ID DE ESTACION] AS EstacionId,
        obs.[ID DE ESTACION] AS estacionId,

        COALESCE(e.[NOMBRE DE ESTACION], 'Sin estación') AS EstacionNombre,
        COALESCE(e.[NOMBRE DE ESTACION], 'Sin estación') AS estacion,

        CONVERT(varchar(10), obs.[SEMANA QUE INICIA], 23) AS Fecha,
        CONVERT(varchar(10), obs.[SEMANA QUE INICIA], 23) AS fecha,

        '-' AS Turno,
        '-' AS turno,

        COALESCE(u.[COLABORADOR], u.[NOMBRE QUIEN APLICA], 'Sin colaborador') AS ColaboradorNombre,
        COALESCE(u.[COLABORADOR], u.[NOMBRE QUIEN APLICA], 'Sin colaborador') AS colaborador,

        er.Calificacion,
        er.Calificacion AS calificacion,

        obs.[APARTADO] AS Apartado,
        obs.[APARTADO] AS apartado,
        obs.[APARTADO] AS Categoria,
        obs.[APARTADO] AS categoria,
        obs.[APARTADO] AS ApartadoObservacion,
        obs.[APARTADO] AS apartadoObservacion,

        obs.[OBSERVACION] AS ObservacionApartado,
        obs.[OBSERVACION] AS observacionApartado,
        obs.[OBSERVACION] AS OBSERVACION_APARTADO,

        'observacion_apartado' AS tipo
      FROM ary.OBSERVACIONES_APARTADO obs
      INNER JOIN EvalResumen er
        ON er.estacionId = obs.[ID DE ESTACION]
       AND er.usuarioId = obs.[ID DE USUARIO]
       AND er.semana = obs.[SEMANA QUE INICIA]
      LEFT JOIN ary.Estaciones e
        ON e.[ID DE ESTACION] = obs.[ID DE ESTACION]
      LEFT JOIN ary.Usuarios u
        ON u.[ID DE USUARIO] = obs.[ID DE USUARIO]
      WHERE NULLIF(LTRIM(RTRIM(obs.[OBSERVACION])), '') IS NOT NULL
      ORDER BY
        e.[NOMBRE DE ESTACION],
        obs.[SEMANA QUE INICIA] DESC,
        er.ChecklistId DESC,
        obs.[APARTADO];
    `);

  const selectedIds = sqlEstacionIds
    ? String(sqlEstacionIds)
        .split(",")
        .map((id) => Number(id))
        .filter((id) => Number.isSafeInteger(id) && id > 0)
    : [];

  return {
    resumen: filterRowsByEstacionIds(
      resumenQ.recordset || [],
      selectedIds
    ),
    fallas: filterRowsByEstacionIds(
      fallasQ.recordset || [],
      selectedIds
    ),
    observacionesApartado: filterRowsByEstacionIds(
      observacionesApartadoQ.recordset || [],
      selectedIds
    ),
  };
}



/* =========================
   REPORTES: OBSERVACIONES POR APARTADO
   ========================= */
app.get("/api/reportes/observaciones-apartado", async (req, res) => {
  try {
    const estacionFilter = parseEstacionIds(req.query);

    if (!estacionFilter.ok) {
      return res.status(400).json({ error: "estacionIds inválido" });
    }

    const estacionIds = estacionFilter.csv;
    const colaborador = String(req.query.colaborador || "").trim();
    const checklistIdRaw = String(
      req.query.checklistId || req.query.bitacoraId || req.query.bitacora || req.query.id || ""
    ).trim();
    const checklistId = checklistIdRaw && /^\d+$/.test(checklistIdRaw) ? Number(checklistIdRaw) : null;

    const fromStr = asYMDOrNull(req.query.from || req.query.desde);
    const toStr = asYMDOrNull(req.query.to || req.query.hasta);

    if (checklistIdRaw && !Number.isFinite(checklistId)) {
      return res.status(400).json({ error: "checklistId inválido" });
    }

    if ((req.query.from || req.query.desde) && !fromStr) {
      return res.status(400).json({ error: "from inválido (usa YYYY-MM-DD)" });
    }

    if ((req.query.to || req.query.hasta) && !toStr) {
      return res.status(400).json({ error: "to inválido (usa YYYY-MM-DD)" });
    }

    const pool = await getPool();

    const r = await pool
      .request()
      .input("EstacionIds", sql.NVarChar(sql.MAX), estacionIds)
      .input("FromDate", sql.VarChar(10), fromStr)
      .input("ToDate", sql.VarChar(10), toStr)
      .input("Colaborador", sql.NVarChar(240), colaborador || null)
      .input("ChecklistId", sql.Int, Number.isFinite(checklistId) ? checklistId : null)
      .query(`
        WITH Respuestas AS (
          SELECT
            d.[ID DE DETALLE SEMANAL] AS detalleId,
            d.[ID DE ESTACION] AS estacionId,
            d.[ID DE USUARIO] AS usuarioId,
            d.[SEMANA QUE INICIA] AS semana,
            v.Respuesta,
            UPPER(REPLACE(LTRIM(RTRIM(CONVERT(nvarchar(50), v.Respuesta))), N'Í', N'I')) AS RespuestaNorm
          FROM ary.[DETALLE SEMANAL] d
          CROSS APPLY (VALUES
            ('LUNES', d.[LUNES]),
            ('MARTES', d.[MARTES]),
            ('MIERCOLES', d.[MIERCOLES]),
            ('JUEVES', d.[JUEVES]),
            ('VIERNES', d.[VIERNES]),
            ('SABADO', d.[SABADO]),
            ('DOMINGO', d.[DOMINGO])
          ) v(Dia, Respuesta)
          LEFT JOIN ary.Usuarios u
            ON u.[ID DE USUARIO] = d.[ID DE USUARIO]
          WHERE 1=1
            AND (
              @EstacionIds IS NULL
              OR d.[ID DE ESTACION] IN (
                SELECT TRY_CONVERT(int, LTRIM(RTRIM(value)))
                FROM STRING_SPLIT(@EstacionIds, ',')
              )
            )
            AND (@FromDate IS NULL OR d.[SEMANA QUE INICIA] >= CONVERT(date, @FromDate, 23))
            AND (@ToDate IS NULL OR d.[SEMANA QUE INICIA] <= CONVERT(date, @ToDate, 23))
            AND (
              @Colaborador IS NULL
              OR u.[COLABORADOR] LIKE '%' + @Colaborador + '%'
              OR u.[NOMBRE QUIEN APLICA] LIKE '%' + @Colaborador + '%'
            )
            AND NULLIF(LTRIM(RTRIM(CONVERT(nvarchar(50), v.Respuesta))), '') IS NOT NULL
        ),
        Evaluaciones AS (
          SELECT
            estacionId,
            usuarioId,
            semana,
            MIN(detalleId) AS ChecklistId
          FROM Respuestas
          GROUP BY
            estacionId,
            usuarioId,
            semana
        )
        SELECT
          ev.ChecklistId,
          ev.ChecklistId AS checklistId,
          obs.[ID DE ESTACION] AS EstacionId,
          obs.[ID DE ESTACION] AS estacionId,
          COALESCE(e.[NOMBRE DE ESTACION], 'Sin estación') AS EstacionNombre,
          COALESCE(e.[NOMBRE DE ESTACION], 'Sin estación') AS estacion,
          CONVERT(varchar(10), obs.[SEMANA QUE INICIA], 23) AS Fecha,
          CONVERT(varchar(10), obs.[SEMANA QUE INICIA], 23) AS fecha,
          '-' AS Turno,
          '-' AS turno,
          COALESCE(u.[COLABORADOR], u.[NOMBRE QUIEN APLICA], 'Sin colaborador') AS ColaboradorNombre,
          COALESCE(u.[COLABORADOR], u.[NOMBRE QUIEN APLICA], 'Sin colaborador') AS colaborador,
          obs.[APARTADO] AS Apartado,
          obs.[APARTADO] AS apartado,
          obs.[APARTADO] AS Categoria,
          obs.[APARTADO] AS categoria,
          obs.[OBSERVACION] AS ObservacionApartado,
          obs.[OBSERVACION] AS observacionApartado,
          obs.[OBSERVACION] AS OBSERVACION_APARTADO,
          'observacion_apartado' AS tipo
        FROM ary.OBSERVACIONES_APARTADO obs
        INNER JOIN Evaluaciones ev
          ON ev.estacionId = obs.[ID DE ESTACION]
         AND ev.usuarioId = obs.[ID DE USUARIO]
         AND ev.semana = obs.[SEMANA QUE INICIA]
        LEFT JOIN ary.Estaciones e
          ON e.[ID DE ESTACION] = obs.[ID DE ESTACION]
        LEFT JOIN ary.Usuarios u
          ON u.[ID DE USUARIO] = obs.[ID DE USUARIO]
        WHERE 1=1
          AND (@ChecklistId IS NULL OR ev.ChecklistId = @ChecklistId)
          AND NULLIF(LTRIM(RTRIM(obs.[OBSERVACION])), '') IS NOT NULL
        ORDER BY
          e.[NOMBRE DE ESTACION],
          obs.[SEMANA QUE INICIA] DESC,
          ev.ChecklistId DESC,
          obs.[APARTADO];
      `);

    const rows = filterRowsByEstacionIds(
      r.recordset || [],
      estacionFilter.ids
    );

    return res.json(rows);
  } catch (e) {
    console.error("GET /api/reportes/observaciones-apartado ERROR:", e);
    return res.status(500).json({ error: String(e.message || e) });
  }
});


/* =========================
   REPORTES: DETALLE DE FALLAS
   ========================= */
app.get("/api/reportes/fallas", async (req, res) => {
  try {
    const estacionFilter = parseEstacionIds(req.query);

    if (!estacionFilter.ok) {
      return res.status(400).json({ error: "estacionIds inválido" });
    }

    const estacionIds = estacionFilter.csv;
    const fromStr = asYMDOrNull(req.query.from || req.query.desde);
    const toStr = asYMDOrNull(req.query.to || req.query.hasta);

    if (req.query.from && !fromStr) {
      return res.status(400).json({ error: "from inválido (usa YYYY-MM-DD)" });
    }

    if (req.query.to && !toStr) {
      return res.status(400).json({ error: "to inválido (usa YYYY-MM-DD)" });
    }

    const pool = await getPool();

    const { fallas } = await getReporteSemanalData({
      pool,
      estacionIds,
      fromStr,
      toStr,
    });

    return res.json(fallas);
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

function groupFallasByChecklist(fallas = [], observacionesApartado = []) {
  const map = new Map();

  function getKey(row) {
    return String(
      row?.ChecklistId ||
      row?.checklistId ||
      `${row?.EstacionId || row?.estacionId || "sin-estacion"}-${row?.Fecha || row?.fecha || "sin-fecha"}-${row?.ColaboradorNombre || row?.colaborador || "sin-colaborador"}`
    );
  }

  function ensureGroup(row = {}) {
    const key = getKey(row);

    if (!map.has(key)) {
      map.set(key, {
        ChecklistId: row.ChecklistId || row.checklistId || "sin-id",
        EstacionNombre: row.EstacionNombre || row.estacion || "Sin estación",
        Fecha: row.Fecha || row.fecha,
        Turno: row.Turno || row.turno || "-",
        ColaboradorNombre: row.ColaboradorNombre || row.colaborador || "Sin colaborador",
        Calificacion: row.Calificacion ?? row.calificacion ?? 0,
        observacionesApartado: new Map(),
        fallas: [],
      });
    }

    return map.get(key);
  }

  function addObs(g, apartado, observacion) {
    const ap = moneySafeText(apartado || "Sin apartado");
    const obs = moneySafeText(observacion || "");
    if (!obs) return;

    if (!g.observacionesApartado.has(ap)) {
      g.observacionesApartado.set(ap, []);
    }

    const arr = g.observacionesApartado.get(ap);
    if (!arr.some((x) => x.toLowerCase() === obs.toLowerCase())) arr.push(obs);
  }

  // Fallas con comentario específico y/o observación del apartado.
  for (const f of fallas || []) {
    const g = ensureGroup(f);

    addObs(
      g,
      f.ApartadoObservacion || f.apartadoObservacion || f.Apartado || f.apartado || f.Categoria || f.categoria,
      f.ObservacionApartado || f.observacionApartado || f.OBSERVACION_APARTADO
    );

    g.fallas.push(f);
  }

  // Observaciones capturadas por apartado, aunque no exista una falla en ese apartado.
  for (const obs of observacionesApartado || []) {
    const g = ensureGroup(obs);

    addObs(
      g,
      obs.ApartadoObservacion || obs.apartadoObservacion || obs.Apartado || obs.apartado || obs.Categoria || obs.categoria,
      obs.ObservacionApartado || obs.observacionApartado || obs.OBSERVACION_APARTADO
    );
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

async function crearPdfReporteChecklist({ req, resumen, fallas, observacionesApartado = [], fromStr, toStr, estacionLabel, turno }) {
  const doc = new PDFDocument({
    size: "LETTER",
    margin: 34,
    bufferPages: true,
    autoFirstPage: true,
    info: {
      Title: "Reporte de checklists",
      Author: "ARY",
      Subject: "Reporte de checklists",
    },
  });

  const appUrl = getAppUrl(req);
  const page = {
    w: doc.page.width,
    h: doc.page.height,
    left: doc.page.margins.left,
    right: doc.page.width - doc.page.margins.right,
    bottom: doc.page.height - 42,
  };
  const usableWidth = page.right - page.left;

  const C = {
    ink: "#0f172a",
    muted: "#475569",
    soft: "#64748b",
    line: "#cbd5e1",
    lineSoft: "#e2e8f0",
    blue: "#1d4ed8",
    blueSoft: "#eff6ff",
    blueMid: "#bfdbfe",
    red: "#dc2626",
    orange: "#c2410c",
    orangeSoft: "#fff7ed",
    green: "#166534",
    greenSoft: "#dcfce7",
    white: "#ffffff",
    gray: "#f8fafc",
  };

  function clean(v) {
    return moneySafeText(v || "");
  }

  function t(v) {
    return String(v ?? "-");
  }

  function bottomLimit() {
    return doc.page.height - 56;
  }

  function newPage() {
    doc.addPage();
    doc.y = 36;
  }

  function ensureSpace(h = 60) {
    if (doc.y + h > bottomLimit()) newPage();
  }

  function hr(y = doc.y, color = C.line) {
    doc
      .save()
      .moveTo(page.left, y)
      .lineTo(page.right, y)
      .lineWidth(1)
      .strokeColor(color)
      .stroke()
      .restore();
  }

  function safeText(text, x, y, opts = {}) {
    doc.text(clean(text), x, y, { ellipsis: true, ...opts });
  }

  function drawHeader() {
    const y0 = doc.y;
    doc
      .save()
      .roundedRect(page.left, y0, usableWidth, 82, 12)
      .fill(C.gray)
      .restore();

    doc
      .save()
      .roundedRect(page.left, y0, 9, 82, 4)
      .fill(C.blue)
      .restore();

    doc.fillColor(C.ink).font("Helvetica-Bold").fontSize(22);
    doc.text("Reporte de checklists", page.left + 20, y0 + 14, { width: 330 });

    doc.font("Helvetica").fontSize(9.5).fillColor(C.muted);
    doc.text(
      `Rango: ${fmtYMDToDMY(fromStr)} a ${fmtYMDToDMY(toStr)} | Estación: ${estacionLabel || "Todas"} | Turno: ${turno || "Todos"}`,
      page.left + 20,
      y0 + 45,
      { width: 360 }
    );

    doc.font("Helvetica").fontSize(8.5).fillColor(C.soft);
    doc.text(`Generado: ${new Date().toLocaleString("es-MX")}`, page.right - 185, y0 + 18, {
      width: 165,
      align: "right",
    });

    doc.y = y0 + 98;
    hr(doc.y - 10, C.blue);
  }

  function drawSectionTitle(title) {
    ensureSpace(30);
    doc.fillColor(C.ink).font("Helvetica-Bold").fontSize(15).text(title, page.left, doc.y);
    doc.y += 8;
  }

  function drawObsApartadoBlock(obsMap) {
    const rows = [...(obsMap || new Map()).entries()]
      .map(([apartado, observaciones]) => ({ apartado, observaciones: observaciones || [] }))
      .filter((x) => x.observaciones.length);

    if (!rows.length) return;

    ensureSpace(58);
    const startY = doc.y;
    doc.save().roundedRect(page.left + 8, startY, usableWidth - 16, 30, 8).fill(C.blueSoft).restore();
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor(C.blue)
      .text("OBSERVACIONES POR APARTADO", page.left + 18, startY + 10, { width: usableWidth - 36 });
    doc.y = startY + 38;

    for (const r of rows) {
      const obsText = r.observaciones.join("\n");
      const hTitle = doc.heightOfString(clean(r.apartado), { width: usableWidth - 52, font: "Helvetica-Bold", fontSize: 8.2 });
      const hObs = doc.heightOfString(clean(obsText), { width: usableWidth - 52, font: "Helvetica", fontSize: 8 });
      const boxH = Math.max(34, hTitle + hObs + 18);
      ensureSpace(boxH + 6);
      const y = doc.y;
      doc.save().roundedRect(page.left + 12, y, usableWidth - 24, boxH, 8).fill(C.white).stroke(C.blueMid).restore();
      doc.save().rect(page.left + 12, y, 4, boxH).fill(C.blue).restore();
      doc.font("Helvetica-Bold").fontSize(8.2).fillColor(C.blue)
        .text(clean(r.apartado), page.left + 24, y + 8, { width: usableWidth - 52 });
      doc.font("Helvetica").fontSize(8).fillColor(C.ink)
        .text(clean(obsText), page.left + 24, y + 20, { width: usableWidth - 52 });
      doc.y = y + boxH + 6;
    }

    doc.y += 4;
  }

  function drawSummaryTable() {
    drawSectionTitle("Resumen por estación");

    const widths = [230, 105, 100, 110];
    const xs = [page.left, page.left + widths[0], page.left + widths[0] + widths[1], page.left + widths[0] + widths[1] + widths[2]];
    const tableW = widths.reduce((a, b) => a + b, 0);
    const rowH = 25;

    function header() {
      ensureSpace(55);
      const y = doc.y;
      doc.save().roundedRect(page.left, y, tableW, rowH, 8).fill(C.blueSoft).restore();
      doc.font("Helvetica-Bold").fontSize(8.5).fillColor(C.ink);
      safeText("Estación", xs[0] + 8, y + 8, { width: widths[0] - 16 });
      safeText("Registros realizados", xs[1], y + 8, { width: widths[1], align: "center" });
      safeText("Total no cumple", xs[2], y + 8, { width: widths[2], align: "center" });
      safeText("Promedio de la estación", xs[3], y + 8, { width: widths[3], align: "center" });
      doc.y = y + rowH;
      hr(doc.y, C.line);
    }

    header();

    if (!resumen.length) {
      doc.font("Helvetica").fontSize(10).fillColor(C.soft).text("No se encontraron registros para el rango seleccionado.", page.left + 8, doc.y + 10);
      doc.y += 34;
      return;
    }

    resumen.forEach((r, idx) => {
      ensureSpace(rowH + 6);
      if (doc.y < 70) header();
      const y = doc.y;
      if (idx % 2 === 1) doc.save().rect(page.left, y, tableW, rowH).fill("#fbfdff").restore();

      doc.font("Helvetica-Bold").fontSize(8.8).fillColor(C.ink);
      safeText(r.EstacionNombre || "Sin estación", xs[0] + 8, y + 8, { width: widths[0] - 16 });
      doc.font("Helvetica-Bold").fontSize(9).fillColor(C.ink);
      safeText(String(r.TotalChecklists ?? 0), xs[1], y + 8, { width: widths[1], align: "center" });
      safeText(String(r.TotalFallas ?? r.TotalNoCumple ?? 0), xs[2], y + 8, { width: widths[2], align: "center" });
      safeText(`${Math.round(Number(r.PromedioCalificacion || 0))}%`, xs[3], y + 8, { width: widths[3], align: "center" });

      doc.y = y + rowH;
      hr(doc.y, C.lineSoft);
    });

    doc.y += 18;
  }

  function drawNoFallas() {
    ensureSpace(44);
    const y = doc.y;
    doc.save().roundedRect(page.left, y, usableWidth, 38, 10).fill(C.greenSoft).restore();
    doc.font("Helvetica-Bold").fontSize(10).fillColor(C.green)
      .text("No se detectaron fallas en el rango seleccionado.", page.left + 12, y + 13, { width: usableWidth - 24 });
    doc.y = y + 52;
  }

  function drawFallaCard(g) {
    const bitacoraUrl = `${appUrl}/?bitacora=${encodeURIComponent(g.ChecklistId)}`;
    const headH = 54;
    ensureSpace(headH + 55);

    const startY = doc.y;

    doc.save().roundedRect(page.left, startY, usableWidth, headH, 10).fill(C.gray).stroke(C.lineSoft).restore();
    doc.font("Helvetica-Bold").fontSize(9.8).fillColor(C.ink)
      .text(`${clean(g.EstacionNombre)} | Bitácora #${t(g.ChecklistId)}`, page.left + 12, startY + 10, { width: usableWidth - 130 });
    doc.font("Helvetica").fontSize(8.5).fillColor(C.soft)
      .text(`${fmtYMDToDMY(g.Fecha)} | ${g.Turno || "-"} | ${clean(g.ColaboradorNombre)} | ${t(g.Calificacion)}%`, page.left + 12, startY + 29, { width: usableWidth - 130 });

    doc.font("Helvetica-Bold").fontSize(8.5).fillColor(C.blue)
      .text("Ver bitácora", page.right - 92, startY + 19, {
        width: 76,
        align: "right",
        link: bitacoraUrl,
        underline: true,
      });

    doc.y = startY + headH + 8;

    drawObsApartadoBlock(g.observacionesApartado);

    if (!g.fallas.length) {
      ensureSpace(38);
      const y = doc.y;
      doc.save().roundedRect(page.left + 8, y, usableWidth - 16, 32, 8).fill(C.greenSoft).restore();
      doc.font("Helvetica-Bold").fontSize(8.5).fillColor(C.green)
        .text("Sin fallas registradas. Se muestran las observaciones capturadas por apartado.", page.left + 18, y + 11, { width: usableWidth - 36 });
      doc.y = y + 44;
    } else {
      const tableX = page.left + 8;
      const catW = 115;
      const itemW = 220;
      const obsW = usableWidth - 16 - catW - itemW;

      const drawItemsHeader = () => {
        ensureSpace(24);
        const y = doc.y;
        doc.save().roundedRect(tableX, y, usableWidth - 16, 21, 6).fill(C.blueSoft).restore();
        doc.font("Helvetica-Bold").fontSize(7.8).fillColor(C.ink);
        safeText("Categoría", tableX + 7, y + 7, { width: catW - 10 });
        safeText("Falla", tableX + catW + 7, y + 7, { width: itemW - 10 });
        safeText("Observación", tableX + catW + itemW + 7, y + 7, { width: obsW - 10 });
        doc.y = y + 23;
      };

      drawItemsHeader();

      for (const f of g.fallas) {
      ensureSpace(42);
      const cat = clean(f.Categoria || "Sin categoría");
      const item = clean(f.ItemNombre || "Sin ítem");
      const obs = clean(
        f.Observaciones ||
        f.observacion ||
        f.ObservacionApartado ||
        f.observacionApartado ||
        f.OBSERVACION_APARTADO ||
        "Sin observación"
      );

      const hCat = doc.heightOfString(cat, { width: catW - 10, font: "Helvetica-Bold", fontSize: 7.8 });
      const hItem = doc.heightOfString(item, { width: itemW - 10, font: "Helvetica-Bold", fontSize: 8.2 });
      const hObs = doc.heightOfString(obs, { width: obsW - 10, font: "Helvetica", fontSize: 8 });
      const rowH = Math.max(30, hCat, hItem, hObs) + 14;
      ensureSpace(rowH + 4);

      const y = doc.y;
      doc.save().roundedRect(tableX, y, usableWidth - 16, rowH, 7).fill(C.orangeSoft).restore();
      doc.save().rect(tableX, y, 4, rowH).fill(C.orange).restore();
      doc.font("Helvetica-Bold").fontSize(7.8).fillColor(C.orange);
      safeText(cat, tableX + 10, y + 8, { width: catW - 14 });
      doc.font("Helvetica-Bold").fontSize(8.2).fillColor(C.ink);
      safeText(item, tableX + catW + 7, y + 8, { width: itemW - 10 });
      doc.font("Helvetica").fontSize(8).fillColor(C.muted);
      safeText(obs, tableX + catW + itemW + 7, y + 8, { width: obsW - 10 });
        doc.y = y + rowH + 6;
      }
    }

    doc.y += 6;
    hr(doc.y, C.lineSoft);
    doc.y += 12;
  }

  drawHeader();
  drawSummaryTable();
  drawSectionTitle("Detalle de fallas encontradas");

  const grupos = groupFallasByChecklist(fallas, observacionesApartado);
  if (!grupos.length) {
    drawNoFallas();
  } else {
    for (const g of grupos) drawFallaCard(g);
  }

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const fy = doc.page.height - 30;
    doc.save().moveTo(page.left, fy - 8).lineTo(page.right, fy - 8).strokeColor(C.lineSoft).stroke().restore();
    doc.font("Helvetica").fontSize(7.5).fillColor(C.soft)
      .text(`Página ${i + 1} de ${range.count}`, page.left, fy, { width: usableWidth, align: "center" });
  }

  return pdfBufferFromDoc(doc);
}


function buildReporteEmailHtml({ req, resumen, fallas, observacionesApartado = [], fromStr, toStr, estacionLabel, turno, message }) {
  const appUrl = getAppUrl(req);
  const totalRegistros = resumen.reduce((acc, r) => acc + Number(r.TotalChecklists || 0), 0);
  const totalFallas = resumen.reduce((acc, r) => acc + Number(r.TotalFallas || 0), 0);
  const grupos = groupFallasByChecklist(fallas, observacionesApartado);

  const resumenRows = resumen.map((r) => `
    <tr>
      <td style="padding:8px;border:1px solid #e2e8f0"><b>${escapeHtml(r.EstacionNombre || "Sin estación")}</b></td>
      <td style="padding:8px;border:1px solid #e2e8f0;text-align:center">${Number(r.TotalChecklists || 0)}</td>
      <td style="padding:8px;border:1px solid #e2e8f0;text-align:center">${Number(r.TotalFallas || 0)}</td>
      <td style="padding:8px;border:1px solid #e2e8f0;text-align:center">${Math.round(Number(r.PromedioCalificacion || 0))}%</td>
    </tr>`).join("");

  const fallasHtml = grupos.length ? grupos.map((g) => {
    const url = `${appUrl}/?bitacora=${encodeURIComponent(g.ChecklistId)}`;
    const obsApartadoHtml = [...(g.observacionesApartado || new Map()).entries()].length
      ? `
        <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:10px;margin:10px 0">
          <div style="font-size:12px;font-weight:bold;color:#1d4ed8;margin-bottom:6px">Observaciones por apartado</div>
          ${[...(g.observacionesApartado || new Map()).entries()].map(([ap, obs]) => `
            <div style="background:#ffffff;border-left:4px solid #2563eb;border-radius:8px;padding:8px;margin-top:6px">
              <b style="color:#1e40af">${escapeHtml(ap)}</b><br>
              <span style="color:#334155">${escapeHtml((obs || []).join("\n"))}</span>
            </div>`).join("")}
        </div>`
      : "";

    const items = g.fallas.length
      ? g.fallas.map((f) => {
          const tieneObsGeneral = (g.observacionesApartado || new Map()).has(f.ApartadoObservacion || f.Apartado || f.Categoria);
          const obs = f.Observaciones || (tieneObsGeneral ? "Sin observación específica; revisar la observación general del apartado arriba." : "Sin observación");
          return `
            <li style="margin-bottom:8px">
              <b>${escapeHtml(f.Categoria || "Sin categoría")}:</b> ${escapeHtml(f.ItemNombre || "Sin ítem")}<br>
              <span style="color:#64748b">Obs: ${escapeHtml(obs)}</span>
            </li>`;
        }).join("")
      : `<li style="margin-bottom:8px;color:#166534;font-weight:bold">Sin fallas registradas. Se muestran las observaciones capturadas por apartado.</li>`;

    return `
      <div style="border:1px solid #e2e8f0;border-radius:12px;padding:12px;margin:12px 0;background:#ffffff">
        <div style="font-weight:bold;color:#0f172a">${escapeHtml(g.EstacionNombre)} | Bitácora #${escapeHtml(g.ChecklistId)}</div>
        <div style="font-size:12px;color:#64748b;margin-top:3px">${escapeHtml(fmtYMDToDMY(g.Fecha))} | Turno ${escapeHtml(g.Turno || "-")} | ${escapeHtml(g.ColaboradorNombre)} | Calificación ${escapeHtml(g.Calificacion ?? 0)}%</div>
        <p style="margin:10px 0">
          <a href="${escapeHtml(url)}" style="display:inline-block;background:#2563eb;color:white;padding:9px 12px;border-radius:9px;text-decoration:none;font-weight:bold">Ver bitácora</a>
        </p>
        ${obsApartadoHtml}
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


app.get("/api/reportes/pdf", async (req, res) => {
  try {
    const estacionFilter = parseEstacionIds(req.query);

    if (!estacionFilter.ok) {
      return res.status(400).json({ error: "estacionIds inválido" });
    }

    const estacionIds = estacionFilter.csv;
    const turno = String(req.query.turno || "").trim().toUpperCase();
    const fromStr = asYMDOrNull(req.query.from || req.query.desde);
    const toStr = asYMDOrNull(req.query.to || req.query.hasta);

    if (!fromStr) return res.status(400).json({ error: "from inválido (usa YYYY-MM-DD)" });
    if (!toStr) return res.status(400).json({ error: "to inválido (usa YYYY-MM-DD)" });

    const pool = await getPool();

    const { resumen, fallas, observacionesApartado } = await getReporteSemanalData({
      pool,
      estacionIds,
      fromStr,
      toStr,
    });

    let estacionLabel = "Todas";

    if (estacionFilter.ids.length) {
      const nombres = (resumen || [])
        .map((row) => row.EstacionNombre)
        .filter(Boolean);

      estacionLabel = nombres.length
        ? nombres.join(", ")
        : estacionFilter.ids.map((id) => `Estación ${id}`).join(", ");
    }

    const pdfBuffer = await crearPdfReporteChecklist({
      req,
      resumen,
      fallas,
      observacionesApartado,
      fromStr,
      toStr,
      estacionLabel,
      turno,
    });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="reporte_checklists_${fromStr}_a_${toStr}.pdf"`
    );

    return res.send(pdfBuffer);
  } catch (e) {
    console.error("GET /api/reportes/pdf ERROR:", e);
    return res.status(500).json({ error: String(e.message || e) });
  }
});

app.post("/api/reportes/enviar-correo", async (req, res) => {
  try {
    const body = req.body || {};

    /*
      OJO:
      - body.to normalmente se usa para correos destinatarios.
      - Para la fecha final usa mejor body.toDate, body.toFecha o body.hasta.
    */
   const rawTo = String(body.to || "").trim();
    const rawToEsFecha = !!asYMDOrNull(rawTo);

    const destinatariosRaw =
      body.emailTo ||
      body.destinatarios ||
      body.correos ||
      (!rawToEsFecha ? rawTo : "") ||
      "";

    const subject = String(body.subject || "Reporte de Checklists ARY").trim();

    const message = String(
      body.message || "Adjunto reporte PDF del rango seleccionado."
    ).trim();

    const estacionFilter = parseEstacionIds(body);

    if (!estacionFilter.ok) {
      return res.status(400).json({
        error: "estacionIds inválido",
      });
    }

    const estacionIds = estacionFilter.csv;
    const turno = String(body.turno || "").trim().toUpperCase();

    const fromStr = asYMDOrNull(body.from || body.desde);

    const toStr = asYMDOrNull(
      body.toDate ||
      body.toFecha ||
      body.hasta ||
      (rawToEsFecha ? rawTo : null)
    );

    if (!fromStr) {
      return res.status(400).json({
        error: "from inválido (usa YYYY-MM-DD)",
      });
    }

    if (!toStr) {
      return res.status(400).json({
        error: "toDate inválido (usa YYYY-MM-DD)",
      });
    }

    const parsed = parseEmailList(destinatariosRaw);

    if (!parsed.valid.length) {
      return res.status(400).json({
        error: "Escribe al menos un correo válido.",
      });
    }

    if (parsed.invalid.length) {
      return res.status(400).json({
        error: `Correos inválidos: ${parsed.invalid.join(", ")}`,
      });
    }

    if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
      return res.status(400).json({
        error: "SMTP no configurado en .env",
      });
    }

    const pool = await getPool();

    const { resumen, fallas, observacionesApartado } = await getReporteSemanalData({
      pool,
      estacionIds,
      fromStr,
      toStr,
    });

    let estacionLabel = "Todas";

    if (estacionFilter.ids.length) {
      const nombres = (resumen || [])
        .map((row) => row.EstacionNombre)
        .filter(Boolean);

      estacionLabel = nombres.length
        ? nombres.join(", ")
        : estacionFilter.ids.map((id) => `Estación ${id}`).join(", ");
    }

    const pdfBuffer = await crearPdfReporteChecklist({
      req,
      resumen,
      fallas,
      observacionesApartado,
      fromStr,
      toStr,
      estacionLabel,
      turno,
    });

    const html = buildReporteEmailHtml({
      req,
      resumen,
      fallas,
      observacionesApartado,
      fromStr,
      toStr,
      estacionLabel,
      turno,
      message,
    });

    const text =
      `Reporte de checklists\n` +
      `Rango: ${fmtYMDToDMY(fromStr)} a ${fmtYMDToDMY(toStr)}\n` +
      `Se adjunta PDF.\n`;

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

    return res.json({
      ok: true,
      message: "Correo enviado correctamente.",
      sentTo: parsed.valid,
    });
  } catch (e) {
    console.error("POST /api/reportes/enviar-correo ERROR:", e);

    return res.status(500).json({
      error: String(e.message || e),
    });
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
          i.ItemKey,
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

    if (!estacionId) {
      return res.status(400).json({ error: "Falta estacionId" });
    }

    if (!fecha) {
      return res.status(400).json({ error: "Falta fecha" });
    }

    if (!colaboradorNombre?.trim()) {
      return res.status(400).json({ error: "Falta colaboradorNombre" });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "Faltan items" });
    }

    const fechaYMD = asYMDOrNull(fecha);

    if (!fechaYMD) {
      return res.status(400).json({
        error: "Fecha inválida (usa YYYY-MM-DD)",
      });
    }

    // ✅ Siempre manda a DEFAULT_NOTIFY_EMAILS.
    // ✅ Si en pantalla escriben correos, también los agrega.
    let correosNotificacion = [];

    const correosDesdePantalla = String(notificaciones?.correos || "").trim();
    const correosDefault = String(process.env.DEFAULT_NOTIFY_EMAILS || "").trim();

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

      correosNotificacion = parsed.valid;
    }

    const sup = parseDataUrl(supervisorFirmaDataUrl);
    const enc = parseDataUrl(encargadoFirmaDataUrl);

    const ahora = new Date();

    const pool = await getPool();
    const tx = new sql.Transaction(pool);

    let checklistId = null;

    await tx.begin();

    try {
      const ins = await new sql.Request(tx)
        .input("EstacionId", sql.Int, Number(estacionId))
        .input("Fecha", sql.VarChar(10), fechaYMD)
        .input("Turno", sql.VarChar(3), String(turno || "MAT").trim().toUpperCase().slice(0, 3))
        .input("ColaboradorNombre", sql.NVarChar(240), colaboradorNombre.trim())
        .input("SupervisorNombre", sql.NVarChar(240), supervisorNombre?.trim() || null)
        .input("EncargadoNombre", sql.NVarChar(240), encargadoNombre?.trim() || null)
        .input("ObservacionesGenerales", sql.NVarChar(sql.MAX), observacionesGenerales || null)
        .input("Calificacion", sql.Int, Number.isFinite(Number(calificacion)) ? Number(calificacion) : 0)
        .input("SupervisorFirma", sql.VarBinary(sql.MAX), sup.buf)
        .input("SupervisorFirmaMime", sql.NVarChar(100), sup.mime)
        .input("SupervisorFirmadoEn", sql.DateTime2, sup.buf ? ahora : null)
        .input("EncargadoFirma", sql.VarBinary(sql.MAX), enc.buf)
        .input("EncargadoFirmaMime", sql.NVarChar(100), enc.mime)
        .input("EncargadoFirmadoEn", sql.DateTime2, enc.buf ? ahora : null)
        .query(`
          INSERT INTO dbo.Checklists(
            EstacionId, Fecha, Turno, ColaboradorNombre,
            SupervisorNombre, EncargadoNombre,
            ObservacionesGenerales, Calificacion,
            SupervisorFirma, SupervisorFirmaMime, SupervisorFirmadoEn,
            EncargadoFirma, EncargadoFirmaMime, EncargadoFirmadoEn
          )
          OUTPUT INSERTED.ChecklistId
          VALUES(
            @EstacionId, CONVERT(date, @Fecha, 23), @Turno, @ColaboradorNombre,
            @SupervisorNombre, @EncargadoNombre,
            @ObservacionesGenerales, @Calificacion,
            @SupervisorFirma, @SupervisorFirmaMime, @SupervisorFirmadoEn,
            @EncargadoFirma, @EncargadoFirmaMime, @EncargadoFirmadoEn
          );
        `);

      checklistId = ins.recordset?.[0]?.ChecklistId;

      if (!checklistId) {
        throw new Error("No se pudo obtener ChecklistId");
      }

      for (const it of items) {
        const definicionId = Number(it?.definicionId);

        if (!definicionId) continue;

        await new sql.Request(tx)
          .input("ChecklistId", sql.BigInt, String(checklistId))
          .input("DefinicionId", sql.Int, definicionId)
          .input("Cumple", sql.Bit, it?.cumple ? 1 : 0)
          .input("Observaciones", sql.NVarChar(1000), it?.observaciones || null)
          .query(`
            INSERT INTO dbo.ChecklistItems(
              ChecklistId, DefinicionId,
              Categoria, OrdenCategoria, OrdenItem, ItemKey, ItemNombre,
              Cumple, Observaciones
            )
            SELECT
              @ChecklistId, d.DefinicionId,
              d.Categoria, d.OrdenCategoria, d.OrdenItem, d.ItemKey, d.ItemNombre,
              @Cumple, @Observaciones
            FROM dbo.ChecklistDefiniciones d
            WHERE d.DefinicionId = @DefinicionId;
          `);
      }

      await tx.commit();
    } catch (txErr) {
      try {
        await tx.rollback();
      } catch (rollbackErr) {
        console.error("ROLLBACK ERROR:", rollbackErr);
      }

      throw txErr;
    }

    // ✅ Enviar correo después de guardar.
    // Si falla el correo, la bitácora queda guardada.
    let emailSent = false;
    let emailError = null;

    try {
      if (correosNotificacion.length) {
        const estacionQ = await pool
          .request()
          .input("EstacionId", sql.Int, Number(estacionId))
          .query(`
            SELECT TOP 1 Nombre
            FROM dbo.Estaciones
            WHERE EstacionId = @EstacionId
          `);

        const estacionNombre = estacionQ.recordset?.[0]?.Nombre || "";

        const mailResult = await enviarCorreoEvaluacionPromotores({
          req,
          correos: correosNotificacion,
          checklistId,
          colaboradorNombre: colaboradorNombre.trim(),
          fecha: fechaYMD,
          estacionNombre,
          turno: String(turno || "MAT").trim().toUpperCase().slice(0, 3),
          calificacion: Number.isFinite(Number(calificacion)) ? Number(calificacion) : 0,
        });

        emailSent = !!mailResult.sent;
      }
    } catch (mailErr) {
      console.error("EMAIL ERROR:", mailErr);

      emailError = String(mailErr.message || mailErr);
    }

    return res.status(201).json({
      checklistId,
      emailSent,
      emailError,
    });
  } catch (e) {
    console.error("POST /api/checklists ERROR:", e);

    return res.status(500).json({
      error: String(e.message || e),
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

app.get("/api/colaboradores", async (req, res) => {
  try {
    const q=String(req.query.q||"").trim().slice(0,200);
    if(!q)return res.json([]);
    const pool=await getPool();
    const result=await pool.request().input("q",sql.NVarChar(200),q).query(`
      SELECT DISTINCT TOP (30) LTRIM(RTRIM([COLABORADOR])) AS nombre
      FROM ary.Usuarios
      WHERE [COLABORADOR] IS NOT NULL AND LTRIM(RTRIM([COLABORADOR]))<>''
        AND [COLABORADOR] LIKE '%'+@q+'%'
      ORDER BY nombre
    `);
    res.json(result.recordset.map(row=>row.nombre));
  } catch(e){console.error("Colaboradores:",e.message);res.status(500).json({error:"No se pudo consultar colaboradores"});}
});

app.get("/api/bitacora", async (req, res) => {
  try {
    const colaborador = String(req.query.colaborador || "").trim();
    const estacion = String(req.query.estacion || "").trim();
    const estacionId = req.query.estacionId ? Number(req.query.estacionId) : null;
    const checklistIdRaw = String(req.query.checklistId || req.query.bitacoraId || req.query.bitacora || req.query.id || "").trim();
    const checklistId = checklistIdRaw && /^\d+$/.test(checklistIdRaw) ? Number(checklistIdRaw) : null;

    const desde = asYMDOrNull(req.query.desde || req.query.from);
    const hasta = asYMDOrNull(req.query.hasta || req.query.to);

    if (req.query.estacionId && !Number.isFinite(estacionId)) {
      return res.status(400).json({ error: "estacionId inválido" });
    }

    if (checklistIdRaw && !Number.isFinite(checklistId)) {
      return res.status(400).json({ error: "checklistId inválido" });
    }

    if ((req.query.desde || req.query.from) && !desde) {
      return res.status(400).json({ error: "desde inválido (usa YYYY-MM-DD)" });
    }

    if ((req.query.hasta || req.query.to) && !hasta) {
      return res.status(400).json({ error: "hasta inválido (usa YYYY-MM-DD)" });
    }

    const pool = await getPool();

    const result = await pool
      .request()
      .input("Colaborador", sql.NVarChar(200), colaborador || null)
      .input("Estacion", sql.NVarChar(200), estacion || null)
      .input("EstacionId", sql.Int, Number.isFinite(estacionId) ? estacionId : null)
      .input("ChecklistId", sql.Int, Number.isFinite(checklistId) ? checklistId : null)
      .input("Desde", sql.VarChar(10), desde)
      .input("Hasta", sql.VarChar(10), hasta)
      .query(`
        WITH Evaluaciones AS (
          SELECT
            [ID DE ESTACION] AS estacionId,
            [ID DE USUARIO] AS usuarioId,
            [SEMANA QUE INICIA] AS semana,
            MIN([ID DE DETALLE SEMANAL]) AS ChecklistId
          FROM ary.[DETALLE SEMANAL]
          GROUP BY [ID DE ESTACION], [ID DE USUARIO], [SEMANA QUE INICIA]
        )
        SELECT
          ev.ChecklistId AS checklistId,
          COALESCE(u.[COLABORADOR], u.[NOMBRE QUIEN APLICA], '') AS colaborador,
          COALESCE(e.[NOMBRE DE ESTACION], '') AS estacion,
          CONVERT(varchar(10), d.[SEMANA QUE INICIA], 23) AS fecha,
          COALESCE(u.[NOMBRE QUIEN APLICA], '') AS nombreAplica,

          d.[CATEGORIA] AS categoria,
          d.[ITEM] AS item,

          d.[LUNES] AS lunes,
          d.[MARTES] AS martes,
          d.[MIERCOLES] AS miercoles,
          d.[JUEVES] AS jueves,
          d.[VIERNES] AS viernes,
          d.[SABADO] AS sabado,
          d.[DOMINGO] AS domingo,

          d.[FECHA DE CREACION] AS created_at,

          COALESCE(obs.[OBSERVACION], '') AS observacionApartado
        FROM ary.[DETALLE SEMANAL] d
        LEFT JOIN ary.Estaciones e
          ON e.[ID DE ESTACION] = d.[ID DE ESTACION]
        LEFT JOIN ary.Usuarios u
          ON u.[ID DE USUARIO] = d.[ID DE USUARIO]
        INNER JOIN Evaluaciones ev
          ON ev.estacionId = d.[ID DE ESTACION]
         AND ev.usuarioId = d.[ID DE USUARIO]
         AND ev.semana = d.[SEMANA QUE INICIA]
        LEFT JOIN ary.OBSERVACIONES_APARTADO obs
          ON obs.[ID DE ESTACION] = d.[ID DE ESTACION]
         AND obs.[ID DE USUARIO] = d.[ID DE USUARIO]
         AND obs.[SEMANA QUE INICIA] = d.[SEMANA QUE INICIA]
         AND UPPER(LTRIM(RTRIM(obs.[APARTADO]))) = UPPER(LTRIM(RTRIM(d.[CATEGORIA])))
        WHERE 1 = 1
          AND (@EstacionId IS NULL OR d.[ID DE ESTACION] = @EstacionId)
          AND (@ChecklistId IS NULL OR ev.ChecklistId = @ChecklistId)
          AND (@Estacion IS NULL OR e.[NOMBRE DE ESTACION] = @Estacion)
          AND (
            @Colaborador IS NULL
            OR u.[COLABORADOR] LIKE '%' + @Colaborador + '%'
            OR u.[NOMBRE QUIEN APLICA] LIKE '%' + @Colaborador + '%'
          )
          AND (@Desde IS NULL OR d.[SEMANA QUE INICIA] >= CONVERT(date, @Desde, 23))
          AND (@Hasta IS NULL OR d.[SEMANA QUE INICIA] < CONVERT(date, @Hasta, 23))
        ORDER BY
          d.[FECHA DE CREACION] DESC,
          d.[SEMANA QUE INICIA] DESC,
          e.[NOMBRE DE ESTACION],
          u.[COLABORADOR],
          d.[CATEGORIA],
          d.[ITEM];
      `);

    return res.json(result.recordset || []);
  } catch (e) {
    console.error("GET /api/bitacora ERROR:", e);
    return res.status(500).json({ error: String(e.message || e) });
  }
});
function semanaIniciaLunes(ymd) {
  const [y, m, d] = String(ymd).split("-").map(Number);
  const fecha = new Date(Date.UTC(y, m - 1, d));

  const dia = fecha.getUTCDay(); // domingo=0, lunes=1
  const diff = dia === 0 ? -6 : 1 - dia;

  fecha.setUTCDate(fecha.getUTCDate() + diff);

  return fecha.toISOString().slice(0, 10);
}

async function esIdentity(tx, tabla, columna) {
  const q = await new sql.Request(tx)
    .input("Tabla", sql.NVarChar(200), tabla)
    .input("Columna", sql.NVarChar(200), columna)
    .query(`
      SELECT COLUMNPROPERTY(OBJECT_ID(@Tabla), @Columna, 'IsIdentity') AS isIdentity;
    `);

  return Number(q.recordset?.[0]?.isIdentity || 0) === 1;
}

app.post("/api/detalle-semanal", async (req, res) => {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);

  try {
    const body = req.body || {};

    const nombreAplica = String(body.nombreAplica || "").trim();
    const colaborador = String(body.colaborador || "").trim();
    const fecha = asYMDOrNull(body.fecha);
    const estacionId = Number(body.estacionId);

    const filas = Array.isArray(body.filas) ? body.filas : [];
    const observaciones =
      body.observaciones && typeof body.observaciones === "object"
        ? body.observaciones
        : {};

    if (!nombreAplica) {
      return res.status(400).json({ error: "Falta nombreAplica" });
    }

    if (!colaborador) {
      return res.status(400).json({ error: "Falta colaborador" });
    }

    if (!fecha) {
      return res.status(400).json({ error: "Fecha inválida, usa YYYY-MM-DD" });
    }

    if (!Number.isFinite(estacionId) || estacionId <= 0) {
      return res.status(400).json({ error: "estacionId inválido" });
    }

    if (!filas.length) {
      return res.status(400).json({ error: "No hay filas para guardar" });
    }

    const semanaQueInicia = semanaIniciaLunes(fecha);

    await tx.begin();

    const usuariosIdentity = await esIdentity(
      tx,
      "ary.Usuarios",
      "ID DE USUARIO"
    );

    const detalleIdentity = await esIdentity(
      tx,
      "ary.[DETALLE SEMANAL]",
      "ID DE DETALLE SEMANAL"
    );

    const obsIdentity = await esIdentity(
      tx,
      "ary.OBSERVACIONES_APARTADO",
      "ID OBSERVACION"
    );

    let usuarioId = null;

    const usuarioExistente = await new sql.Request(tx)
      .input("NombreAplica", sql.NVarChar(200), nombreAplica)
      .input("Colaborador", sql.NVarChar(200), colaborador)
      .input("Fecha", sql.VarChar(10), fecha)
      .input("EstacionId", sql.Int, estacionId)
      .query(`
        SELECT TOP 1
          [ID DE USUARIO] AS usuarioId
        FROM ary.Usuarios
        WHERE
          UPPER(LTRIM(RTRIM([NOMBRE QUIEN APLICA]))) = UPPER(LTRIM(RTRIM(@NombreAplica)))
          AND UPPER(LTRIM(RTRIM([COLABORADOR]))) = UPPER(LTRIM(RTRIM(@Colaborador)))
          AND [FECHA] = CONVERT(date, @Fecha, 23)
          AND ISNULL([ID DE ESTACION], 0) = @EstacionId
        ORDER BY [ID DE USUARIO] DESC;
      `);

    usuarioId = usuarioExistente.recordset?.[0]?.usuarioId || null;

    if (!usuarioId) {
      if (usuariosIdentity) {
        const nuevoUsuario = await new sql.Request(tx)
          .input("NombreAplica", sql.NVarChar(200), nombreAplica)
          .input("Colaborador", sql.NVarChar(200), colaborador)
          .input("Fecha", sql.VarChar(10), fecha)
          .input("EstacionId", sql.Int, estacionId)
          .query(`
            INSERT INTO ary.Usuarios (
              [NOMBRE QUIEN APLICA],
              [COLABORADOR],
              [FECHA],
              [ID DE ESTACION]
            )
            OUTPUT INSERTED.[ID DE USUARIO] AS usuarioId
            VALUES (
              @NombreAplica,
              @Colaborador,
              CONVERT(date, @Fecha, 23),
              @EstacionId
            );
          `);

        usuarioId = nuevoUsuario.recordset[0].usuarioId;
      } else {
        const nextUsuario = await new sql.Request(tx).query(`
          SELECT ISNULL(MAX([ID DE USUARIO]), 0) + 1 AS usuarioId
          FROM ary.Usuarios;
        `);

        usuarioId = nextUsuario.recordset[0].usuarioId;

        await new sql.Request(tx)
          .input("UsuarioId", sql.Int, usuarioId)
          .input("NombreAplica", sql.NVarChar(200), nombreAplica)
          .input("Colaborador", sql.NVarChar(200), colaborador)
          .input("Fecha", sql.VarChar(10), fecha)
          .input("EstacionId", sql.Int, estacionId)
          .query(`
            INSERT INTO ary.Usuarios (
              [ID DE USUARIO],
              [NOMBRE QUIEN APLICA],
              [COLABORADOR],
              [FECHA],
              [ID DE ESTACION]
            )
            VALUES (
              @UsuarioId,
              @NombreAplica,
              @Colaborador,
              CONVERT(date, @Fecha, 23),
              @EstacionId
            );
          `);
      }
    }

    // Borra datos anteriores de esa misma evaluación para no duplicar al volver a guardar.
    await new sql.Request(tx)
      .input("EstacionId", sql.Int, estacionId)
      .input("UsuarioId", sql.Int, usuarioId)
      .input("Semana", sql.VarChar(10), semanaQueInicia)
      .query(`
        DELETE FROM ary.[DETALLE SEMANAL]
        WHERE
          [ID DE ESTACION] = @EstacionId
          AND [ID DE USUARIO] = @UsuarioId
          AND [SEMANA QUE INICIA] = CONVERT(date, @Semana, 23);

        DELETE FROM ary.OBSERVACIONES_APARTADO
        WHERE
          [ID DE ESTACION] = @EstacionId
          AND [ID DE USUARIO] = @UsuarioId
          AND [SEMANA QUE INICIA] = CONVERT(date, @Semana, 23);
      `);

    let guardadas = 0;

    for (const fila of filas) {
      const categoria = String(fila.categoria || "").trim();
      const item = String(fila.item || "").trim();
      const dias = fila.dias || {};

      if (!categoria || !item) continue;

      const lunes = dias.lunes || null;
      const martes = dias.martes || null;
      const miercoles = dias.miercoles || null;
      const jueves = dias.jueves || null;
      const viernes = dias.viernes || null;
      const sabado = dias.sabado || null;
      const domingo = dias.domingo || null;

      if (detalleIdentity) {
        await new sql.Request(tx)
          .input("EstacionId", sql.Int, estacionId)
          .input("UsuarioId", sql.Int, usuarioId)
          .input("Semana", sql.VarChar(10), semanaQueInicia)
          .input("Categoria", sql.NVarChar(200), categoria)
          .input("Item", sql.NVarChar(500), item)
          .input("Lunes", sql.NVarChar(10), lunes)
          .input("Martes", sql.NVarChar(10), martes)
          .input("Miercoles", sql.NVarChar(10), miercoles)
          .input("Jueves", sql.NVarChar(10), jueves)
          .input("Viernes", sql.NVarChar(10), viernes)
          .input("Sabado", sql.NVarChar(10), sabado)
          .input("Domingo", sql.NVarChar(10), domingo)
          .query(`
            INSERT INTO ary.[DETALLE SEMANAL] (
              [ID DE ESTACION],
              [ID DE USUARIO],
              [SEMANA QUE INICIA],
              [CATEGORIA],
              [ITEM],
              [LUNES],
              [MARTES],
              [MIERCOLES],
              [JUEVES],
              [VIERNES],
              [SABADO],
              [DOMINGO]
            )
            VALUES (
              @EstacionId,
              @UsuarioId,
              CONVERT(date, @Semana, 23),
              @Categoria,
              @Item,
              @Lunes,
              @Martes,
              @Miercoles,
              @Jueves,
              @Viernes,
              @Sabado,
              @Domingo
            );
          `);
      } else {
        const nextDetalle = await new sql.Request(tx).query(`
          SELECT ISNULL(MAX([ID DE DETALLE SEMANAL]), 0) + 1 AS detalleId
          FROM ary.[DETALLE SEMANAL];
        `);

        await new sql.Request(tx)
          .input("DetalleId", sql.Int, nextDetalle.recordset[0].detalleId)
          .input("EstacionId", sql.Int, estacionId)
          .input("UsuarioId", sql.Int, usuarioId)
          .input("Semana", sql.VarChar(10), semanaQueInicia)
          .input("Categoria", sql.NVarChar(200), categoria)
          .input("Item", sql.NVarChar(500), item)
          .input("Lunes", sql.NVarChar(10), lunes)
          .input("Martes", sql.NVarChar(10), martes)
          .input("Miercoles", sql.NVarChar(10), miercoles)
          .input("Jueves", sql.NVarChar(10), jueves)
          .input("Viernes", sql.NVarChar(10), viernes)
          .input("Sabado", sql.NVarChar(10), sabado)
          .input("Domingo", sql.NVarChar(10), domingo)
          .query(`
            INSERT INTO ary.[DETALLE SEMANAL] (
              [ID DE DETALLE SEMANAL],
              [ID DE ESTACION],
              [ID DE USUARIO],
              [SEMANA QUE INICIA],
              [CATEGORIA],
              [ITEM],
              [LUNES],
              [MARTES],
              [MIERCOLES],
              [JUEVES],
              [VIERNES],
              [SABADO],
              [DOMINGO]
            )
            VALUES (
              @DetalleId,
              @EstacionId,
              @UsuarioId,
              CONVERT(date, @Semana, 23),
              @Categoria,
              @Item,
              @Lunes,
              @Martes,
              @Miercoles,
              @Jueves,
              @Viernes,
              @Sabado,
              @Domingo
            );
          `);
      }

      guardadas++;
    }

    let observacionesGuardadas = 0;

    for (const [apartadoRaw, observacionRaw] of Object.entries(observaciones)) {
      const apartado = String(apartadoRaw || "").trim();
      const observacion = String(observacionRaw || "").trim();

      if (!apartado || !observacion) continue;

      if (obsIdentity) {
        await new sql.Request(tx)
          .input("EstacionId", sql.Int, estacionId)
          .input("UsuarioId", sql.Int, usuarioId)
          .input("Semana", sql.VarChar(10), semanaQueInicia)
          .input("Apartado", sql.NVarChar(60), apartado)
          .input("Observacion", sql.NVarChar(2000), observacion)
          .query(`
            INSERT INTO ary.OBSERVACIONES_APARTADO (
              [ID DE ESTACION],
              [ID DE USUARIO],
              [SEMANA QUE INICIA],
              [APARTADO],
              [OBSERVACION]
            )
            VALUES (
              @EstacionId,
              @UsuarioId,
              CONVERT(date, @Semana, 23),
              @Apartado,
              @Observacion
            );
          `);
      } else {
        const nextObs = await new sql.Request(tx).query(`
          SELECT ISNULL(MAX([ID OBSERVACION]), 0) + 1 AS observacionId
          FROM ary.OBSERVACIONES_APARTADO;
        `);

        await new sql.Request(tx)
          .input("ObservacionId", sql.Int, nextObs.recordset[0].observacionId)
          .input("EstacionId", sql.Int, estacionId)
          .input("UsuarioId", sql.Int, usuarioId)
          .input("Semana", sql.VarChar(10), semanaQueInicia)
          .input("Apartado", sql.NVarChar(60), apartado)
          .input("Observacion", sql.NVarChar(2000), observacion)
          .query(`
            INSERT INTO ary.OBSERVACIONES_APARTADO (
              [ID OBSERVACION],
              [ID DE ESTACION],
              [ID DE USUARIO],
              [SEMANA QUE INICIA],
              [APARTADO],
              [OBSERVACION]
            )
            VALUES (
              @ObservacionId,
              @EstacionId,
              @UsuarioId,
              CONVERT(date, @Semana, 23),
              @Apartado,
              @Observacion
            );
          `);
      }

      observacionesGuardadas++;
    }

    await tx.commit();

    return res.json({
      ok: true,
      message: "Detalle semanal guardado correctamente.",
      usuarioId,
      estacionId,
      fecha,
      semanaQueInicia,
      filasGuardadas: guardadas,
      observacionesGuardadas,
    });
  } catch (e) {
    try {
      await tx.rollback();
    } catch {}

    console.error("POST /api/detalle-semanal ERROR:", e);

    return res.status(500).json({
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

const HOST = process.env.HOST || "0.0.0.0";

const server = app.listen(PORT, HOST, () => {
  console.log(`API lista en: http://${LAN_IP}:${PORT}`);
  console.log("Backend corriendo. No cierres esta ventana.");
});

server.on("error", (err) => {
  console.error("ERROR EN SERVIDOR:", err);
});

process.on("uncaughtException", (err) => {
  console.error("UNCAUGHT EXCEPTION:", err);
});

process.on("unhandledRejection", (err) => {
  console.error("UNHANDLED REJECTION:", err);
});

process.stdin.resume();