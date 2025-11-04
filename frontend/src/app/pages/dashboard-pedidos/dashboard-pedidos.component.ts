// frontend/src/app/pages/dashboard-pedidos/dashboard-pedidos.component.ts
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { PedidosService } from '../../services/pedidos.service';
import { Pedido } from '../../services/pedidos.model';

@Component({
  standalone: true,
  selector: 'app-dashboard-pedidos',
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './dashboard-pedidos.component.html',
  styleUrls: ['./dashboard-pedidos.component.css']
})
export class DashboardPedidosComponent implements OnInit {
  pedidos: Pedido[] = [];
  cargando = false;
  errorMsg = '';
  search = '';
  page = 1;
  perPage = 6; // reducido a 6 "cuadritos" por página
  pages = 0;
  total = 0;

  // rol detectado en frontend (para mostrar/ocultar controles)
  role: string | null = null;

  constructor(private pedidosSvc: PedidosService) {}

  ngOnInit(): void {
    this.detectRole();
    this.cargarPedidos();
  }

  private detectRole(): void {
    try {
      const token = localStorage.getItem('token') || '';
      if (!token) { this.role = null; return; }
      const parts = token.split('.');
      if (parts.length < 2) { this.role = null; return; }
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
      this.role = payload?.rol || null;
    } catch (e) {
      this.role = null;
    }
  }

  // Normaliza campos para asegurar que la UI muestre cliente_nombre y observaciones
  private normalizePedido(raw: any): Pedido {
    const p: any = { ...(raw || {}) };

    // items: asegurar array y normalizar cada item (producto_id, cantidad, precio_unitario, nombre)
    p.items = Array.isArray(p.items) ? p.items : (p.items_list || p.line_items || []);
    p.items = p.items.map((it: any) => {
      return {
        id: it.id,
        producto_id: it.producto_id ?? it.product_id ?? null,
        cantidad: Number(it.cantidad) || 0,
        precio_unitario: (typeof it.precio_unitario !== 'undefined' && it.precio_unitario !== null) ? Number(it.precio_unitario) : undefined,
        nombre: it.nombre ?? it.name ?? null,
        imagen: it.imagen ?? it.image ?? null,
        ...it
      };
    });

    // nombre del cliente: distintos backends pueden usar distintos campos
    p.cliente_nombre =
      p.cliente_nombre ||
      p.cliente ||
      p.customer_name ||
      p.nombre_cliente ||
      (p.usuario && (p.usuario.nombre || p.usuario.name)) ||
      (typeof p.usuario_id === 'number' ? undefined : undefined) ||
      null;

    // observaciones / notas
    p.observaciones = p.observaciones || p.notas || p.notes || p.comentario || null;

    // total: distintos nombres posibles
    p.total = (typeof p.total !== 'undefined' && p.total !== null) ? Number(p.total)
             : (typeof p.precio_total !== 'undefined' && p.precio_total !== null) ? Number(p.precio_total)
             : (typeof p.amount !== 'undefined' && p.amount !== null) ? Number(p.amount)
             : (typeof p.price !== 'undefined' && p.price !== null) ? Number(p.price)
             : null;

    // fecha / created
    p.fecha = p.fecha || p.created_at || p.createdAt || null;

    // usuario object: asegurar nombre alias
    p.usuario = p.usuario || (p.usuario_id ? { id: p.usuario_id } : null);
    if (p.usuario) {
      p.usuario.nombre = p.usuario.nombre || p.usuario.name || null;
      p.usuario.name = p.usuario.name || p.usuario.nombre || null;
    }

    return p as Pedido;
  }

  cargarPedidos(page = 1): void {
    this.cargando = true;
    this.errorMsg = '';
    this.page = page;

    // Si hay texto en search, manejamos búsqueda por ID numérico o por nombre
    if (this.search && this.search.trim()) {
      const q = this.search.trim();
      const asNum = Number(q);
      if (!Number.isNaN(asNum) && q !== '') {
        // búsqueda por ID: pedir recurso individual y mostrarlo como lista de 1
        this.pedidosSvc.obtener(asNum).subscribe({
          next: (res: any) => {
            this.pedidos = [this.normalizePedido(res)];
            this.page = 1;
            this.pages = 1;
            this.total = 1;
            this.cargando = false;
          },
          error: (err: any) => {
            console.error('Error buscando pedido por ID', err);
            this.errorMsg = err?.error?.message || 'Pedido no encontrado';
            this.pedidos = [];
            this.cargando = false;
          }
        });
        return;
      } else {
        // búsqueda por nombre/texto: pasamos parámetro al listar si backend lo soporta
        const params: any = { page: this.page, per_page: this.perPage, nombre: q };
        this.pedidosSvc.listar(params).subscribe({
          next: (res: any) => {
            // si backend devuelve lista, normalizamos
            const rawList = res.pedidos || res.results || [];
            let normalized = rawList.map((r: any) => this.normalizePedido(r));

            // Si backend returned empty list for nombre, fallback: fetch without filter and filter client-side
            if (!rawList.length) {
              this.pedidosSvc.listar({ page: 1, per_page: 200 } as any).subscribe({
                next: (r2: any) => {
                  const all = (r2.pedidos || []).map((x: any) => this.normalizePedido(x));
                  normalized = all.filter((it: any) => {
                    const texto = ((it.cliente_nombre || it.usuario?.nombre || it.usuario?.name || '')).toString().toLowerCase();
                    return texto.includes(q.toLowerCase());
                  });
                  this.pedidos = normalized.slice(0, this.perPage);
                  this.page = 1;
                  this.pages = Math.max(1, Math.ceil(normalized.length / this.perPage));
                  this.total = normalized.length;
                  this.cargando = false;
                },
                error: (err2: any) => {
                  console.error('Error fallback al listar pedidos', err2);
                  this.errorMsg = err2?.error?.message || 'Error en la búsqueda';
                  this.cargando = false;
                }
              });
              return;
            }

            this.pedidos = normalized;
            this.page = res.page || page;
            this.pages = res.pages || Math.max(1, Math.ceil((normalized.length || 0) / this.perPage));
            this.total = res.total || normalized.length || 0;
            this.cargando = false;
          },
          error: (err: any) => {
            console.error('Error buscando pedidos por nombre', err);
            this.errorMsg = err?.error?.message || 'Error en la búsqueda';
            this.cargando = false;
          }
        });
        return;
      }
    }

    // Sin búsqueda: listado normal con perPage reducido
    const params: any = { page: this.page, per_page: this.perPage };
    this.pedidosSvc.listar(params).subscribe({
      next: (res: any) => {
        const raw = (res.pedidos || []);
        this.pedidos = raw.map((r: any) => this.normalizePedido(r));
        this.page = res.page || page;
        this.pages = res.pages || Math.max(1, Math.ceil((res.total || raw.length) / this.perPage));
        this.total = res.total || raw.length || 0;
        this.cargando = false;
      },
      error: (err: any) => {
        console.error('Error cargando pedidos', err);
        this.errorMsg = err?.error?.message || 'Error cargando pedidos';
        this.cargando = false;
      }
    });
  }

  buscar(): void {
    this.cargarPedidos(1);
  }

  limpiarBusqueda(): void {
    this.search = '';
    this.cargarPedidos(1);
  }

  cambiarEstado(pedidoId: number | undefined, nuevoEstado: string): void {
    if (!pedidoId) return;
    if (!(this.role === 'employee' || this.role === 'admin')) return;
    if (!confirm(`Cambiar estado del pedido ${pedidoId} a "${nuevoEstado}"?`)) return;
    this.pedidosSvc.actualizar(pedidoId, { estado: nuevoEstado }).subscribe({
      next: () => {
        this.cargarPedidos(this.page);
      },
      error: (err: any) => {
        console.error('Error cambiando estado', err);
        alert(err?.error?.message || 'No se pudo cambiar el estado');
      }
    });
  }

  estadoBadgeText(estado: string | undefined | null): string {
    if (!estado) return 'Pendiente';
    switch (estado) {
      case 'preparacion': return 'En preparación';
      case 'listo': return 'Listo';
      case 'entregado': return 'Entregado';
      default: return estado;
    }
  }

  badgeClass(estado: string | undefined | null): string {
    switch (estado) {
      case 'preparacion': return 'badge bg-warning text-dark';
      case 'listo': return 'badge bg-info text-dark';
      case 'entregado': return 'badge bg-success';
      default: return 'badge bg-secondary';
    }
  }

  irPagina(n: number): void {
    if (n < 1 || n > this.pages || n === this.page) return;
    this.cargarPedidos(n);
  }
}
