// backend/db.js
import sql from 'mssql';
import dotenv from 'dotenv';
dotenv.config();

const config = {
  server: process.env.SQL_SERVER,                   // 10.20.20.155
  port: parseInt(process.env.SQL_PORT || '1433', 10),
  user: process.env.SQL_USER,                       // sa
  password: process.env.SQL_PASSWORD,               // Ary2903*
  database: process.env.SQL_DATABASE,               // ary_portal
  options: {
    encrypt: false,               // true si usas SSL (Azure, etc.)
    trustServerCertificate: true  // útil en on-prem / local
  },
  // opcional: tiempos para evitar esperas eternas
  connectionTimeout: 15000,
  requestTimeout: 15000,
};

export const pool = new sql.ConnectionPool(config);

export const poolConnect = pool.connect()
  .then(p => {
    console.log('✅ Conectado a SQL Server', `${config.server}:${config.port}`, 'DB:', config.database);
    return p;
  })
  .catch(err => {
    console.error('❌ Error conectando a SQL Server:', err.code, err.message);
    throw err;
  });

export { sql };
