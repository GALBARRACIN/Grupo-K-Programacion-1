# main/__init__.py

import os
from flask import Flask, jsonify
from dotenv import load_dotenv

from flask_restful import Api
from flask_sqlalchemy import SQLAlchemy
from flask_jwt_extended import JWTManager
from flask_mail import Mail

from pathlib import Path

# Cargar variables desde .env
load_dotenv()

# Inicialización global de extensiones
api = Api()
db = SQLAlchemy()
mailsender = Mail()
jwt = JWTManager()

def create_app():
    # Crear app Flask con configuración dinámica
    app = Flask(__name__)

    # ───────────────────────────────
    # BASE DE DATOS (SQLite)
    # ───────────────────────────────
    db_dir = Path(os.getenv('DATABASE_PATH', './instance'))
    db_name = os.getenv('DATABASE_NAME', 'dev.sqlite3')
    db_path = db_dir / db_name

    # Crear carpeta si no existe
    db_dir.mkdir(parents=True, exist_ok=True)
    # Crear archivo .db si no existe
    if not db_path.exists():
        db_path.touch()

    app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///' + str(db_path.resolve())
    app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

    # ───────────────────────────────
    # CONFIGURACIÓN JWT
    # ───────────────────────────────
    app.config['JWT_SECRET_KEY'] = os.getenv('JWT_SECRET_KEY', 'dev-secret')
    app.config['JWT_ACCESS_TOKEN_EXPIRES'] = int(os.getenv('JWT_ACCESS_TOKEN_EXPIRES', 3600))
    app.config['JWT_REFRESH_TOKEN_EXPIRES'] = int(os.getenv('JWT_REFRESH_TOKEN_EXPIRES', 86400))
    app.config['JWT_BLACKLIST_ENABLED'] = os.getenv('JWT_BLACKLIST_ENABLED', 'True').lower() in ['true', '1']
    app.config['JWT_BLACKLIST_TOKEN_CHECKS'] = ["access", "refresh"]

    # ───────────────────────────────
    # CONFIGURACIÓN MAIL
    # ───────────────────────────────
    app.config['MAIL_SERVER'] = os.getenv('MAIL_SERVER', 'smtp.example.com')
    app.config['MAIL_PORT'] = int(os.getenv('MAIL_PORT', 587))
    app.config['MAIL_USE_TLS'] = os.getenv('MAIL_USE_TLS', 'True').lower() in ['true', '1']
    app.config['MAIL_USE_SSL'] = os.getenv('MAIL_USE_SSL', 'False').lower() in ['true', '1']
    app.config['MAIL_USERNAME'] = os.getenv('MAIL_USERNAME')
    app.config['MAIL_PASSWORD'] = os.getenv('MAIL_PASSWORD')
    app.config['FLASKY_MAIL_SENDER'] = os.getenv('FLASKY_MAIL_SENDER')
    app.config['MAIL_HOSTNAME'] = os.getenv('MAIL_HOSTNAME')

    # ───────────────────────────────
    # Inicializar extensiones
    # ───────────────────────────────
    db.init_app(app)
    mailsender.init_app(app)
    jwt.init_app(app)
    api.init_app(app)

    # ───────────────────────────────
    # Token revocado: validador y respuesta (usa token_blacklist exportado en auth.routes)
    # ───────────────────────────────
    try:
        from main.auth.routes import token_blacklist
    except Exception:
        token_blacklist = set()

    @jwt.token_in_blocklist_loader
    def check_if_token_revoked(jwt_header, jwt_payload):
        return jwt_payload.get("jti") in token_blacklist

    @jwt.revoked_token_loader
    def revoked_token_response(jwt_header, jwt_payload):
        return {"message": "Token revocado o inválido"}, 401

    # ───────────────────────────────
    # Rutas y recursos RESTful
    # ───────────────────────────────
    # Intentar registrar recursos desde paquete main.resources
    # y como fallback registrar directamente desde submódulos conocidos.
    try:
        import main.resources as resources_pkg
    except Exception:
        resources_pkg = None

    def try_add(name_variants, url, url_with_id=None):
        """
        name_variants: list de nombres de clase posibles exportadas en main.resources
        url: ruta sin id (ej: "/productos")
        url_with_id: ruta con id (ej: "/producto/<int:id>") si aplica
        """
        if resources_pkg:
            for name in name_variants:
                if hasattr(resources_pkg, name):
                    resource_cls = getattr(resources_pkg, name)
                    try:
                        api.add_resource(resource_cls, url) if url_with_id is None else api.add_resource(resource_cls, url, url_with_id)
                        return True
                    except Exception:
                        # intentar registro individual si falla por firma
                        try:
                            if url_with_id:
                                api.add_resource(resource_cls, url)
                                api.add_resource(resource_cls, url_with_id)
                            else:
                                api.add_resource(resource_cls, url)
                            return True
                        except Exception:
                            continue
        # fallback imports directos de submódulos
        submodule_map = {
            'Productos': ('main.resources.productos', ['Productos', 'ProductosResource', 'ProductosV1', 'ProductoResource', 'Producto']),
            'Pedidos': ('main.resources.pedidos', ['Pedidos', 'PedidosResource', 'PedidoResource', 'Pedido']),
            'Usuarios': ('main.resources.usuarios', ['Usuarios', 'UsuariosResource', 'UsuarioResource', 'Usuario']),
            'Notificaciones': ('main.resources.notificaciones', ['Notificaciones', 'NotificacionesResource']),
            'Valoraciones': ('main.resources.valoraciones', ['Valoraciones', 'ValoracionesResource'])
        }
        # detectar submodule por url heurística
        for key, (module_path, names) in submodule_map.items():
            if key.lower() in (url.strip('/').split('/')[0]).lower():
                try:
                    mod = __import__(module_path, fromlist=['*'])
                    for nm in name_variants + names:
                        if hasattr(mod, nm):
                            resource_cls = getattr(mod, nm)
                            try:
                                if url_with_id:
                                    api.add_resource(resource_cls, url, url_with_id)
                                else:
                                    api.add_resource(resource_cls, url)
                                return True
                            except Exception:
                                continue
                except Exception:
                    continue
        return False

    # Registrar recursos críticos con nombres probables
    try_add(['Notificaciones', 'NotificacionesResource'], "/notificaciones")
    try_add(['Pedidos', 'PedidosResource'], "/pedidos", "/pedido/<int:id>")
    try_add(['Productos', 'ProductosResource', 'ProductoResource', 'Producto'], "/productos", "/producto/<int:id>")
    try_add(['Usuarios', 'UsuariosResource', 'UsuarioResource', 'Usuario'], "/usuarios", "/usuario/<int:id>")
    try_add(['Valoraciones', 'ValoracionesResource'], "/valoraciones")

    # Si por alguna razón aún no están registrados, intentar import explícito
    # Esto garantiza que, si tienes main/resources/__init__.py, las clases se importen correctamente.
    try:
        # Forzar import de submódulos comunes para exponer errores de import temprano
        import main.resources.productos as _prod_mod  # noqa: F401
        import main.resources.pedidos as _ped_mod    # noqa: F401
        import main.resources.usuarios as _usr_mod   # noqa: F401
    except Exception:
        # No detener app aquí; los errores se deben revisar en logs.
        pass

    # ───────────────────────────────
    # Registrar blueprint de autenticación (auth)
    # ───────────────────────────────
    try:
        from main.auth.routes import auth as auth_blueprint
        app.register_blueprint(auth_blueprint)
    except Exception:
        pass

    # ───────────────────────────────
    # Ruta de salud y debug útil para desarrollo
    # ───────────────────────────────
    @app.route('/__health', methods=['GET'])
    def _health():
        return jsonify({"status": "ok"}), 200

    # Ruta de test POST rápida para comprobar que Flask acepta POST en el servidor
    @app.route('/__health_post_test', methods=['POST'])
    def _health_post_test():
        return jsonify({"ok": True}), 200

    # Imprimir mapa de rutas para debugging (seguro, no crítico)
    try:
        print("Rutas registradas:")
        for r in app.url_map.iter_rules():
            print(r)
    except Exception:
        pass

    return app
