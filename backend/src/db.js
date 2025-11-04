// backend/src/db.js
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const dbFile = path.resolve(__dirname, '../dev.sqlite3');

// Asegura carpeta y archivo
const parentDir = path.dirname(dbFile);
if (!fs.existsSync(parentDir)) fs.mkdirSync(parentDir, { recursive: true });
if (!fs.existsSync(dbFile)) fs.closeSync(fs.openSync(dbFile, 'w'));

const db = new sqlite3.Database(dbFile, sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE, (err) => {
  if (err) {
    console.error('Failed to open sqlite DB:', err);
    process.exit(1);
  } else {
    console.log('SQLite DB opened at', dbFile);
  }
});

// Inicializar tabla users si no existe (asegura defaults compatibles)
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT,
    apellido TEXT,
    email TEXT UNIQUE,
    password TEXT,
    telefono TEXT,
    direccion TEXT,
    rol TEXT,
    estado TEXT DEFAULT 'activo',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`, (err) => {
    if (err) console.error('Error creating users table:', err);
  });

  // Normalizar datos existentes: roles en minúsculas y sin espacios, estados por defecto donde falte
  // Esto solo afecta filas donde rol no sea null; es seguro y idempotente
  try {
    db.run(`UPDATE users SET rol = LOWER(TRIM(rol)) WHERE rol IS NOT NULL AND TRIM(rol) != LOWER(TRIM(rol))`);
    db.run(`UPDATE users SET estado = 'activo' WHERE estado IS NULL OR TRIM(estado) = ''`);
  } catch (e) {
    console.warn('Normalization queries failed (non-fatal):', e);
  }
});

module.exports = db;
