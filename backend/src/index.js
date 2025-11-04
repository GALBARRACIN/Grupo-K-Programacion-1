// backend/src/index.js
const express = require('express');
const bodyParser = require('body-parser');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const path = require('path');

const SECRET = process.env.JWT_SECRET || 'dev-secret-please-change';
const REFRESH_SECRET = process.env.REFRESH_SECRET || 'dev-refresh-secret';

const VALID_ROLES = ['cliente', 'employee', 'admin'];

const app = express();
app.use(cors());
app.use(bodyParser.json());

const dbFile = path.resolve(__dirname, '../dev.sqlite3');
const db = new sqlite3.Database(dbFile);

// Crear tabla users si no existe
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT,
    email TEXT UNIQUE,
    password TEXT,
    rol TEXT
  )`);
});

// Helpers tokens
function createAccessToken(payload) {
  return jwt.sign(payload, SECRET, { expiresIn: '15m' });
}
function createRefreshToken(payload) {
  return jwt.sign(payload, REFRESH_SECRET, { expiresIn: '7d' });
}

// Middleware simple para validar rol en registro
function validateRole(role) {
  return VALID_ROLES.includes(role);
}

// Register
app.post('/auth/register', async (req, res) => {
  try {
    const { nombre, email, password, rol } = req.body;
    if (!email || !password) return res.status(400).json({ message: 'Email y password requeridos' });
    if (!rol) return res.status(400).json({ message: 'El campo rol es obligatorio' });
    if (!validateRole(rol)) return res.status(400).json({ message: `Rol inválido. Roles válidos: ${VALID_ROLES.join(', ')}` });

    // Verificar existencia
    db.get('SELECT id FROM users WHERE email = ?', [email], async (err, row) => {
      if (err) return res.status(500).json({ message: 'Error interno de base de datos' });
      if (row) return res.status(409).json({ message: 'Email ya registrado' });

      const hashed = await bcrypt.hash(password, 10);
      const stmt = db.prepare('INSERT INTO users (nombre, email, password, rol) VALUES (?, ?, ?, ?)');
      stmt.run(nombre || '', email, hashed, rol, function (insertErr) {
        if (insertErr) return res.status(500).json({ message: 'No se pudo crear el usuario' });
        const user = { id: this.lastID, nombre: nombre || '', email, rol };
        return res.status(201).json({ message: 'Usuario creado', usuario: user });
      });
    });
  } catch (e) {
    return res.status(500).json({ message: 'Error inesperado' });
  }
});

// Login
app.post('/auth/login', (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: 'Email y password requeridos' });

    db.get('SELECT * FROM users WHERE email = ?', [email], async (err, row) => {
      if (err) return res.status(500).json({ message: 'Error interno de base de datos' });
      if (!row) return res.status(401).json({ message: 'Usuario o contraseña incorrectos' });

      const match = await bcrypt.compare(password, row.password);
      if (!match) return res.status(401).json({ message: 'Usuario o contraseña incorrectos' });

      const payload = { id: row.id, email: row.email, rol: row.rol };
      const access_token = createAccessToken(payload);
      const refresh_token = createRefreshToken({ id: row.id });

      return res.json({
        access_token,
        refresh_token,
        usuario: { id: row.id, nombre: row.nombre, email: row.email, rol: row.rol }
      });
    });
  } catch (e) {
    return res.status(500).json({ message: 'Error inesperado' });
  }
});

// Refresh
app.post('/auth/refresh', (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.replace(/^Bearer\s*/, '');
    if (!token) return res.status(401).json({ message: 'No refresh token proporcionado' });

    try {
      const payload = jwt.verify(token, REFRESH_SECRET);
      db.get('SELECT id, email, rol, nombre FROM users WHERE id = ?', [payload.id], (err, row) => {
        if (err) return res.status(500).json({ message: 'Error interno de base de datos' });
        if (!row) return res.status(401).json({ message: 'Refresh token inválido: usuario no encontrado' });

        const newAccess = createAccessToken({ id: row.id, email: row.email, rol: row.rol });
        return res.json({ access_token: newAccess });
      });
    } catch (e) {
      return res.status(401).json({ message: 'Refresh token inválido o expirado' });
    }
  } catch (e) {
    return res.status(500).json({ message: 'Error inesperado' });
  }
});

// Logout (dummy)
app.post('/auth/logout', (req, res) => {
  return res.json({ message: 'Logged out' });
});

// Protected example
app.get('/protected', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace(/^Bearer\s*/, '');
  if (!token) return res.status(401).json({ message: 'No autorizado: token faltante' });
  try {
    const payload = jwt.verify(token, SECRET);
    return res.json({ message: 'Acceso permitido', usuario: payload });
  } catch (e) {
    return res.status(401).json({ message: 'Token inválido o expirado' });
  }
});

const port = process.env.PORT || 5000;
app.listen(port, () => console.log('Server running on', port));
