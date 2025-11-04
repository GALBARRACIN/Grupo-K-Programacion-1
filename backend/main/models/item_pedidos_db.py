from .. import db

class ItemsPedidos(db.Model):
    __tablename__ = 'item_pedido'
    id = db.Column(db.Integer, primary_key=True)
    pedido_id = db.Column(db.Integer, db.ForeignKey('pedido.id'), nullable=False)
    producto_id = db.Column(db.Integer, db.ForeignKey('producto.id'), nullable=False)
    cantidad = db.Column(db.Integer, nullable=False)
    precio_unitario = db.Column(db.Float, nullable=True)   # permitir null hasta que lo calculemos
    nombre = db.Column(db.String(200), nullable=True)      # opcional, para compatibilidad

    # Relaciones
    pedido = db.relationship("Pedidos", back_populates="items")
    producto = db.relationship("Productos", back_populates="items_pedido")

    def to_json(self):
        pu = float(self.precio_unitario or 0)
        qty = int(self.cantidad or 0)
        return {
            'id': self.id,
            'producto_id': self.producto_id,
            'cantidad': qty,
            'precio_unitario': pu,
            'nombre': self.nombre,
            'subtotal': qty * pu
        }
