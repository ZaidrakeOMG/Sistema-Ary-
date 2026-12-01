// backend/server.js
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || '0.0.0.0'; // escucha en todas las interfaces

// ---- Middlewares base ----
app.use(express.json());

// ---- CORS (Vite en :5173) ----
// Ajusta origins si usas otra IP/puerto para el front
const allowedOrigins = [
  'http://localhost:5173',
  'http://10.20.20.154:5173',
   'http://aryportal:5173',  
];
app.use(cors({
  origin: (origin, cb) => {
    // permite llamadas sin Origin (curl/Postman) y valida las que traen Origin
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    cb(new Error('CORS: origin no permitido -> ' + origin));
  },
  methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
}));

// Respuesta rápida a preflight (por si el navegador hace OPTIONS)
app.options('*', (req, res) => res.sendStatus(204));

// ---- Estaticos (opcional) ----
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
app.use(express.static(path.join(__dirname, 'public')));

// ---- Rutas API ----
import authRoutes from './routes/auth.js';
import appsRoutes from './routes/apps.js';

app.use('/api/auth', authRoutes);
app.use('/api', appsRoutes);

// ---- Healthcheck ----
app.get('/api/health', (req, res) => {
  res.json({ ok: true, host: HOST, port: PORT, time: new Date().toISOString() });
});

// ---- 404 controlado (opcional) ----
app.use((req, res) => res.status(404).json({ msg: 'Ruta no encontrada' }));

// ---- Error handler (para ver el error real) ----
app.use((err, req, res, next) => {
  console.error('❌ Middleware error:', err);
  res.status(500).json({ msg: 'Error del servidor', detail: process.env.NODE_ENV === 'development' ? String(err) : undefined });
});

// ---- Arranque ----
app.listen(PORT, HOST, () => {
  console.log(`✅ Backend corriendo en http://${HOST}:${PORT}`);
});
