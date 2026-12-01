import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sql from "mssql";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, ".env"), quiet: true });

const sqlConfig = {
  user: process.env.SQL_USER,
  password: process.env.SQL_PASSWORD,
  server: process.env.SQL_SERVER,
  port: Number(process.env.SQL_PORT || 1433),
  database: process.env.SQL_DATABASE,
  options: {
    encrypt: String(process.env.SQL_ENCRYPT || "false").toLowerCase() === "true",
    trustServerCertificate: String(process.env.SQL_TRUST_CERT || "true").toLowerCase() === "true",
  },
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000,
  },
};

let poolPromise = null;

export async function getPool() {
  if (poolPromise) return poolPromise;

  poolPromise = new sql.ConnectionPool(sqlConfig)
    .connect()
    .then((pool) => {
      console.log("✅ Conectado a SQL Server");
      return pool;
    })
    .catch((err) => {
      poolPromise = null;
      console.error("❌ Error conectando a SQL Server:", err);
      throw err;
    });

  return poolPromise;
}

export { sql };
