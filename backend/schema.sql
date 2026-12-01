PRAGMA journal_mode = WAL;


CREATE TABLE IF NOT EXISTS auditorias (
id INTEGER PRIMARY KEY AUTOINCREMENT,
estacion TEXT NOT NULL,
turno TEXT NOT NULL,
colaborador TEXT NOT NULL,
fecha TEXT NOT NULL, -- ISO 8601: YYYY-MM-DD
servicio_cliente_json TEXT NOT NULL, -- JSON con items y observaciones
presentacion_json TEXT NOT NULL,
area_trabajo_json TEXT NOT NULL,
created_at TEXT NOT NULL DEFAULT (datetime('now'))
);


-- Índices para búsquedas rápidas
CREATE INDEX IF NOT EXISTS idx_auditorias_fecha ON auditorias(fecha);
CREATE INDEX IF NOT EXISTS idx_auditorias_colaborador ON auditorias(colaborador);