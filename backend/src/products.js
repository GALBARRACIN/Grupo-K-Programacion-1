// backend/src/products.js
/**
 * Router de Productos para integrarlo en backend/src/index.js
 * - Usa el mismo archivo SQLite que el servicio de auth (../dev.sqlite3)
 * - Protecciones con JWT (misma SECRET que usa auth)
 * - Middlewares: verifyToken, roleRequired
 * - Rutas:
 *    GET  /productos            -> listar (paginación + filtros q, categoria, min_cantidad)
 *    POST /productos            -> crear (admin | employee)
 *    GET  /producto/:id         -> detalle (requiere token)
 *    PUT  /producto/:id         -> actualizar (admin | employee)
 *    DELETE /producto/:id       -> eliminación lógica (admin | employee)
 *    GET  /productos/categorias -> listar categorías existentes
 *
 * Integración en index.js:
 *   const productsRouter = require('./products');
 *   app.use('/', productsRouter);
 */

const express = require('express');
const router = express.Router();
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const jwt = require('jsonwebtoken');

const SECRET = process.env.JWT_SECRET || 'dev-secret-please-change';

// DB: mismo archivo que usa auth (../dev.sqlite3)
const dbFile = path.resolve(__dirname, '../dev.sqlite3');
const db = new sqlite3.Database(dbFile);

// Inicializar tabla products si no existe
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    descripcion TEXT,
    precio REAL NOT NULL DEFAULT 0,
    categoria TEXT,
    imagen TEXT,
    cantidad REAL DEFAULT 0,
    unidad TEXT DEFAULT 'unidad',
    estado TEXT DEFAULT 'activo',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`);
});

// Middleware: verificar token de acceso
function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace(/^Bearer\s*/, '').trim();
  if (!token) return res.status(401).json({ message: 'No autorizado: token faltante' });
  try {
    const payload = jwt.verify(token, SECRET);
    req.user = payload; // { id, email, rol, ... }
    return next();
  } catch (e) {
    return res.status(401).json({ message: 'Token inválido o expirado' });
  }
}

// Middleware: comprobar rol
function roleRequired(roles = []) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'No autorizado' });
    if (!roles.includes(req.user.rol)) return res.status(403).json({ message: 'Forbidden: rol insuficiente' });
    return next();
  };
}

// Helper para sanitizar números
function toNumber(value, fallback = null) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * GET /productos
 * Query params: page, per_page, q, categoria, min_cantidad, sortby
 */
router.get('/productos', (req, res) => {
  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const per_page = Math.max(parseInt(req.query.per_page) || 10, 1);
  const q = req.query.q || null;
  const categoria = req.query.categoria || null;
  const minCantidadRaw = req.query.min_cantidad;
  const sortby = (req.query.sortby || 'asc').toLowerCase();

  const whereParts = ["estado != 'inactivo'"];
  const params = [];

  if (q) {
    whereParts.push('(LOWER(nombre) LIKE LOWER(?) OR LOWER(descripcion) LIKE LOWER(?))');
    params.push(`%${q}%`, `%${q}%`);
  }

  if (categoria) {
    whereParts.push('categoria LIKE ?');
    params.push(`%${categoria}%`);
  }

  const minCantidad = (typeof minCantidadRaw !== 'undefined' && minCantidadRaw !== null && minCantidadRaw !== '') ? toNumber(minCantidadRaw, null) : null;
  if (minCantidad !== null) {
    whereParts.push('cantidad >= ?');
    params.push(minCantidad);
  }

  const where = whereParts.length ? ('WHERE ' + whereParts.join(' AND ')) : '';
  const order = (sortby === 'desc') ? 'ORDER BY nombre DESC' : 'ORDER BY nombre ASC';
  const offset = (page - 1) * per_page;

  const countSql = `SELECT COUNT(*) as total FROM products ${where}`;
  db.get(countSql, params, (err, row) => {
    if (err) return res.status(500).json({ message: 'Error DB count', detail: err.message });
    const total = row ? row.total : 0;
    const pages = total > 0 ? Math.ceil(total / per_page) : 0;

    const sql = `SELECT id, nombre, descripcion, precio, categoria, imagen, cantidad, unidad, estado, created_at, updated_at FROM products ${where} ${order} LIMIT ? OFFSET ?`;
    const finalParams = params.concat([per_page, offset]);
    db.all(sql, finalParams, (err2, rows) => {
      if (err2) return res.status(500).json({ message: 'Error DB list', detail: err2.message });
      return res.json({
        productos: rows,
        total,
        pages,
        page
      });
    });
  });
});

/**
 * GET /producto/:id
 * Requiere token (detalle protegido)
 */
router.get('/producto/:id', verifyToken, (req, res) => {
  const id = parseInt(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ message: 'ID inválido' });

  db.get('SELECT id, nombre, descripcion, precio, categoria, imagen, cantidad, unidad, estado, created_at, updated_at FROM products WHERE id = ?', [id], (err, row) => {
    if (err) return res.status(500).json({ message: 'Error DB', detail: err.message });
    if (!row || row.estado === 'inactivo') return res.status(404).json({ message: 'Producto no encontrado' });
    return res.json(row);
  });
});

/**
 * POST /productos
 * Crear producto (admin | employee)
 */
router.post('/productos', verifyToken, roleRequired(['admin', 'employee']), (req, res) => {
  const data = req.body || {};
  const required = ['nombre', 'precio'];
  const missing = required.filter(f => !Object.prototype.hasOwnProperty.call(data, f) || data[f] === null || data[f] === '');

  if (missing.length) return res.status(400).json({ message: `Faltan campos: ${missing.join(', ')}` });

  const precio = toNumber(data.precio);
  if (precio === null) return res.status(400).json({ message: 'El campo precio debe ser numérico' });
  if (precio <= 0) return res.status(400).json({ message: 'El precio debe ser mayor a 0' });

  const nombre = String(data.nombre).trim();
  const descripcion = data.descripcion ? String(data.descripcion) : null;
  const categoria = data.categoria ? String(data.categoria) : null;
  const imagen = data.imagen ? String(data.imagen) : null;
  const cantidad = (typeof data.cantidad !== 'undefined' && data.cantidad !== null) ? toNumber(data.cantidad, 0) : 0;
  const unidad = data.unidad ? String(data.unidad) : 'unidad';
  const estado = data.estado ? String(data.estado) : 'activo';

  const stmt = db.prepare(`INSERT INTO products (nombre, descripcion, precio, categoria, imagen, cantidad, unidad, estado, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`);
  stmt.run([nombre, descripcion, precio, categoria, imagen, cantidad, unidad, estado], function (err) {
    if (err) return res.status(500).json({ message: 'Error DB insert', detail: err.message });
    db.get('SELECT id, nombre, descripcion, precio, categoria, imagen, cantidad, unidad, estado, created_at, updated_at FROM products WHERE id = ?', [this.lastID], (err2, row) => {
      if (err2) return res.status(500).json({ message: 'Error DB after insert', detail: err2.message });
      return res.status(201).json(row);
    });
  });
});

/**
 * PUT /producto/:id
 * Actualizar producto (admin | employee)
 */
router.put('/producto/:id', verifyToken, roleRequired(['admin', 'employee']), (req, res) => {
  const id = parseInt(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ message: 'ID inválido' });

  const data = req.body || {};

  db.get('SELECT * FROM products WHERE id = ?', [id], (err, row) => {
    if (err) return res.status(500).json({ message: 'Error DB', detail: err.message });
    if (!row) return res.status(404).json({ message: 'Producto no encontrado' });

    // Validaciones
    if (Object.prototype.hasOwnProperty.call(data, 'precio') && data.precio !== null) {
      const precio = toNumber(data.precio);
      if (precio === null) return res.status(400).json({ message: 'El campo precio debe ser numérico' });
      if (precio <= 0) return res.status(400).json({ message: 'El precio debe ser mayor a 0' });
      row.precio = precio;
    }

    if (Object.prototype.hasOwnProperty.call(data, 'cantidad') && data.cantidad !== null) {
      const cantidad = toNumber(data.cantidad, null);
      if (cantidad === null) return res.status(400).json({ message: 'El campo cantidad debe ser numérico' });
      if (cantidad < 0) return res.status(400).json({ message: 'La cantidad no puede ser negativa' });
      row.cantidad = cantidad;
    }

    const allowed = ['nombre', 'descripcion', 'categoria', 'imagen', 'unidad', 'estado'];
    allowed.forEach(k => {
      if (Object.prototype.hasOwnProperty.call(data, k)) row[k] = data[k];
    });

    const sql = `UPDATE products SET nombre = ?, descripcion = ?, precio = ?, categoria = ?, imagen = ?, cantidad = ?, unidad = ?, estado = ?, updated_at = datetime('now') WHERE id = ?`;
    db.run(sql, [row.nombre, row.descripcion, row.precio, row.categoria, row.imagen, row.cantidad, row.unidad, row.estado, id], function (err2) {
      if (err2) return res.status(500).json({ message: 'Error DB update', detail: err2.message });
      db.get('SELECT id, nombre, descripcion, precio, categoria, imagen, cantidad, unidad, estado, created_at, updated_at FROM products WHERE id = ?', [id], (err3, updated) => {
        if (err3) return res.status(500).json({ message: 'Error DB after update', detail: err3.message });
        return res.json(updated);
      });
    });
  });
});

/**
 * DELETE /producto/:id
 * Eliminación lógica (admin | employee) -> marca estado = 'inactivo'
 */
router.delete('/producto/:id', verifyToken, roleRequired(['admin', 'employee']), (req, res) => {
  const id = parseInt(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ message: 'ID inválido' });

  db.get('SELECT id, nombre, estado FROM products WHERE id = ?', [id], (err, row) => {
    if (err) return res.status(500).json({ message: 'Error DB', detail: err.message });
    if (!row) return res.status(404).json({ message: 'Producto no encontrado' });
    if (row.estado === 'inactivo') return res.status(400).json({ message: 'Producto ya inactivo' });

    db.run('UPDATE products SET estado = ?, updated_at = datetime(\'now\') WHERE id = ?', ['inactivo', id], function (err2) {
      if (err2) return res.status(500).json({ message: 'Error DB delete', detail: err2.message });
      return res.json({ message: 'Producto marcado como inactivo' });
    });
  });
});

/**
 * GET /productos/categorias
 * Devuelve las categorías distintas almacenadas en products.categoria
 */
router.get('/productos/categorias', (req, res) => {
  db.all('SELECT DISTINCT categoria FROM products WHERE categoria IS NOT NULL AND categoria != ""', [], (err, rows) => {
    if (err) return res.status(500).json({ message: 'Error DB', detail: err.message });
    const categorias = rows.map(r => r.categoria).filter(Boolean);
    return res.json(categorias);
  });
});

module.exports = router;
