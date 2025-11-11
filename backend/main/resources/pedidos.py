# backend/main/resources/pedidos.py
from flask_restful import Resource
from flask import request, jsonify, abort
from flask_jwt_extended import jwt_required, get_jwt_identity
from main.models import PedidoModel, ItemPedidoModel, ProductoModel, UsuarioModel
from .. import db
from main.auth.decorators import role_required

class Pedidos(Resource):
    @jwt_required()
    def get(self):
        """
        Listar pedidos con filtros por usuario_id, estado y nombre (cliente).
        - Si no sos admin/empleado, solo ves tus propios pedidos.
        """
        current_user_id = get_jwt_identity()
        current_user = UsuarioModel.query.get(current_user_id)
        
        usuario_id = request.args.get('usuario_id', type=int)
        estado = request.args.get('estado')
        nombre = request.args.get('nombre', type=str)
        page = request.args.get('page', 1, type=int)
        per_page = request.args.get('per_page', 10, type=int)

        query = PedidoModel.query

        # filtro por usuario (query param)
        if usuario_id:
            query = query.filter_by(usuario_id=usuario_id)

        # filtro por estado
        if estado:
            query = query.filter_by(estado=estado)

        # si no es admin/empleado, forzamos a ver solo sus pedidos
        if not current_user or current_user.rol not in ['admin', 'empleado']:
            query = query.filter_by(usuario_id=current_user_id)

        # filtro por nombre de cliente (LIKE) si se pasó
        if nombre:
            likeq = f"%{nombre}%"
            # asumiendo que PedidoModel tiene campo cliente_nombre; si no, los modelos deben adaptarse
            query = query.filter((PedidoModel.cliente_nombre.ilike(likeq)) | (PedidoModel.notas.ilike(likeq)))

        pedidos_pagination = query.order_by(PedidoModel.fecha.desc()).paginate(page=page, per_page=per_page, error_out=False)
        return jsonify({
            'pedidos': [p.to_json() for p in pedidos_pagination.items],
            'total': pedidos_pagination.total,
            'pages': pedidos_pagination.pages,
            'page': page
        })

    @jwt_required()
    def post(self):
        """
        Crear un nuevo pedido.
        Accesible por usuarios autenticados. Si el usuario es admin/empleado puede crear pedidos
        en nombre de otro usuario (pasando usuario_id en body). Si no, el pedido se crea para el usuario del token.
        Body esperado:
          {
            "usuario_id"?: number,           # opcional, solo para admin/empleado
            "cliente_nombre"?: string,
            "notas"?: string,
            "direccion"?: string,
            "telefono"?: string,
            "items": [{ "producto_id": number, "cantidad": number, "precio_unitario"?: number }],
            "total"?: number
          }
        """
        data = request.get_json(force=True) or {}
        items = data.get('items')
        if not isinstance(items, list) or not items:
            return {'message': "El pedido debe contener al menos un item"}, 400

        # usuario actual desde token
        current_user_id = get_jwt_identity()
        current_user = UsuarioModel.query.get(current_user_id)

        # decidir usuario_id para el pedido:
        # - si el usuario actual es admin/empleado y viene body.usuario_id, usarlo
        # - sino, usar current_user_id
        usuario_id = current_user_id
        if current_user and current_user.rol in ['admin', 'empleado'] and data.get('usuario_id'):
            try:
                usuario_id = int(data.get('usuario_id'))
            except Exception:
                return {'message': 'usuario_id inválido'}, 400

        cliente_nombre = data.get('cliente_nombre') or None
        notas = data.get('notas') or data.get('observaciones') or data.get('notes') or None
        direccion = data.get('direccion') or None
        telefono = data.get('telefono') or None

        # total opcional: si viene lo usamos; si no, lo calculamos desde items
        total_provided = None
        if 'total' in data and data['total'] is not None:
            try:
                total_provided = float(data['total'])
            except Exception:
                total_provided = None

        # procesar items y calcular total si hace falta
        processed_items = []
        total_calc = 0.0
        try:
            for it in items:
                if 'producto_id' not in it or 'cantidad' not in it:
                    return {'message': "Cada item necesita producto_id y cantidad"}, 400
                producto_id = int(it['producto_id'])
                cantidad = int(it['cantidad']) if it.get('cantidad') is not None else 1

                precio_unitario = None
                if 'precio_unitario' in it and it['precio_unitario'] is not None:
                    try:
                        precio_unitario = float(it['precio_unitario'])
                    except Exception:
                        precio_unitario = None

                # intentar obtener producto para precio/nombre; si no existe, solo permitir si se pasó precio_unitario
                producto = ProductoModel.query.get(producto_id)
                if producto:
                    # preferir precio del producto si precio_unitario no fue suministrado
                    if precio_unitario is None:
                        precio_unitario = float(producto.precio or 0)
                    nombre_item = getattr(producto, 'nombre', None)
                else:
                    nombre_item = None
                    if precio_unitario is None:
                        return {'message': f"Producto {producto_id} no encontrado y no se proporcionó precio_unitario"}, 400

                precio_unitario = float(precio_unitario or 0)
                total_calc += cantidad * precio_unitario

                processed_items.append({
                    'producto_id': producto_id,
                    'cantidad': cantidad,
                    'precio_unitario': precio_unitario,
                    'nombre': nombre_item
                })
        except Exception as e:
            return {'message': f"Error procesando items: {str(e)}"}, 400

        total_final = total_provided if total_provided is not None else total_calc

        # crear pedido y persistir items
        try:
            pedido = PedidoModel(
                usuario_id=usuario_id,
                cliente_nombre=cliente_nombre,
                estado='pendiente',
                total=total_final,
                direccion=direccion,
                telefono=telefono,
                notas=notas
            )
            db.session.add(pedido)
            db.session.flush()  # para obtener id sin commitear todavía

            # crear items en la relación
            for it in processed_items:
                item_model = ItemPedidoModel(
                    pedido_id=pedido.id,
                    producto_id=it['producto_id'],
                    cantidad=it['cantidad'],
                    precio_unitario=it['precio_unitario']
                )
                db.session.add(item_model)

            db.session.commit()

            # recargar pedido con items para devolver to_json consistente
            pedido_db = PedidoModel.query.get(pedido.id)
            return pedido_db.to_json(), 201
        except Exception as e:
            db.session.rollback()
            abort(500, description=f"Error al crear pedido: {str(e)}")

class Pedido(Resource):
    @jwt_required()
    def get(self, id):
        """
        Ver detalles de un pedido.
        Solo el dueño, admin o empleado puede verlo.
        """
        pedido = PedidoModel.query.get_or_404(id)
        current = UsuarioModel.query.get(get_jwt_identity())
        if current.rol not in ['admin', 'empleado'] and pedido.usuario_id != current.id:
            return {'message': 'No autorizado'}, 403
        return pedido.to_json()

    @jwt_required()
    @role_required(roles=["admin", "empleado"])
    def put(self, id):
        """
        Actualizar estado del pedido.
        Solo admin/empleado.
        También permite actualizar campos sencillos como direccion, telefono, cliente_nombre y notas.
        """
        pedido = PedidoModel.query.get_or_404(id)
        data = request.get_json(force=True) or {}

        # permitir actualizar varios campos además de estado
        allowed = ['estado', 'direccion', 'telefono', 'cliente_nombre', 'notas', 'total']
        updated = False
        for key in allowed:
            if key in data:
                setattr(pedido, key, data[key])
                updated = True

        if not updated:
            return {'message': 'Nada para actualizar'}, 400

        if 'estado' in data:
            validos = ['pendiente', 'preparacion', 'listo', 'entregado', 'cancelado']
            if data['estado'] not in validos:
                return {'message': f"Estado inválido. Use: {', '.join(validos)}"}, 400

        try:
            db.session.commit()
            pedido_db = PedidoModel.query.get(pedido.id)
            return pedido_db.to_json(), 200
        except Exception as e:
            db.session.rollback()
            abort(500, description=f"Error al actualizar pedido: {str(e)}")

    @jwt_required()
    @role_required(roles=["admin", "empleado"])
    def delete(self, id):
        """
        Eliminar un pedido físicamente.
        Solo admin/empleado.
        """
        pedido = PedidoModel.query.get_or_404(id)
        try:
            db.session.delete(pedido)
            db.session.commit()
            return {'message': 'Pedido eliminado'}, 200
        except Exception as e:
            db.session.rollback()
            abort(500, description=f"Error al eliminar pedido: {str(e)}")
