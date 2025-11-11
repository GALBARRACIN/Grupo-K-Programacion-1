// backend/src/users.js
const express = require('express');
const jwt = require('jsonwebtoken');
const db = require('./db');
const router = express.Router();

const SECRET = process.env.JWT_SECRET || 'dev-secret-please-change';

// Helper: parse int safe
function toInt(v, def) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : def;
}

// Middleware JWT
function jwtMiddleware(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace(/^Bearer\s*/, '');
  if (!token) return res.status(401).json({ message: 'Token faltante' });
  try {
    const payload = jwt.verify(token, SECRET);
    req.user = payload;
    next();
  } catch (e) {
    return res.status(401).json({ message: 'Token inválido o expirado' });
  }
}

// Role helper: allow empleado/admin
function roleAllowed(req, allowedRoles = []) {
  const userRole = (req.user && (req.user.rol || req.user.role)) || '';
  if (allowedRoles.includes(userRole) || userRole === 'admin') return true;
  return false;
}

/**
 * Build SQL role clause and params to:
 *  - include rows that contain 'cliente'
 *  - exclude rows that contain 'admin' or 'employee' or 'empleado'
 *
 * Accepts variants like 'cliente', 'clientes', 'client'
 */
function buildRoleSqlClause(rolQuery, params) {
  if (!rolQuery) return '';
  const wanted = String(rolQuery).trim().toLowerCase();
  // accept some common synonyms/plurals
  const isCliente = ['cliente', 'clientes', 'client', 'clients'].includes(wanted);
  if (!isCliente) return '';
  // Use LIKE to match roles that contain 'cliente' but exclude admin/employee
  params.push(`%cliente%`);
  params.push(`%admin%`);
  params.push(`%employee%`);
  params.push(`%empleado%`);
  return '(LOWER(rol) LIKE ? AND LOWER(rol) NOT LIKE ? AND LOWER(rol) NOT LIKE ? AND LOWER(rol) NOT LIKE ?)';
}

/**
 * GET /usuarios
 */
router.get('/usuarios', jwtMiddleware, (req, res) => {
  if (!roleAllowed(req, ['employee', 'empleado'])) {
    return res.status(403).json({ message: 'No autorizado' });
  }

  try {
    console.log('[GET /usuarios] requester=', { id: req.user?.id, rol: req.user?.rol || req.user?.role });
    // stringify req.query to avoid Node printing [Object: null prototype]
    try {
      console.log('[GET /usuarios] raw query:', JSON.stringify(req.query));
    } catch (e) {
      console.log('[GET /usuarios] raw query (stringify failed):', req.query);
    }
    console.log('[GET /usuarios] Authorization header:', req.headers.authorization || '(none)');
  } catch (e) {}

  const page = Math.max(1, toInt(req.query.page, 1));
  const per_page = Math.max(1, Math.min(200, toInt(req.query.per_page, 12)));
  const nombre = (req.query.nombre || '').toString().trim();
  const email = (req.query.email || '').toString().trim();
  const estado = (req.query.estado || '').toString().trim();
  const rolRaw = (req.query.rol || '').toString().trim().toLowerCase();

  let whereParts = [];
  let params = [];

  if (nombre) {
    whereParts.push('(nombre LIKE ? OR apellido LIKE ?)');
    params.push(`%${nombre}%`, `%${nombre}%`);
  }
  if (email) {
    whereParts.push('email LIKE ?');
    params.push(`%${email}%`);
  }
  if (estado) {
    whereParts.push('estado = ?');
    params.push(estado);
  }

  if (rolRaw) {
    const roleClause = buildRoleSqlClause(rolRaw, params);
    if (roleClause) whereParts.push(roleClause);
  }

  const whereSql = whereParts.length ? 'WHERE ' + whereParts.join(' AND ') : '';

  try {
    console.log('[GET /usuarios] whereSql=', whereSql, 'params=', JSON.stringify(params));
  } catch (e) {}

  const countSql = `SELECT COUNT(1) AS total FROM users ${whereSql}`;
  const countParams = params.length ? params : [];
  db.get(countSql, countParams, (err, row) => {
    if (err) {
      console.error('DB error count /usuarios', err);
      return res.status(500).json({ message: 'Error DB', raw: err });
    }
    const total = row ? row.total : 0;
    const pages = Math.max(1, Math.ceil(total / per_page));
    const offset = (page - 1) * per_page;

    const dataSql = `SELECT id, nombre, apellido, email, telefono, direccion, rol, estado, created_at FROM users ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`;
    const dataParams = params.concat([per_page, offset]);

    db.all(dataSql, dataParams, (err2, rows) => {
      if (err2) {
        console.error('DB error data /usuarios', err2);
        return res.status(500).json({ message: 'Error DB', raw: err2 });
      }

      // Defensive in-memory filter for rol=cliente
      let finalRows = rows || [];
      if (rolRaw && ['cliente', 'clientes', 'client', 'clients'].includes(rolRaw)) {
        const normalized = (v) => (v ?? '').toString().trim().toLowerCase();
        finalRows = finalRows.filter(r => {
          const roleVal = normalized(r.rol);
          if (!roleVal) return false;
          const hasCliente = roleVal.includes('cliente');
          const hasAdmin = roleVal.includes('admin');
          const hasEmployee = roleVal.includes('employee') || roleVal.includes('empleado');
          return hasCliente && !hasAdmin && !hasEmployee;
        });
      }

      const finalTotal = (rolRaw && ['cliente', 'clientes', 'client', 'clients'].includes(rolRaw)) ? finalRows.length : total;
      const finalPages = (rolRaw && ['cliente', 'clientes', 'client', 'clients'].includes(rolRaw)) ? Math.max(1, Math.ceil(finalTotal / per_page)) : pages;

      return res.json({ usuarios: finalRows, total: finalTotal, pages: finalPages, page });
    });
  });
});

/**
 * GET /usuario/:id
 */
router.get('/usuario/:id', jwtMiddleware, (req, res) => {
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

/**
 * PUT /usuario/:id
 */
router.put('/usuario/:id', jwtMiddleware, (req, res) => {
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

/**
 * DELETE /usuario/:id
 * - Por defecto: eliminación lógica (estado='bloqueado') para admin/employee/empleado.
 * - Si se pasa query ?hard=true y requester es admin, se hace DELETE físico.
 */
router.delete('/usuario/:id', jwtMiddleware, (req, res) => {
  const id = toInt(req.params.id, 0);
  const requester = req.user || {};
  const requesterRole = requester.rol || requester.role || '';

  const hard = (req.query.hard || '').toString().toLowerCase() === 'true';

  if (hard) {
    // Solo admin puede eliminar físicamente
    if (requesterRole !== 'admin') {
      return res.status(403).json({ message: 'Solo admin puede realizar eliminación física' });
    }
    db.run('DELETE FROM users WHERE id = ?', [id], function (err) {
      if (err) {
        console.error('DB error delete /usuario/:id', err);
        return res.status(500).json({ message: 'Error DB', raw: err });
      }
      if (this.changes === 0) return res.status(404).json({ message: 'Usuario no encontrado' });
      return res.json({ message: 'Usuario eliminado físicamente' });
    });
    return;
  }

  // Eliminación lógica: permitida para admin y empleados
  if (!(requesterRole === 'admin' || requesterRole === 'employee' || requesterRole === 'empleado')) {
    return res.status(403).json({ message: 'No autorizado' });
  }

  db.run('UPDATE users SET estado = ? WHERE id = ?', ['bloqueado', id], function (err) {
    if (err) return res.status(500).json({ message: 'Error DB', raw: err });
    if (this.changes === 0) return res.status(404).json({ message: 'Usuario no encontrado' });
    return res.json({ message: 'Usuario bloqueado (estado actualizado)' });
  });
});

module.exports = router;
