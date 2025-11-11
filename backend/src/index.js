// backend/src/index.js
/**
 * backend/src/index.js
 * Servidor principal (Auth + Users + optional routers)
 *
 * - Abre/crea dev.sqlite3 de forma robusta.
 * - Inicializa tabla users con columnas necesarias.
 * - Auth: register, login, refresh, logout.
 * - Monta router ./users si existe, si no expone endpoints /usuarios y /usuario/:id internamente.
 * - Endpoints protegidos por JWT y control de roles (admin / employee / empleado).
 */

const express = require('express');
const bodyParser = require('body-parser');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const SECRET = process.env.JWT_SECRET || 'dev-secret-please-change';
const REFRESH_SECRET = process.env.REFRESH_SECRET || 'dev-refresh-secret';
const VALID_ROLES = ['cliente', 'employee', 'admin', 'empleado'];

const app = express();
app.use(cors());
app.use(bodyParser.json());

// --- Configuración y apertura robusta del archivo SQLite ---
const dbFile = path.resolve(__dirname, '../dev.sqlite3');
console.log('Using sqlite file:', dbFile);

// Asegurar que la carpeta padre exista
const parentDir = path.dirname(dbFile);
if (!fs.existsSync(parentDir)) {
  try {
    fs.mkdirSync(parentDir, { recursive: true });
    console.log('Created parent directory for sqlite file:', parentDir);
  } catch (err) {
    console.error('Failed to create parent directory for sqlite file:', err);
    process.exit(1);
  }
}

// Asegurar que el archivo exista (crear vacío si no existe)
try {
  if (!fs.existsSync(dbFile)) {
    fs.closeSync(fs.openSync(dbFile, 'w'));
    console.log('Created new sqlite file at', dbFile);
  }
} catch (err) {
  console.error('Error creating sqlite file:', err);
  process.exit(1);
}

// Abrir DB con flags que permitan crear/leer/escribir
const db = new sqlite3.Database(dbFile, sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE, (err) => {
  if (err) {
    console.error('Failed to open sqlite DB:', err);
    process.exit(1);
  } else {
    console.log('SQLite DB opened successfully at', dbFile);
  }
});

// Asegurar tabla users con columnas compatibles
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
});

// --- Helpers tokens ---
function createAccessToken(payload) {
  return jwt.sign(payload, SECRET, { expiresIn: '15m' });
}
function createRefreshToken(payload) {
  return jwt.sign(payload, REFRESH_SECRET, { expiresIn: '7d' });
}

// Middleware helper para extraer token y verificar
function extractTokenFromHeader(req) {
  const authHeader = req.headers.authorization || '';
  return authHeader.replace(/^Bearer\s*/, '');
}

// Middleware simple para validar rol en registro
function validateRole(role) {
  return VALID_ROLES.includes(role);
}

// --- Auth routes ---

// Register
app.post('/auth/register', async (req, res) => {
  try {
    const { nombre, apellido, email, password, rol } = req.body;
    if (!email || !password) return res.status(400).json({ message: 'Email y password requeridos' });
    if (!rol) return res.status(400).json({ message: 'El campo rol es obligatorio' });
    if (!validateRole(rol)) return res.status(400).json({ message: `Rol inválido. Roles válidos: ${VALID_ROLES.join(', ')}` });

    db.get('SELECT id FROM users WHERE email = ?', [email], async (err, row) => {
      if (err) {
        console.error('DB error /auth/register', err);
        return res.status(500).json({ message: 'Error interno de base de datos' });
      }
      if (row) return res.status(409).json({ message: 'Email ya registrado' });

      const hashed = await bcrypt.hash(password, 10);
      const stmt = db.prepare('INSERT INTO users (nombre, apellido, email, password, rol, estado) VALUES (?, ?, ?, ?, ?, ?)');
      stmt.run(nombre || '', apellido || '', email, hashed, rol, 'activo', function (insertErr) {
        if (insertErr) {
          console.error('Insert user error', insertErr);
          return res.status(500).json({ message: 'No se pudo crear el usuario' });
        }
        const user = { id: this.lastID, nombre: nombre || '', email, rol };
        return res.status(201).json({ message: 'Usuario creado', usuario: user });
      });
    });
  } catch (e) {
    console.error('POST /auth/register error', e);
    return res.status(500).json({ message: 'Error inesperado' });
  }
});

// Login
app.post('/auth/login', (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: 'Email y password requeridos' });

    db.get('SELECT * FROM users WHERE email = ?', [email], async (err, row) => {
      if (err) { console.error('DB error /auth/login', err); return res.status(500).json({ message: 'Error interno de base de datos' }); }
      if (!row) return res.status(401).json({ message: 'Usuario o contraseña incorrectos' });

      const match = await bcrypt.compare(password, row.password || '');
      if (!match) return res.status(401).json({ message: 'Usuario o contraseña incorrectos' });

      const payload = { id: row.id, email: row.email, rol: row.rol };
      const access_token = createAccessToken(payload);
      const refresh_token = createRefreshToken({ id: row.id });

      return res.json({
        access_token,
        refresh_token,
        usuario: { id: row.id, nombre: row.nombre, apellido: row.apellido, email: row.email, rol: row.rol }
      });
    });
  } catch (e) {
    console.error('POST /auth/login error', e);
    return res.status(500).json({ message: 'Error inesperado' });
  }
});

// Refresh
app.post('/auth/refresh', (req, res) => {
  try {
    const token = extractTokenFromHeader(req);
    if (!token) return res.status(401).json({ message: 'No refresh token proporcionado' });

    try {
      const payload = jwt.verify(token, REFRESH_SECRET);
      db.get('SELECT id, email, rol, nombre, apellido FROM users WHERE id = ?', [payload.id], (err, row) => {
        if (err) { console.error('DB error /auth/refresh', err); return res.status(500).json({ message: 'Error interno de base de datos' }); }
        if (!row) return res.status(401).json({ message: 'Refresh token inválido: usuario no encontrado' });

        const newAccess = createAccessToken({ id: row.id, email: row.email, rol: row.rol });
        return res.json({ access_token: newAccess });
      });
    } catch (e) {
      return res.status(401).json({ message: 'Refresh token inválido o expirado' });
    }
  } catch (e) {
    console.error('POST /auth/refresh error', e);
    return res.status(500).json({ message: 'Error inesperado' });
  }
});

// Logout (dummy)
app.post('/auth/logout', (req, res) => {
  return res.json({ message: 'Logged out' });
});

// Protected example
app.get('/protected', (req, res) => {
  const token = extractTokenFromHeader(req);
  if (!token) return res.status(401).json({ message: 'No autorizado: token faltante' });
  try {
    const payload = jwt.verify(token, SECRET);
    return res.json({ message: 'Acceso permitido', usuario: payload });
  } catch (e) {
    return res.status(401).json({ message: 'Token inválido o expirado' });
  }
});

// --- Intenta montar routers externos si existen ---
function tryMount(name) {
  try {
    const router = require('./' + name);
    app.use('/', router);
    console.log(`${name} router mounted`);
  } catch (e) {
    console.log(`No ${name} router found or failed to mount:`, e.message || e);
  }
}

['products', 'pedidos', 'valoraciones', 'users'].forEach(tryMount);

// --- Si no hay router users externo, expone endpoints /usuarios y /usuario/:id internamente ---
const usersPath = path.resolve(__dirname, 'users.js');
if (!fs.existsSync(usersPath)) {
  console.log('No external users router found; mounting internal /usuarios endpoints');

  // Middleware JWT reuse
  function jwtMiddleware(req, res, next) {
    const token = extractTokenFromHeader(req);
    if (!token) return res.status(401).json({ message: 'Token faltante' });
    try {
      const payload = jwt.verify(token, SECRET);
      req.user = payload;
      next();
    } catch (e) {
      return res.status(401).json({ message: 'Token inválido o expirado' });
    }
  }

  function toInt(v, def) {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : def;
  }

  // Helper role check (allow empleado/admin)
  function roleAllowed(req, allowedRoles = []) {
    const userRole = (req.user && (req.user.rol || req.user.role)) || '';
    if (allowedRoles.includes(userRole) || userRole === 'admin') return true;
    return false;
  }

  // GET /usuarios -> lista paginada y filtrada (incluye filtro rol)
  app.get('/usuarios', jwtMiddleware, (req, res) => {
    // permitir solo empleado/admin
    if (!roleAllowed(req, ['employee', 'empleado'])) {
      return res.status(403).json({ message: 'No autorizado' });
    }

    // debug logs temporales
    try {
      console.log('[GET /usuarios] requester=', { id: req.user?.id, rol: req.user?.rol || req.user?.role });
      console.log('[GET /usuarios] query:', req.query);
    } catch (e) {}

    const page = Math.max(1, toInt(req.query.page, 1));
    const per_page = Math.max(1, Math.min(100, toInt(req.query.per_page, 10)));
    const nombre = req.query.nombre || '';
    const email = req.query.email || '';
    const estado = req.query.estado || '';
    const rolRaw = req.query.rol || '';

    let where = [];
    let params = [];

    if (nombre) {
      where.push('(nombre LIKE ? OR apellido LIKE ?)');
      params.push(`%${nombre}%`, `%${nombre}%`);
    }
    if (email) {
      where.push('email LIKE ?');
      params.push(`%${email}%`);
    }
    if (estado) {
      where.push('estado = ?');
      params.push(estado);
    }
    if (rolRaw) {
      // normalizar filtro rol y comparar con LOWER(TRIM(rol))
      const rol = String(rolRaw).trim().toLowerCase();
      where.push('LOWER(TRIM(rol)) = ?');
      params.push(rol);
    }

    const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
    try {
      console.log('[GET /usuarios] whereSql=', whereSql, 'params=', params);
    } catch (e) {}

    const countSql = `SELECT COUNT(1) AS total FROM users ${whereSql}`;
    db.get(countSql, params, (err, row) => {
      if (err) return res.status(500).json({ message: 'Error DB', raw: err });
      const total = row ? row.total : 0;
      const pages = Math.max(1, Math.ceil(total / per_page));
      const offset = (page - 1) * per_page;

      const dataSql = `SELECT id, nombre, apellido, email, telefono, direccion, rol, estado, created_at FROM users ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`;
      db.all(dataSql, [...params, per_page, offset], (err2, rows) => {
        if (err2) return res.status(500).json({ message: 'Error DB', raw: err2 });
        return res.json({ usuarios: rows || [], total, pages, page });
      });
    });
  });

  // GET /usuario/:id -> detalle (vista completa si owner/admin/empleado)
  app.get('/usuario/:id', jwtMiddleware, (req, res) => {
    const id = toInt(req.params.id, 0);
    db.get('SELECT id, nombre, apellido, email, telefono, direccion, rol, estado, created_at FROM users WHERE id = ?', [id], (err, row) => {
      if (err) return res.status(500).json({ message: 'Error DB', raw: err });
      if (!row) return res.status(404).json({ message: 'Usuario no encontrado' });

      const requester = req.user || {};
      const requesterId = requester.id;
      const requesterRole = requester.rol || requester.role || '';

      if (requesterId === row.id || requesterRole === 'admin' || requesterRole === 'employee' || requesterRole === 'empleado') {
        return res.json(row);
      } else {
        return res.json({ id: row.id, nombre: row.nombre, email: row.email });
      }
    });
  });

  // PUT /usuario/:id -> actualizar por owner o admin (rol solo admin)
  app.put('/usuario/:id', jwtMiddleware, (req, res) => {
    const id = toInt(req.params.id, 0);
    const requester = req.user || {};
    const requesterId = requester.id;
    const requesterRole = requester.rol || requester.role || '';

    if (requesterId !== id && requesterRole !== 'admin') {
      return res.status(403).json({ message: 'No autorizado' });
    }

    const allowed = ['nombre', 'apellido', 'telefono', 'email', 'direccion', 'estado'];
    if (requesterRole === 'admin') allowed.push('rol');

    const updates = [];
    const params = [];

    for (const k of allowed) {
      if (typeof req.body[k] !== 'undefined') {
        updates.push(`${k} = ?`);
        params.push(req.body[k]);
      }
    }

    if (!updates.length) return res.status(400).json({ message: 'No hay campos para actualizar' });
    params.push(id);

    const sql = `UPDATE users SET ${updates.join(', ')} WHERE id = ?`;
    db.run(sql, params, function (err) {
      if (err) {
        if (err.message && err.message.includes('UNIQUE')) {
          return res.status(409).json({ message: 'Email ya registrado' });
        }
        return res.status(500).json({ message: 'Error DB', raw: err });
      }
      db.get('SELECT id, nombre, apellido, email, telefono, direccion, rol, estado, created_at FROM users WHERE id = ?', [id], (err2, row) => {
        if (err2) return res.status(500).json({ message: 'Error DB', raw: err2 });
        return res.json(row);
      });
    });
  });

  // DELETE /usuario/:id -> eliminación lógica (estado = 'bloqueado'), solo admin/empleado
  app.delete('/usuario/:id', jwtMiddleware, (req, res) => {
    const id = toInt(req.params.id, 0);
    const requester = req.user || {};
    const requesterRole = requester.rol || requester.role || '';

    if (!(requesterRole === 'admin' || requesterRole === 'employee' || requesterRole === 'empleado')) {
      return res.status(403).json({ message: 'No autorizado' });
    }

    db.run('UPDATE users SET estado = ? WHERE id = ?', ['bloqueado', id], function (err) {
      if (err) return res.status(500).json({ message: 'Error DB', raw: err });
      return res.json({ message: 'Usuario bloqueado' });
    });
  });
} else {
  console.log('External users router present at', usersPath);
}

// Health check
app.get('/_health', (req, res) => {
  res.json({ ok: true, ts: new Date().toISOString() });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ message: 'Internal server error' });
});

// --- Iniciar servidor ---
const port = process.env.PORT || 5000;
app.listen(port, () => console.log('Server running on', port, 'JWT_SECRET=', process.env.JWT_SECRET || 'dev-secret-please-change'));

module.exports = app;
