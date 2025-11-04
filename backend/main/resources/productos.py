# backend/main/resources/productos.py
"""
Recurso RESTful para Productos.
Mejoras incluidas:
- GET público (jwt_required optional) para permitir que el frontend consulte sin token.
- Manejo robusto de from_json / to_json si el modelo los expone.
- Validaciones claras y mensajes HTTP adecuados.
- Logs básicos con print (puedes cambiar por logging si lo prefieres).
- Evita errores si role_required no existe (fallback permissive durante desarrollo).
Coloca este archivo en backend/main/resources/productos.py
"""

from flask_restful import Resource
from flask import request, jsonify, abort
from .. import db
from flask_jwt_extended import jwt_required, get_jwt_identity
import traceback

# Import del modelo según tu estructura actual
# En tu proyecto encontraste `from main.models import ProductoModel`
# Mantengo esa importación por compatibilidad
try:
    from main.models import ProductoModel
except Exception:
    ProductoModel = None

# Import del decorador role_required (si existe)
try:
    from main.auth.decorators import role_required
except Exception:
    # Fallback: decorador que permite todo (útil en desarrollo si no existe)
    def role_required(roles=None):
        def decorator(fn):
            return fn
        return decorator

def producto_to_dict(p):
    """Normaliza la representación de un producto para JSON"""
    try:
        if hasattr(p, 'to_json'):
            return p.to_json()
        # Intentar mapear atributos comunes
        return {
            'id': getattr(p, 'id', None),
            'nombre': getattr(p, 'nombre', None),
            'descripcion': getattr(p, 'descripcion', None),
            'precio': getattr(p, 'precio', None),
            'categoria': getattr(p, 'categoria', None),
            'imagen': getattr(p, 'imagen', None),
            'estado': getattr(p, 'estado', None)
        }
    except Exception:
        # En caso de error inesperado
        return {}

class Productos(Resource):
    @jwt_required(optional=True)
    def get(self):
        """
        GET /productos
        Parámetros:
          - page (int, default 1)
          - per_page (int, default 10)
          - nombre (str, búsqueda parcial)
          - categoria (str)
          - sortby_nombre (asc|desc)
        Respuesta:
          { productos: [...], total, pages, page }
        """
        try:
            # Parámetros de paginación
            page = request.args.get('page', default=1, type=int)
            per_page = request.args.get('per_page', default=10, type=int)
            nombre = request.args.get('nombre', type=str)
            categoria = request.args.get('categoria', type=str)
            sortby = (request.args.get('sortby_nombre') or 'asc').lower()

            if ProductoModel is None:
                return {'productos': [], 'total': 0, 'pages': 0, 'page': page}, 200

            # Construir query base (filtrar inactivos si existe campo estado)
            try:
                query = ProductoModel.query
                if hasattr(ProductoModel, 'estado'):
                    query = query.filter(ProductoModel.estado != 'inactivo')
            except Exception as e:
                # Si la estructura del modelo es distinta, intentar query simple
                query = ProductoModel.query

            # Aplicar filtros
            if nombre:
                # buscar en nombre y descripción si existen esos campos
                try:
                    like = f"%{nombre}%"
                    if hasattr(ProductoModel, 'descripcion'):
                        query = query.filter(ProductoModel.nombre.ilike(like) | ProductoModel.descripcion.ilike(like))
                    else:
                        query = query.filter(ProductoModel.nombre.ilike(like))
                except Exception:
                    pass

            if categoria:
                try:
                    query = query.filter(ProductoModel.categoria.ilike(f"%{categoria}%"))
                except Exception:
                    pass

            # Ordenamiento por nombre si existe
            try:
                if sortby == 'desc':
                    query = query.order_by(ProductoModel.nombre.desc())
                else:
                    query = query.order_by(ProductoModel.nombre.asc())
            except Exception:
                pass

            # Paginación (SQLAlchemy paginate)
            pagination = query.paginate(page=page, per_page=per_page, error_out=False)

            productos_list = [producto_to_dict(p) for p in pagination.items]

            return {
                'productos': productos_list,
                'total': pagination.total,
                'pages': pagination.pages,
                'page': pagination.page
            }, 200
        except Exception as e:
            traceback.print_exc()
            abort(500, description=f"Error listando productos: {str(e)}")

    @jwt_required()
    @role_required(roles=["admin", "empleado"])
    def post(self):
        """
        POST /productos
        Crea un nuevo producto. Requiere rol admin o empleado.
        Body JSON:
          - nombre (str) required
          - precio (number) required > 0
          - descripcion (str) required
          - categoria (str) optional
          - imagen (str) optional
        """
        try:
            data = request.get_json() or {}
            required = ['nombre', 'precio', 'descripcion']
            missing = [f for f in required if f not in data or data.get(f) in [None, ""]]
            if missing:
                return {'message': f"Faltan campos: {', '.join(missing)}"}, 400

            try:
                precio = float(data.get('precio'))
            except Exception:
                return {'message': "El campo precio debe ser numérico"}, 400

            if precio <= 0:
                return {'message': "El precio debe ser mayor a 0"}, 400

            if ProductoModel is None:
                return {'message': 'Modelo Producto no disponible en el backend'}, 500

            # Crear instancia usando from_json si existe
            if hasattr(ProductoModel, 'from_json'):
                try:
                    producto = ProductoModel.from_json(data)
                except Exception:
                    # fallback a constructor directo si falla
                    producto = ProductoModel(
                        nombre=data.get('nombre'),
                        descripcion=data.get('descripcion'),
                        precio=precio,
                        categoria=data.get('categoria'),
                        imagen=data.get('imagen'),
                        estado=data.get('estado') or 'activo'
                    )
            else:
                producto = ProductoModel(
                    nombre=data.get('nombre'),
                    descripcion=data.get('descripcion'),
                    precio=precio,
                    categoria=data.get('categoria'),
                    imagen=data.get('imagen'),
                    estado=data.get('estado') or 'activo'
                )

            # Asegurar estado por defecto
            if not getattr(producto, 'estado', None):
                producto.estado = 'activo'

            db.session.add(producto)
            db.session.commit()

            # Devolver representación
            return producto_to_dict(producto), 201
        except Exception as e:
            db.session.rollback()
            traceback.print_exc()
            abort(500, description=f"Error al crear producto: {str(e)}")

class Producto(Resource):
    @jwt_required(optional=True)
    def get(self, id):
        """
        GET /producto/<id>
        Devuelve detalle de un producto (si no está inactivo).
        """
        try:
            if ProductoModel is None:
                abort(404, description="Producto no encontrado")

            producto = ProductoModel.query.get_or_404(id)
            if getattr(producto, 'estado', None) == 'inactivo':
                abort(404, description="Producto no encontrado")
            return producto_to_dict(producto), 200
        except Exception as e:
            traceback.print_exc()
            abort(500, description=f"Error obteniendo producto: {str(e)}")

    @jwt_required()
    @role_required(roles=["admin", "empleado"])
    def put(self, id):
        """
        PUT /producto/<id>
        Actualiza campos del producto. Requiere rol admin/empleado.
        """
        try:
            if ProductoModel is None:
                abort(404, description="Producto no encontrado")

            producto = ProductoModel.query.get_or_404(id)
            data = request.get_json() or {}

            if 'precio' in data and data['precio'] is not None:
                try:
                    precio = float(data['precio'])
                except Exception:
                    return {'message': "El campo precio debe ser numérico"}, 400
                if precio <= 0:
                    return {'message': "El precio debe ser mayor a 0"}, 400
                producto.precio = precio

            # Actualizar otros campos permitidos
            for key, value in data.items():
                if key == 'precio' or key == 'id':
                    continue
                if hasattr(producto, key):
                    setattr(producto, key, value)

            db.session.commit()
            return producto_to_dict(producto), 200
        except Exception as e:
            db.session.rollback()
            traceback.print_exc()
            abort(500, description=f"Error al actualizar producto: {str(e)}")

    @jwt_required()
    @role_required(roles=["admin", "empleado"])
    def delete(self, id):
        """
        DELETE /producto/<id>
        Eliminación lógica: marca estado = 'inactivo'
        """
        try:
            if ProductoModel is None:
                abort(404, description="Producto no encontrado")

            producto = ProductoModel.query.get_or_404(id)
            producto.estado = 'inactivo'
            db.session.commit()
            return {'message': 'Producto marcado como inactivo'}, 200
        except Exception as e:
            db.session.rollback()
            traceback.print_exc()
            abort(500, description=f"Error al eliminar producto: {str(e)}")
