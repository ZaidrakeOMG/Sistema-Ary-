import sql from "mssql";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ✅ Cargar .env desde la raíz SIEMPRE (aunque db.js se importe antes que index.js)
dotenv.config({ path: path.resolve(__dirname, "../.env") });

function toBool(v, def = false) {
  if (v === undefined || v === null || v === "") return def;
  return ["1", "true", "yes", "y", "on"].includes(String(v).toLowerCase());
}

function required(name) {
  const v = process.env[name];
  if (!v || !String(v).trim()) {
    throw new Error(`Falta la variable ${name} en .env (raíz del proyecto).`);
  }
  return String(v).trim();
}

let pool = null;

export async function getPool() {
  if (pool) return pool;

  const config = {
    server: required("SQL_SERVER"),              // ✅ aquí estaba el problema
    user: required("SQL_USER"),
    password: required("SQL_PASSWORD"),
    database: required("SQL_DATABASE"),
    port: Number(process.env.SQL_PORT || 1433),
    options: {
      encrypt: toBool(process.env.SQL_ENCRYPT, false),
      trustServerCertificate: toBool(process.env.SQL_TRUST_CERT, true),
    },
    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 30000,
    },
  };

  pool = await sql.connect(config);
  return pool;
}

export { sql };