from .. import db
from datetime import datetime

class Pedidos(db.Model):
    __tablename__ = 'pedido'
    id = db.Column(db.Integer, primary_key=True)
    usuario_id = db.Column(db.Integer, db.ForeignKey('usuario.id'), nullable=True)
    fecha = db.Column(db.DateTime, default=db.func.current_timestamp())
    created_at = db.Column(db.DateTime, default=db.func.current_timestamp())   # alias compatibilidad
    estado = db.Column(db.String(50), default="pendiente")
    total = db.Column(db.Float, default=0.0)

    # nuevos campos opcionales
    cliente_nombre = db.Column(db.String(200), nullable=True)
    notas = db.Column(db.Text, nullable=True)

    # Relaciones
    usuario = db.relationship("Usuarios", back_populates="pedidos")
    items = db.relationship("ItemsPedidos", back_populates="pedido", cascade="all, delete-orphan")

    def to_json(self):
        return {
            'id': self.id,
            'usuario_id': self.usuario_id,
            'fecha': self.fecha.isoformat() if self.fecha else None,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'estado': self.estado,
            'total': self.total,
            'cliente_nombre': self.cliente_nombre,
            'notas': self.notas,
            'items': [item.to_json() for item in self.items]
        }

    def to_json_completo(self):
        json_data = self.to_json()
        if self.usuario:
            json_data['usuario'] = {
                'id': self.usuario.id,
                'nombre': getattr(self.usuario, 'nombre', None),
                'email': getattr(self.usuario, 'email', None),
                'name': getattr(self.usuario, 'name', None)
            }
        return json_data

    @staticmethod
    def from_json(data):
        return Pedidos(
            usuario_id=data.get('usuario_id'),
            fecha=data.get('fecha') or datetime.utcnow(),
            estado=data.get('estado', 'pendiente'),
            total=data.get('total', 0.0),
            cliente_nombre=data.get('cliente_nombre') or data.get('cliente') or data.get('customer_name'),
            notas=data.get('notas') or data.get('observaciones') or data.get('notes')
        )
