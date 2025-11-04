# backend/main/resources/__init__.py
"""
Inicialización del paquete de resources.
Este archivo expone las clases de recursos con nombres claros y consistentes
para que main.__init__ pueda importarlas y registrarlas sin ambigüedades.

Reglas aplicadas:
- Exponer cada recurso con un nombre que termine en Resource (p. ej. ProductosResource)
  para evitar colisiones con modelos o variables.
- Capturar e informar errores de import temprano para facilitar debugging al iniciar la app.
- Documentar exportaciones para mantener la trazabilidad.
"""

# ───────────────────────────────────────────────────────────
# IMPORTS CONTROLADOS
# ───────────────────────────────────────────────────────────
# Importar cada módulo de forma explícita para que cualquier error de import
# se muestre al iniciar la aplicación (no silenciar excepciones).
# Si agregás nuevos recursos, seguí el mismo patrón: importar la clase y
# exponerla con el sufijo Resource.
# ───────────────────────────────────────────────────────────

# Usuarios
try:
    from .usuarios import Usuarios as UsuariosResource
    from .usuarios import Usuario as UsuarioResource
except Exception as e:
    # Dejar que el error se propague pero proporcionar contexto claro
    raise ImportError(f"Error importando recursos de usuarios: {e}")

# Productos
try:
    from .productos import Productos as ProductosResource
    from .productos import Producto as ProductoResource
except Exception as e:
    raise ImportError(f"Error importando recursos de productos: {e}")

# Pedidos
try:
    from .pedidos import Pedidos as PedidosResource
    from .pedidos import Pedido as PedidoResource
except Exception as e:
    raise ImportError(f"Error importando recursos de pedidos: {e}")

# Notificaciones
try:
    from .notificaciones import Notificaciones as NotificacionesResource
except Exception as e:
    raise ImportError(f"Error importando recursos de notificaciones: {e}")

# Valoraciones
try:
    from .valoraciones import Valoraciones as ValoracionesResource
except Exception as e:
    raise ImportError(f"Error importando recursos de valoraciones: {e}")

# ───────────────────────────────────────────────────────────
# EXPORTS (lista pública)
# ───────────────────────────────────────────────────────────
# Mantener sincronizados estos nombres con lo que main/__init__.py espera.
__all__ = [
    "UsuariosResource",
    "UsuarioResource",
    "ProductosResource",
    "ProductoResource",
    "PedidosResource",
    "PedidoResource",
    "NotificacionesResource",
    "ValoracionesResource",
]
