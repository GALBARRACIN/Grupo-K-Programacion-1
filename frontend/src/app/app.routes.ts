// src/app/app.routes.ts
import { Routes } from '@angular/router';

import { InicioComponent }             from './pages/inicio/inicio.component';
import { GestionClientesComponent }    from './pages/gestion-clientes/gestion-clientes.component';
import { GestionMenuComponent }        from './pages/gestion-menu/gestion-menu.component';
import { MenuClienteComponent }        from './pages/menu-cliente/menu-cliente.component';
import { PromocionesComponent }        from './pages/promociones/promociones.component';
import { StockComponent }              from './pages/stock/stock.component';
import { RegistroComponent }           from './pages/registro/registro.component';
import { CarritoComponent }            from './pages/carrito/carrito.component';
import { CargarPedidoComponent }       from './pages/cargar-pedido/cargar-pedido.component';
import { CalificacionComponent }       from './pages/calificacion/calificacion.component';
import { HistorialPedidosComponent }   from './pages/historial-pedidos/historial-pedidos.component';
import { EstadoPedidoComponent }       from './pages/estado-pedido/estado-pedido.component';
import { DashboardPedidosComponent }   from './pages/dashboard-pedidos/dashboard-pedidos.component';
import { GestionUsuariosComponent }    from './pages/gestion-usuarios/gestion-usuarios.component';
import { LoginComponent }              from './pages/login/login.component';

import { authGuard }                   from './guards/auth.guard';

export const routes: Routes = [
  { path: '',                   redirectTo: 'inicio',           pathMatch: 'full' },
  { path: 'inicio',             component: InicioComponent,         title: 'Rotiseria La Sabrosa – Inicio' },

  // Rutas públicas
  { path: 'login',              component: LoginComponent,            title: 'Rotiseria La Sabrosa – Iniciar sesión' },
  { path: 'registro',           component: RegistroComponent,        title: 'Rotiseria La Sabrosa – Registro' },
  { path: 'promociones',        component: PromocionesComponent,     title: 'Rotiseria La Sabrosa – Promociones' },

  // Rutas que requieren autenticación
  { path: 'menu-cliente',       component: MenuClienteComponent,     title: 'Rotiseria La Sabrosa – Menú Cliente', canActivate: [authGuard] },
  { path: 'carrito',            component: CarritoComponent,         title: 'Rotiseria La Sabrosa – Carrito', canActivate: [authGuard] },
  { path: 'cargar-pedido',      component: CargarPedidoComponent,    title: 'Rotiseria La Sabrosa – Cargar Pedido', canActivate: [authGuard] },
  { path: 'historial',          component: HistorialPedidosComponent,title: 'Rotiseria La Sabrosa – Historial', canActivate: [authGuard] },
  { path: 'estado-pedido',      component: EstadoPedidoComponent,    title: 'Rotiseria La Sabrosa – Estado del Pedido', canActivate: [authGuard] },
  { path: 'calificacion',       component: CalificacionComponent,    title: 'Rotiseria La Sabrosa – Calificación', canActivate: [authGuard] },

  // Rutas administrativas o de gestión que deberían quedar protegidas
  { path: 'clientes',           component: GestionClientesComponent, title: 'Rotiseria La Sabrosa – Clientes', canActivate: [authGuard] },
  { path: 'gestion-usuarios',   component: GestionUsuariosComponent, title: 'Rotiseria La Sabrosa – Usuarios', canActivate: [authGuard] },
  { path: 'menu',               component: GestionMenuComponent,     title: 'Rotiseria La Sabrosa – Menú', canActivate: [authGuard] },
  { path: 'stock',              component: StockComponent,           title: 'Rotiseria La Sabrosa – Stock', canActivate: [authGuard] },
  { path: 'dashboard-pedidos',  component: DashboardPedidosComponent, title: 'Rotiseria La Sabrosa – Dashboard Pedidos', canActivate: [authGuard] },

  { path: '**',                 redirectTo: 'inicio' }
];
