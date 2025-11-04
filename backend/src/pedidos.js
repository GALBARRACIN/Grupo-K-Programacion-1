// backend/src/pedidos.js
const express = require('express');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const jwt = require('jsonwebtoken');
const router = express.Router();

const dbFile = path.resolve(__dirname, '../dev.sqlite3');
const db = new sqlite3.Database(dbFile);

// Asegurar tablas pedidos y items_pedidos
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS pedidos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER,
    cliente_nombre TEXT,
    fecha TEXT DEFAULT (datetime('now')),
    estado TEXT DEFAULT 'pendiente',
    total REAL DEFAULT 0,
    direccion TEXT,
    telefono TEXT,
    notas TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS items_pedidos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pedido_id INTEGER,
    producto_id INTEGER,
    cantidad INTEGER,
    precio_unitario REAL,
    FOREIGN KEY(pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE
  )`);
});

// Helper para parsear query params a enteros
function toInt(v, fallback) {
  const n = parseInt(v);
  return Number.isNaN(n) ? fallback : n;
}

// Extrae payload completo desde Authorization Bearer token si está presente y es válido
function extractPayloadFromAuthHeader(req) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.replace(/^Bearer\s*/, '').trim();
    if (!token) return null;
    const secret = process.env.JWT_SECRET || 'dev-secret-please-change';
    const payload = jwt.verify(token, secret);
    return payload || null;
  } catch (e) {
    return null;
  }
}

// Obtiene precio y nombre del producto desde la tabla products (intenta varias columnas)
function getProductoInfo(producto_id) {
  return new Promise(resolve => {
    db.get(
      `SELECT COALESCE(precio, price, valor, 0) AS precio_calc, nombre
       FROM products
       WHERE id = ?`,
      [producto_id],
      (err, row) => {
        if (err || !row) {
          return resolve({ precio: 0, nombre: null });
        }
        const precio = Number(row.precio_calc) || 0;
        return resolve({ precio, nombre: row.nombre || null });
      }
    );
  });
}

// Enriquecer items con nombre y precio si faltan
async function enrichItems(items = []) {
  const enriched = await Promise.all(items.map(async (it) => {
    if (!it) return it;
    const productoId = it.producto_id ?? it.product_id ?? null;
    const cantidad = Number(it.cantidad) || 0;
    let precio_unitario = typeof it.precio_unitario !== 'undefined' && it.precio_unitario != null ? Number(it.precio_unitario) : null;

    if (!precio_unitario || Number(precio_unitario) === 0) {
      const info = await getProductoInfo(productoId);
      precio_unitario = Number(info.precio) || 0;
      return { producto_id: productoId, cantidad, precio_unitario, nombre: info.nombre || null };
    } else {
      const info = await getProductoInfo(productoId);
      return { producto_id: productoId, cantidad, precio_unitario, nombre: info.nombre || null };
    }
  }));
  return enriched;
}

// POST /pedidos - crear pedido con items
// Body: { items: [{ producto_id, cantidad, precio_unitario? }], direccion?, telefono?, usuario_id?, cliente_nombre?, notas?, total? }
// Si hay Authorization Bearer token válido, el usuario_id será tomado del token y prevalecerá sobre body.usuario_id
router.post('/pedidos', (req, res) => {
  try {
    console.log('POST /pedidos called, auth=', req.headers.authorization, 'body=', req.body);
    const body = req.body || {};
    // body.items: array obligatorio
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) return res.status(400).json({ message: 'El pedido debe contener al menos un item' });

    // extraer usuario desde token si existe
    const payload = extractPayloadFromAuthHeader(req);
    let usuario_id = null;
    if (payload && payload.id) usuario_id = payload.id;
    if (!usuario_id && body.usuario_id) usuario_id = Number(body.usuario_id);

    const cliente_nombre = body.cliente_nombre ? String(body.cliente_nombre).trim() : null;
    const notas = body.notas || body.notes || body.observaciones || null;
    const direccion = body.direccion || null;
    const telefono = body.telefono || null;

    // calcular total si viene o si podemos calcular desde items
    let total = null;
    if (typeof body.total !== 'undefined' && body.total !== null && !Number.isNaN(Number(body.total))) {
      total = Number(body.total);
    }

    (async () => {
      try {
        // Si total no viene, intentar calcular usando precio_unitario o product price
        if (total == null) {
          const enrichedForCalc = await enrichItems(items);
          total = enrichedForCalc.reduce((acc, it) => acc + ((Number(it.precio_unitario) || 0) * (Number(it.cantidad) || 0)), 0);
        }

        // Insert pedido
        const insertPedidoSql = `INSERT INTO pedidos (usuario_id, cliente_nombre, total, direccion, telefono, notas) VALUES (?, ?, ?, ?, ?, ?)`;
        db.run(insertPedidoSql, [usuario_id, cliente_nombre, total, direccion, telefono, notas], function (pedErr) {
          if (pedErr) {
            console.error('POST /pedidos insert error', pedErr);
            return res.status(500).json({ message: 'Error creando pedido' });
          }

          const pedidoId = this.lastID;

          // Insertar items en items_pedidos
          const insertItemStmt = db.prepare(`INSERT INTO items_pedidos (pedido_id, producto_id, cantidad, precio_unitario) VALUES (?, ?, ?, ?)`);

          const insertPromises = items.map(async (it) => {
            const productoId = it.producto_id ?? it.product_id ?? null;
            let precio = typeof it.precio_unitario !== 'undefined' && it.precio_unitario != null ? Number(it.precio_unitario) : null;
            if (!precio || Number(precio) === 0) {
              const info = await getProductoInfo(productoId);
              precio = Number(info.precio) || 0;
            }
            return new Promise((resolveItem) => {
              insertItemStmt.run([pedidoId, productoId, Number(it.cantidad) || 0, precio], (iErr) => {
                if (iErr) {
                  console.error('POST /pedidos insert item error', iErr);
                }
                resolveItem(null);
              });
            });
          });

          Promise.all(insertPromises).then(async () => {
            insertItemStmt.finalize();

            // Recuperar pedido creado con items enriquecidos para devolver como respuesta
            db.get('SELECT * FROM pedidos WHERE id = ?', [pedidoId], async (gErr, createdPedido) => {
              if (gErr || !createdPedido) {
                console.error('POST /pedidos select created error', gErr);
                return res.status(500).json({ message: 'Pedido creado pero error al recuperarlo' });
              }

              // obtener items
              const itemsRows = await new Promise((resolveItems) => {
                db.all('SELECT producto_id, cantidad, precio_unitario FROM items_pedidos WHERE pedido_id = ?', [pedidoId], (ieErr, rows = []) => {
                  if (ieErr) return resolveItems([]);
                  return resolveItems(rows);
                });
              });

              const enrichedItems = await enrichItems(itemsRows);

              createdPedido.items = enrichedItems;
              // asegurar campos devueltos con nombres amigables
              createdPedido.cliente_nombre = createdPedido.cliente_nombre || cliente_nombre || null;
              createdPedido.notas = createdPedido.notas || notas || null;

              return res.status(201).json(createdPedido);
            });
          }).catch((e) => {
            console.error('POST /pedidos insertPromises error', e);
            return res.status(500).json({ message: 'Error creando items del pedido' });
          });
        });
      } catch (e) {
        console.error('POST /pedidos async error', e);
        return res.status(500).json({ message: 'Error interno creando pedido' });
      }
    })();
  } catch (e) {
    console.error('POST /pedidos unexpected', e);
    return res.status(500).json({ message: 'Error inesperado' });
  }
});

// GET /pedidos?page=&per_page=&estado=&usuario_id=&nombre=
router.get('/pedidos', (req, res) => {
  try {
    const page = toInt(req.query.page, 1);
    const per_page = toInt(req.query.per_page, 10);
    const offset = (page - 1) * per_page;

    const filters = [];
    const params = [];

    if (req.query.estado) {
      filters.push('estado = ?');
      params.push(req.query.estado);
    }

    // búsqueda por nombre (cliente) - si se pasa 'nombre' lo usamos como filtro LIKE
    if (req.query.nombre) {
      filters.push('(cliente_nombre LIKE ? OR direccion LIKE ? OR notas LIKE ?)');
      const likeQ = `%${req.query.nombre}%`;
      params.push(likeQ, likeQ, likeQ);
    }

    // Si se pasa explicitamente usuario_id en query lo usamos (permite a admin/employee filtrar)
    if (req.query.usuario_id) {
      filters.push('usuario_id = ?');
      params.push(req.query.usuario_id);
    } else {
      // Intentamos leer token; aplicamos filtro por usuario SOLO si el rol es cliente
      const payload = extractPayloadFromAuthHeader(req);
      if (payload && payload.rol === 'cliente' && payload.id) {
        filters.push('usuario_id = ?');
        params.push(payload.id);
      }
      // Si es employee/admin o no hay token, NO añadimos filtro: se listan todos los pedidos
    }

    const where = filters.length ? ('WHERE ' + filters.join(' AND ')) : '';

    const countSql = `SELECT COUNT(*) as cnt FROM pedidos ${where}`;
    db.get(countSql, params, (err, row) => {
      if (err) { console.error('GET /pedidos count error', err); return res.status(500).json({ message: 'Error contando pedidos' }); }
      const total = row ? row.cnt : 0;
      const pages = Math.max(1, Math.ceil(total / per_page));

      const sql = `SELECT * FROM pedidos ${where} ORDER BY fecha DESC LIMIT ? OFFSET ?`;
      const sqlParams = params.concat([per_page, offset]);

      db.all(sql, sqlParams, async (err2, pedidosRows = []) => {
        if (err2) { console.error('GET /pedidos all error', err2); return res.status(500).json({ message: 'Error obteniendo pedidos' }); }

        try {
          // enriquecer cada pedido con sus items y con nombre/precio por item
          const enrichedPedidos = await Promise.all(pedidosRows.map(async (p) => {
            const items = await new Promise((resolveItems) => {
              db.all('SELECT producto_id, cantidad, precio_unitario FROM items_pedidos WHERE pedido_id = ?', [p.id], (iErr, itemsRows = []) => {
                if (iErr) return resolveItems([]);
                return resolveItems(itemsRows);
              });
            });

            const enrichedItems = await enrichItems(items);
            p.items = enrichedItems;

            // asegurar nombres/observaciones/total en objeto final
            p.cliente_nombre = p.cliente_nombre || null;
            p.notas = p.notas || p.observaciones || null;
            p.total = p.total ?? p.precio_total ?? null;

            return p;
          }));

          res.json({ pedidos: enrichedPedidos, total, pages, page });
        } catch (e) {
          console.error('GET /pedidos enrich error', e);
          res.status(500).json({ message: 'Error ensamblando pedidos' });
        }
      });
    });
  } catch (e) {
    console.error('GET /pedidos unexpected', e);
    res.status(500).json({ message: 'Error inesperado' });
  }
});

// GET /pedido/:id
router.get('/pedido/:id', (req, res) => {
  const id = parseInt(req.params.id);
  if (Number.isNaN(id)) return res.status(400).json({ message: 'ID inválido' });

  db.get('SELECT * FROM pedidos WHERE id = ?', [id], async (err, p) => {
    if (err) { console.error('GET /pedido/:id db error', err); return res.status(500).json({ message: 'Error DB' }); }
    if (!p) return res.status(404).json({ message: 'Pedido no encontrado' });

    try {
      const itemsRows = await new Promise((resolve) => {
        db.all('SELECT producto_id, cantidad, precio_unitario FROM items_pedidos WHERE pedido_id = ?', [id], (iErr, rows = []) => {
          if (iErr) return resolve([]);
          return resolve(rows);
        });
      });

      const enriched = await enrichItems(itemsRows);

      p.items = enriched;
      p.cliente_nombre = p.cliente_nombre || null;
      p.notas = p.notas || p.observaciones || null;
      p.total = p.total ?? p.precio_total ?? null;

      return res.json(p);
    } catch (e) {
      console.error('GET /pedido/:id enrich error', e);
      return res.status(500).json({ message: 'Error procesando pedido' });
    }
  });
});

// PUT /pedido/:id - actualizar campos (estado, direccion, telefono, cliente_nombre, notas, total)
router.put('/pedido/:id', (req, res) => {
  const id = parseInt(req.params.id);
  if (Number.isNaN(id)) return res.status(400).json({ message: 'ID inválido' });

  const updates = req.body || {};
  const allowed = ['estado', 'direccion', 'telefono', 'cliente_nombre', 'notas', 'total'];
  const sets = [];
  const params = [];

  allowed.forEach((k) => {
    if (typeof updates[k] !== 'undefined') {
      sets.push(`${k} = ?`);
      params.push(updates[k]);
    }
  });

  if (!sets.length) return res.status(400).json({ message: 'No hay campos válidos para actualizar' });

  const sql = `UPDATE pedidos SET ${sets.join(', ')} WHERE id = ?`;
  params.push(id);

  db.run(sql, params, function (err) {
    if (err) {
      console.error('PUT /pedido/:id update error', err);
      return res.status(500).json({ message: 'Error actualizando pedido' });
    }
    // devolver registro actualizado
    db.get('SELECT * FROM pedidos WHERE id = ?', [id], async (gErr, p) => {
      if (gErr || !p) return res.status(500).json({ message: 'Pedido actualizado pero error al recuperar' });

      try {
        const itemsRows = await new Promise((resolve) => {
          db.all('SELECT producto_id, cantidad, precio_unitario FROM items_pedidos WHERE pedido_id = ?', [id], (iErr, rows = []) => {
            if (iErr) return resolve([]);
            return resolve(rows);
          });
        });

        p.items = await enrichItems(itemsRows);
        p.cliente_nombre = p.cliente_nombre || null;
        p.notas = p.notas || p.observaciones || null;
        p.total = p.total ?? p.precio_total ?? null;

        return res.json(p);
      } catch (e) {
        console.error('PUT /pedido/:id enrich error', e);
        return res.status(500).json({ message: 'Error procesando pedido' });
      }
    });
  });
});

// DELETE /pedido/:id
router.delete('/pedido/:id', (req, res) => {
  const id = parseInt(req.params.id);
  if (Number.isNaN(id)) return res.status(400).json({ message: 'ID inválido' });

  db.run('DELETE FROM pedidos WHERE id = ?', [id], function (err) {
    if (err) {
      console.error('DELETE /pedido/:id error', err);
      return res.status(500).json({ message: 'Error eliminando pedido' });
    }
    return res.json({ ok: true, deleted: this.changes });
  });
});

module.exports = router;
