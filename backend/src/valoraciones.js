// backend/src/valoraciones.js
const express = require('express');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const jwt = require('jsonwebtoken');
const router = express.Router();

const dbFile = path.resolve(__dirname, '../dev.sqlite3');
const db = new sqlite3.Database(dbFile);
const SECRET = process.env.JWT_SECRET || 'dev-secret-please-change';

// Asegurar tabla valoraciones
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS valoraciones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    producto_id INTEGER,
    pedido_id INTEGER,
    usuario_id INTEGER,
    puntuacion INTEGER,
    comentario TEXT,
    fecha TEXT DEFAULT (datetime('now'))
  )`);
});

// Extrae usuario_id desde Authorization Bearer token si está presente y es válido
function extractUsuarioIdFromAuthHeader(req) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.replace(/^Bearer\s*/, '');
    if (!token) return null;
    const payload = jwt.verify(token, SECRET);
    if (payload && payload.id) return payload.id;
    return null;
  } catch (e) { return null; }
}

// POST /valoraciones
// Body: { producto_id, pedido_id?, puntuacion (1-5), comentario? }
router.post('/valoraciones', (req, res) => {
  try {
    const body = req.body || {};
    const producto_id = parseInt(body.producto_id);
    const pedido_id = body.pedido_id ? parseInt(body.pedido_id) : null;
    const puntuacion = parseInt(body.puntuacion);
    const comentario = (body.comentario || '').trim();

    if (!producto_id || !Number.isInteger(puntuacion) || puntuacion < 1 || puntuacion > 5) {
      return res.status(400).json({ message: 'producto_id y puntuacion(1-5) son requeridos' });
    }

    const usuario_id = extractUsuarioIdFromAuthHeader(req) || body.usuario_id || null;

    const stmt = db.prepare('INSERT INTO valoraciones (producto_id, pedido_id, usuario_id, puntuacion, comentario) VALUES (?, ?, ?, ?, ?)');
    stmt.run([producto_id, pedido_id, usuario_id, puntuacion, comentario], function(err) {
      if (err) {
        console.error('POST /valoraciones insert error', err);
        return res.status(500).json({ message: 'Error guardando valoración' });
      }
      db.get('SELECT * FROM valoraciones WHERE id = ?', [this.lastID], (e, row) => {
        if (e) { console.error('POST /valoraciones read error', e); return res.status(500).json({ message: 'Error leyendo valoración creada' }); }
        return res.status(201).json(row);
      });
    });
  } catch (e) {
    console.error('POST /valoraciones unexpected', e);
    return res.status(500).json({ message: 'Error inesperado' });
  }
});

// GET /valoraciones?producto_id=#
router.get('/valoraciones', (req, res) => {
  const producto_id = req.query.producto_id ? parseInt(req.query.producto_id) : null;
  if (!producto_id) return res.status(400).json({ message: 'producto_id query requerido' });
  db.all('SELECT * FROM valoraciones WHERE producto_id = ? ORDER BY fecha DESC', [producto_id], (err, rows) => {
    if (err) {
      console.error('GET /valoraciones error', err);
      return res.status(500).json({ message: 'Error DB' });
    }
    return res.json({ valoraciones: rows });
  });
});

module.exports = router;
