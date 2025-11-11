// backend/src/stock.js
/**
 * Router de Stock para integrarlo en backend/src/index.js
 * - Usa el mismo archivo SQLite que el servicio de auth (../dev.sqlite3)
 * - Protecciones con JWT (misma SECRET que usa auth)
 * - Middlewares: verifyToken, roleRequired
 * - Rutas principales:
 *    GET  /stock                 -> listar (paginación + filtros q, categoria, min_cantidad)
 *    GET  /stock/:id             -> detalle (requiere token)
 *    POST /stock                 -> crear (admin)
 *    PUT  /stock/:id             -> actualizar completo (admin)
 *    PATCH /stock/:id/ajustar    -> ajustar cantidad (admin | employee)
 *    DELETE /stock/:id           -> eliminación lógica (admin)
 *
 * Comportamiento adicional:
 * - Si existe tabla stock_items se usa para operaciones.
 * - Si no existe stock_items, GET /stock hará fallback a tabla products para que la vista de empleados
 *   vea el mismo stock que usa "gestión de menú" (products).
 *
 * Integración en index.js:
 *   const stockRouter = require('./stock');
 *   app.use('/', stockRouter);
 *
 * Al hacer require('./stock') se mostrará "Stock router mounted" en la consola.
 */

const express = require('express');
const router = express.Router();
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const jwt = require('jsonwebtoken');

const SECRET = process.env.JWT_SECRET || 'dev-secret-please-change';

// Log para comprobar que el router se cargó (se verá al require('./stock') en index.js)
console.log('Stock router mounted');

const dbFile = path.resolve(__dirname, '../dev.sqlite3');
const db = new sqlite3.Database(dbFile);

// Intentar crear tabla stock_items si no existe (no sobreescribe si ya hay)
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS stock_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    descripcion TEXT,
    cantidad REAL DEFAULT 0,
    unidad TEXT DEFAULT 'unidad',
    categoria TEXT,
    estado TEXT DEFAULT 'activo',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`);
});

// Middlewares
function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace(/^Bearer\s*/, '').trim();
  if (!token) return res.status(401).json({ message: 'No autorizado: token faltante' });
  try {
    const payload = jwt.verify(token, SECRET);
    req.user = payload;
    return next();
  } catch (e) {
    return res.status(401).json({ message: 'Token inválido o expirado' });
  }
}

function roleRequired(roles = []) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'No autorizado' });
    if (!roles.includes(req.user.rol)) return res.status(403).json({ message: 'Forbidden: rol insuficiente' });
    return next();
  };
}

function toNumber(value, fallback = null) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

// Helper: comprobar si existe tabla stock_items con columnas esperadas
function stockTableExists() {
  return new Promise((resolve) => {
    db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='stock_items'", [], (err, row) => {
      if (err) return resolve(false);
      resolve(!!row);
    });
  });
}

/**
 * Map row from products -> stock item shape
 */
function productRowToStock(row) {
  return {
    id: row.id,
    nombre: row.nombre,
    descripcion: row.descripcion || '',
    cantidad: typeof row.cantidad === 'number' ? row.cantidad : (row.cantidad ? Number(row.cantidad) : 0),
    unidad: row.unidad || 'unidad',
    categoria: row.categoria || '',
    estado: row.estado || 'activo',
    imagen: row.imagen || null,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

/**
 * GET /stock
 * Si existe tabla stock_items la usa; si no, hace fallback a tabla products
 * Query params: page, per_page, q, categoria, min_cantidad
 */
router.get('/stock', async (req, res) => {
  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const per_page = Math.max(parseInt(req.query.per_page) || 20, 1);
  const q = req.query.q || null;
  const categoria = req.query.categoria || null;
  const minCantidadRaw = req.query.min_cantidad;

  const minCantidad = (typeof minCantidadRaw !== 'undefined' && minCantidadRaw !== null && minCantidadRaw !== '') ? toNumber(minCantidadRaw, null) : null;

  const useStockTable = await stockTableExists();

  if (!useStockTable) {
    // Fallback a products table (misma estructura parcialmente)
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
    if (minCantidad !== null) {
      whereParts.push('cantidad >= ?');
      params.push(minCantidad);
    }

    const where = whereParts.length ? ('WHERE ' + whereParts.join(' AND ')) : '';
    const offset = (page - 1) * per_page;

    const countSql = `SELECT COUNT(*) as total FROM products ${where}`;
    db.get(countSql, params, (err, row) => {
      if (err) {
        console.error('Error DB count products fallback stock:', err);
        return res.status(500).json({ message: 'Error DB count', detail: err.message });
      }
      const total = row ? row.total : 0;
      const pages = total > 0 ? Math.ceil(total / per_page) : 0;

      const sql = `SELECT id, nombre, descripcion, precio, categoria, imagen, cantidad, unidad, estado, created_at, updated_at FROM products ${where} ORDER BY nombre ASC LIMIT ? OFFSET ?`;
      const finalParams = params.concat([per_page, offset]);
      db.all(sql, finalParams, (err2, rows) => {
        if (err2) {
          console.error('Error DB list products fallback stock:', err2);
          return res.status(500).json({ message: 'Error DB list', detail: err2.message });
        }
        const items = (rows || []).map(productRowToStock);
        return res.json({ items, total, pages, page });
      });
    });

    return;
  }

  // Usar tabla stock_items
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
  if (minCantidad !== null) {
    whereParts.push('cantidad >= ?');
    params.push(minCantidad);
  }

  const where = whereParts.length ? ('WHERE ' + whereParts.join(' AND ')) : '';
  const offset = (page - 1) * per_page;

  const countSql = `SELECT COUNT(*) as total FROM stock_items ${where}`;
  db.get(countSql, params, (err, row) => {
    if (err) {
      console.error('Error DB count stock_items:', err);
      return res.status(500).json({ message: 'Error DB count', detail: err.message });
    }
    const total = row ? row.total : 0;
    const pages = total > 0 ? Math.ceil(total / per_page) : 0;

    const sql = `SELECT id, nombre, descripcion, cantidad, unidad, categoria, estado, created_at, updated_at FROM stock_items ${where} ORDER BY nombre ASC LIMIT ? OFFSET ?`;
    const finalParams = params.concat([per_page, offset]);
    db.all(sql, finalParams, (err2, rows) => {
      if (err2) {
        console.error('Error DB list stock_items:', err2);
        return res.status(500).json({ message: 'Error DB list', detail: err2.message });
      }
      return res.json({ items: rows, total, pages, page });
    });
  });
});

/**
 * GET /stock/:id
 * Requiere token. Busca en stock_items primero, luego en products si no existe stock_items.
 */
router.get('/stock/:id', verifyToken, (req, res) => {
  const id = parseInt(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ message: 'ID inválido' });

  db.get('SELECT name FROM sqlite_master WHERE type="table" AND name="stock_items"', [], (err, row) => {
    if (err) {
      console.error('Error comprobando tabla stock_items:', err);
      return res.status(500).json({ message: 'Error DB', detail: err.message });
    }
    if (row) {
      db.get('SELECT id, nombre, descripcion, cantidad, unidad, categoria, estado, created_at, updated_at FROM stock_items WHERE id = ?', [id], (err2, r) => {
        if (err2) {
          console.error('Error DB get stock item:', err2);
          return res.status(500).json({ message: 'Error DB', detail: err2.message });
        }
        if (!r || r.estado === 'inactivo') return res.status(404).json({ message: 'Insumo no encontrado' });
        return res.json(r);
      });
      return;
    }

    // fallback products
    db.get('SELECT id, nombre, descripcion, precio, categoria, imagen, cantidad, unidad, estado, created_at, updated_at FROM products WHERE id = ?', [id], (err3, r2) => {
      if (err3) {
        console.error('Error DB get product fallback stock:', err3);
        return res.status(500).json({ message: 'Error DB', detail: err3.message });
      }
      if (!r2 || r2.estado === 'inactivo') return res.status(404).json({ message: 'Producto no encontrado' });
      return res.json(productRowToStock(r2));
    });
  });
});

/**
 * POST /stock
 * Crear item (admin) -> escribe en stock_items. Si no existe tabla, la crea arriba.
 */
router.post('/stock', verifyToken, roleRequired(['admin']), (req, res) => {
  const data = req.body || {};
  if (!data.nombre) return res.status(400).json({ message: 'Falta nombre' });

  const nombre = String(data.nombre);
  const descripcion = data.descripcion ? String(data.descripcion) : null;
  const cantidad = (typeof data.cantidad !== 'undefined' && data.cantidad !== null) ? toNumber(data.cantidad, 0) : 0;
  const unidad = data.unidad ? String(data.unidad) : 'unidad';
  const categoria = data.categoria ? String(data.categoria) : null;

  const stmt = db.prepare(`INSERT INTO stock_items (nombre, descripcion, cantidad, unidad, categoria, estado, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'activo', datetime('now'), datetime('now'))`);
  stmt.run([nombre, descripcion, cantidad, unidad, categoria], function (err) {
    if (err) {
      console.error('Error DB insert stock:', err);
      return res.status(500).json({ message: 'Error DB insert', detail: err.message });
    }
    db.get('SELECT id, nombre, descripcion, cantidad, unidad, categoria, estado, created_at, updated_at FROM stock_items WHERE id = ?', [this.lastID], (err2, row) => {
      if (err2) {
        console.error('Error DB after insert stock:', err2);
        return res.status(500).json({ message: 'Error DB after insert', detail: err2.message });
      }
      return res.status(201).json(row);
    });
  });
});

/**
 * PUT /stock/:id
 * Actualizar completo (admin) en stock_items
 */
router.put('/stock/:id', verifyToken, roleRequired(['admin']), (req, res) => {
  const id = parseInt(req.params.id);
  const data = req.body || {};
  if (!Number.isInteger(id)) return res.status(400).json({ message: 'ID inválido' });

  db.get('SELECT * FROM stock_items WHERE id = ?', [id], (err, row) => {
    if (err) {
      console.error('Error DB get stock for update:', err);
      return res.status(500).json({ message: 'Error DB', detail: err.message });
    }
    if (!row) return res.status(404).json({ message: 'Insumo no encontrado' });

    const nombre = (typeof data.nombre !== 'undefined') ? String(data.nombre) : row.nombre;
    const descripcion = (typeof data.descripcion !== 'undefined') ? data.descripcion : row.descripcion;
    const categoria = (typeof data.categoria !== 'undefined') ? data.categoria : row.categoria;
    const unidad = (typeof data.unidad !== 'undefined') ? data.unidad : row.unidad;
    const cantidad = (typeof data.cantidad !== 'undefined' && data.cantidad !== null) ? toNumber(data.cantidad, row.cantidad) : row.cantidad;

    if (cantidad === null || cantidad < 0) return res.status(400).json({ message: 'Cantidad inválida' });

    const sql = `UPDATE stock_items SET nombre = ?, descripcion = ?, cantidad = ?, unidad = ?, categoria = ?, updated_at = datetime('now') WHERE id = ?`;
    db.run(sql, [nombre, descripcion, cantidad, unidad, categoria, id], function (err2) {
      if (err2) {
        console.error('Error DB update stock:', err2);
        return res.status(500).json({ message: 'Error DB update', detail: err2.message });
      }
      db.get('SELECT id, nombre, descripcion, cantidad, unidad, categoria, estado, created_at, updated_at FROM stock_items WHERE id = ?', [id], (err3, updated) => {
        if (err3) {
          console.error('Error DB after update stock:', err3);
          return res.status(500).json({ message: 'Error DB after update', detail: err3.message });
        }
        return res.json(updated);
      });
    });
  });
});

/**
 * PATCH /stock/:id/ajustar
 * Ajustar cantidad (admin | employee)
 */
router.patch('/stock/:id/ajustar', verifyToken, roleRequired(['admin', 'employee']), (req, res) => {
  const id = parseInt(req.params.id);
  const data = req.body || {};
  if (!Number.isInteger(id)) return res.status(400).json({ message: 'ID inválido' });

  // preferir stock_items; si no existe tabla, modificar products (si el usuario es admin)
  db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='stock_items'", [], (err, row) => {
    if (err) {
      console.error('Error comprobando tabla stock_items:', err);
      return res.status(500).json({ message: 'Error DB', detail: err.message });
    }

    const doAdjustInStockItems = !!row;

    const getSql = doAdjustInStockItems
      ? 'SELECT id, cantidad FROM stock_items WHERE id = ?'
      : 'SELECT id, cantidad FROM products WHERE id = ?';

    db.get(getSql, [id], (err2, row2) => {
      if (err2) {
        console.error('Error DB get for adjust:', err2);
        return res.status(500).json({ message: 'Error DB', detail: err2.message });
      }
      if (!row2) return res.status(404).json({ message: 'Item no encontrado' });

      let nueva = row2.cantidad || 0;

      if (Object.prototype.hasOwnProperty.call(data, 'delta')) {
        const delta = toNumber(data.delta, null);
        if (delta === null) return res.status(400).json({ message: 'Delta inválido' });
        nueva = nueva + delta;
      } else if (Object.prototype.hasOwnProperty.call(data, 'cantidad')) {
        const cantidad = toNumber(data.cantidad, null);
        if (cantidad === null) return res.status(400).json({ message: 'Cantidad inválida' });
        if (!['admin'].includes(req.user.rol)) return res.status(403).json({ message: 'No autorizado para fijar cantidad' });
        nueva = cantidad;
      } else {
        return res.status(400).json({ message: 'Falta delta o cantidad en el cuerpo' });
      }

      if (nueva < 0) return res.status(400).json({ message: 'La cantidad no puede ser negativa' });

      const updateSql = doAdjustInStockItems
        ? 'UPDATE stock_items SET cantidad = ?, updated_at = datetime(\'now\') WHERE id = ?'
        : 'UPDATE products SET cantidad = ?, updated_at = datetime(\'now\') WHERE id = ?';

      db.run(updateSql, [nueva, id], function (err3) {
        if (err3) {
          console.error('Error DB update cantidad:', err3);
          return res.status(500).json({ message: 'Error DB update', detail: err3.message });
        }

        const selectSql = doAdjustInStockItems
          ? 'SELECT id, nombre, descripcion, cantidad, unidad, categoria, estado, created_at, updated_at FROM stock_items WHERE id = ?'
          : 'SELECT id, nombre, descripcion, precio, categoria, imagen, cantidad, unidad, estado, created_at, updated_at FROM products WHERE id = ?';

        db.get(selectSql, [id], (err4, updatedRow) => {
          if (err4) {
            console.error('Error DB after update cantidad:', err4);
            return res.status(500).json({ message: 'Error DB after update', detail: err4.message });
          }
          if (!updatedRow) return res.status(404).json({ message: 'Item no encontrado después de update' });
          if (!doAdjustInStockItems) {
            return res.json(productRowToStock(updatedRow));
          }
          return res.json(updatedRow);
        });
      });
    });
  });
});

/**
 * DELETE /stock/:id
 * Eliminación lógica (admin) en stock_items
 */
router.delete('/stock/:id', verifyToken, roleRequired(['admin']), (req, res) => {
  const id = parseInt(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ message: 'ID inválido' });

  db.get('SELECT id, estado FROM stock_items WHERE id = ?', [id], (err, row) => {
    if (err) {
      console.error('Error DB get stock for delete:', err);
      return res.status(500).json({ message: 'Error DB', detail: err.message });
    }
    if (!row) return res.status(404).json({ message: 'Insumo no encontrado' });
    if (row.estado === 'inactivo') return res.status(400).json({ message: 'Insumo ya inactivo' });

    db.run('UPDATE stock_items SET estado = ?, updated_at = datetime(\'now\') WHERE id = ?', ['inactivo', id], function (err2) {
      if (err2) {
        console.error('Error DB delete stock:', err2);
        return res.status(500).json({ message: 'Error DB delete', detail: err2.message });
      }
      return res.json({ message: 'Insumo marcado como inactivo' });
    });
  });
});

module.exports = router;
