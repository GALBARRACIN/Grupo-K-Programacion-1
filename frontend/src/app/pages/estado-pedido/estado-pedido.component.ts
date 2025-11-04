// frontend/src/app/pages/estado-pedido/estado-pedido.component.ts
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, ActivatedRoute } from '@angular/router';
import { PedidosService } from '../../services/pedidos.service';
import { Pedido } from '../../services/pedidos.model';
import { finalize } from 'rxjs/operators';

type UserToken = { id?: number; email?: string; rol?: string; role?: string; [k: string]: any } | null;

@Component({
  standalone: true,
  selector: 'app-estado-pedido',
  imports: [
    CommonModule,
    RouterLink
  ],
  templateUrl: './estado-pedido.component.html',
  styleUrls: ['./estado-pedido.component.css']
})
export class EstadoPedidoComponent implements OnInit {
  pedidos: Pedido[] = [];
  cargando = false;
  errorMsg = '';
  page = 1;
  pages = 0;
  total = 0;

  // detalle de pedido seleccionado (vista cliente)
  detallePedido: Pedido | null = null;
  mostrandoDetalle = false;

  // rol del usuario en frontend (cliente | employee | admin | null)
  role: string | null = null;
  userId: number | null = null;

  constructor(private pedidosSvc: PedidosService, private route: ActivatedRoute) {}

  ngOnInit(): void {
    this.extractUser();
    const idParam = this.route.snapshot.queryParamMap.get('id');
    if (idParam) {
      const id = Number(idParam);
      if (!Number.isNaN(id)) {
        this.mostrarDetallePorId(id);
        return;
      }
    }
    this.cargarSegunRol();
  }

  private extractUser(): void {
    try {
      const token = localStorage.getItem('token') || '';
      if (!token) { this.role = null; this.userId = null; return; }
      const parts = token.split('.');
      if (parts.length < 2) { this.role = null; this.userId = null; return; }
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
      // algunos tokens usan 'rol' otros 'role'
      this.role = (payload?.rol || payload?.role || null);
      this.userId = typeof payload?.id === 'number' ? payload.id : (typeof payload?.usuario_id === 'number' ? payload.usuario_id : null);
    } catch (e) {
      this.role = null;
      this.userId = null;
      console.warn('No se pudo parsear token en extractUser', e);
    }
  }

  // Carga: cliente ve solo sus pedidos; employee/admin ven todos con controles
  cargarSegunRol(page = 1): void {
    this.cargando = true;
    this.errorMsg = '';
    this.page = Math.max(1, page);

    const handleSuccess = (res: any) => {
      this.pedidos = res.pedidos || [];
      this.page = res.page || this.page;
      this.pages = res.pages ?? Math.max(1, Math.ceil((res.total || this.pedidos.length) / 20));
      this.total = res.total ?? this.pedidos.length;
      this.cargando = false;
    };

    const handleError = (err: any, ctx: string) => {
      console.error('Error listando pedidos', ctx, err);
      this.errorMsg = err?.error?.message || 'Error cargando pedidos';
      this.cargando = false;
    };

    if (this.role === 'employee' || this.role === 'admin') {
      this.pedidosSvc.listar({ page: this.page, per_page: 20 }).pipe(finalize(() => { /* no-op here, handlers set cargando */ })).subscribe({
        next: (res: any) => handleSuccess(res),
        error: (err: any) => handleError(err, 'employee/admin')
      });
      return;
    }

    // cliente
    if (this.userId) {
      this.pedidosSvc.listar({ usuario_id: this.userId, page: this.page, per_page: 50 }).subscribe({
        next: (res: any) => handleSuccess(res),
        error: (err: any) => handleError(err, 'cliente')
      });
      return;
    }

    // anónimo / sin token: intentamos listar sin filtro
    this.pedidosSvc.listar({ page: this.page, per_page: 50 }).subscribe({
      next: (res: any) => handleSuccess(res),
      error: (err: any) => handleError(err, 'anon')
    });
  }

  mostrarDetallePorId(id: number): void {
    this.cargando = true;
    this.errorMsg = '';
    this.pedidosSvc.obtener(id).pipe(finalize(() => { /* cargando será ajustado en handlers */ })).subscribe({
      next: (res: any) => {
        this.detallePedido = res;
        this.mostrandoDetalle = true;
        this.cargando = false;
      },
      error: (err: any) => {
        console.error('Error obteniendo detalle pedido', err);
        this.errorMsg = err?.error?.message || 'Pedido no encontrado';
        this.cargando = false;
      }
    });
  }

  // Sólo empleado/admin podrán invocar cambiarEstado desde la lista (no visible para cliente)
  cambiarEstado(pedidoId: number, nuevoEstado: string): void {
    if (!(this.role === 'employee' || this.role === 'admin')) return;
    if (!confirm(`Cambiar estado del pedido ${pedidoId} a "${nuevoEstado}"?`)) return;
    this.pedidosSvc.actualizar(pedidoId, { estado: nuevoEstado }).subscribe({
      next: () => {
        // refrescar: si estamos mostrando detalle del mismo pedido, recargar detalle; sino refrescar lista actual
        if (this.mostrandoDetalle && this.detallePedido && this.detallePedido.id === pedidoId) {
          this.mostrarDetallePorId(pedidoId);
        } else {
          this.cargarSegunRol(this.page);
        }
      },
      error: (err: any) => {
        console.error('Error cambiando estado', err);
        alert(err?.error?.message || 'No se pudo cambiar el estado');
      }
    });
  }

  volverListado(): void {
    this.mostrandoDetalle = false;
    this.detallePedido = null;
    this.cargarSegunRol(this.page);
  }

  // helpers para vista cliente: determina índice de estado para mostrar highlight
  estadoIndex(estado: string | null | undefined): number {
    const orden = ['pendiente', 'preparacion', 'listo', 'entregado'];
    const s = (estado || '').toString().toLowerCase();
    const idx = orden.indexOf(s);
    return idx >= 0 ? idx : 0;
  }

  // badge class ahora coincide con las clases CSS locales (estado-pendiente, estado-preparacion, etc.)
  badgeClassForEstado(estado: string | null | undefined): string {
    if (!estado) return 'estado-pendiente';
    const s = estado.toString().toLowerCase();
    if (s.includes('prep')) return 'estado-preparacion';
    if (s.includes('list')) return 'estado-listo';
    if (s.includes('entreg')) return 'estado-entregado';
    if (s.includes('pend')) return 'estado-pendiente';
    return 'estado-pendiente';
  }

  // Formatea números a moneda (usado por la plantilla)
  formatCurrency(v?: number | null): string {
    const num = Number(v ?? 0);
    try {
      return num.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
    } catch {
      return '$ ' + num.toFixed(2);
    }
  }
}
