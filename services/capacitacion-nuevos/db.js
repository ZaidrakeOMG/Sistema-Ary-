// db.js
require('dotenv').config();
const mssql = require('mssql');

const sqlConfig = {
  user: process.env.SQL_USER,
  password: process.env.SQL_PASSWORD,
  server: process.env.SQL_SERVER,
  port: Number(process.env.SQL_PORT || 1433),
  database: process.env.SQL_DATABASE,           // ← usa el valor con espacio
  options: { encrypt: String(process.env.SQL_ENCRYPT || 'false').toLowerCase() === 'true', trustServerCertificate: String(process.env.SQL_TRUST_CERT || 'true').toLowerCase() === 'true' },
  pool: { max: 10, min: 0, idleTimeoutMillis: 30000 }
};

let pool;
async function getPool() {
  if (pool) return pool;
  pool = await mssql.connect(sqlConfig);
  return pool;
}

module.exports = { mssql, getPool };
