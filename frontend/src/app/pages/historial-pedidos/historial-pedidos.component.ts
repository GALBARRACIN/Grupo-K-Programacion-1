// frontend/src/app/pages/historial-pedidos/historial-pedidos.component.ts
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { PedidosService } from '../../services/pedidos.service';
import { Pedido } from '../../services/pedidos.model';

/**
 * Tipos locales (permiten null donde el backend puede devolver null)
 * He eliminado el campo 'contacto' según tu pedido.
 */
interface ItemPedidoLocal {
  producto_id?: number;
  nombre?: string | null;
  cantidad?: number | null;
  precio?: number | null;
  [key: string]: any;
}

interface PedidoLocal {
  id?: number;
  numero?: string | null;
  cliente?: string | null;
  fecha?: string | null;
  total?: number | null;
  estado?: string | null;
  items?: ItemPedidoLocal[];
  direccion?: string | null;
  [key: string]: any;
}

@Component({
  standalone: true,
  selector: 'app-historial-pedidos',
  imports: [CommonModule, FormsModule],
  templateUrl: './historial-pedidos.component.html',
  styleUrls: ['./historial-pedidos.component.css']
})
export class HistorialPedidosComponent implements OnInit {
  pedidos: PedidoLocal[] = [];
  cargando = false;
  errorMsg = '';
  page = 1;
  perPage = 12;
  pages = 0;
  total = 0;

  // búsqueda / filtros
  q = '';

  // detalle / edición
  selectedPedido: PedidoLocal | null = null;
  editing = false;
  editModel: Partial<PedidoLocal> = {};

  constructor(private pedidosSvc: PedidosService) {}

  ngOnInit(): void {
    this.listar();
  }

  private normalizeItem(it: any): ItemPedidoLocal {
    return {
      producto_id: it.producto_id ?? it.product_id ?? it.id ?? undefined,
      nombre: it.nombre ?? it.name ?? null,
      cantidad: typeof it.cantidad === 'number' ? it.cantidad : (it.cantidad ? Number(it.cantidad) : 0),
      precio:
        typeof it.precio === 'number'
          ? it.precio
          : typeof it.precio_unitario === 'number'
          ? it.precio_unitario
          : it.precio_unitario
          ? Number(it.precio_unitario)
          : null,
      ...it
    };
  }

  // Normalización sin repetir 'items' y sin usar 'contacto'
  private normalizePedido(p: Pedido): PedidoLocal {
    const cliente =
      p.cliente ??
      p.cliente_nombre ??
      p.nombre_cliente ??
      p.customer_name ??
      (p.usuario && (p.usuario.nombre ?? p.usuario.name)) ??
      null;

    const fecha = p.fecha ?? p.created_at ?? p.createdAt ?? null;
    const total = p.total ?? p.precio_total ?? p.amount ?? p.price ?? null;
    const direccion = p.direccion ?? null;

    const itemsRaw = p.items || [];
    const items: ItemPedidoLocal[] = Array.isArray(itemsRaw) ? itemsRaw.map((it: any) => this.normalizeItem(it)) : [];

    return {
      id: p.id,
      numero: p.id != null ? String(p.id).padStart(3, '0') : undefined,
      cliente,
      fecha,
      total,
      estado: p.estado ?? null,
      direccion,
      items
    } as PedidoLocal;
  }

  listar(page = 1) {
    this.cargando = true;
    this.errorMsg = '';
    this.page = Math.max(1, page);

    const params: { page?: number; per_page?: number; nombre?: string } = {
      page: this.page,
      per_page: this.perPage
    };
    if (this.q) params.nombre = this.q;

    this.pedidosSvc
      .listar(params)
      .pipe(finalize(() => (this.cargando = false)))
      .subscribe({
        next: (res) => {
          const rawPedidos = res.pedidos || [];
          this.pedidos = rawPedidos.map((p) => this.normalizePedido(p as Pedido));
          this.total = res.total ?? this.pedidos.length;
          this.pages = res.pages ?? Math.max(1, Math.ceil(this.total / this.perPage));
        },
        error: (err: any) => {
          console.error('Error listando pedidos', err);
          this.errorMsg = err?.message || err?.error?.message || 'Error cargando pedidos';
        }
      });
  }

  buscar() {
    this.listar(1);
  }

  limpiarBusqueda() {
    this.q = '';
    this.listar(1);
  }

  verDetalle(p: PedidoLocal) {
    if (!p.id) return;
    this.selectedPedido = null;
    this.cargando = true;
    this.pedidosSvc
      .obtener(p.id)
      .pipe(finalize(() => (this.cargando = false)))
      .subscribe({
        next: (detalle: any) => {
          this.selectedPedido = this.normalizePedido(detalle as Pedido);
          this.editing = false;
          this.editModel = {};
        },
        error: (err: any) => {
          console.error('Error obteniendo detalle', err);
          this.errorMsg = err?.message || err?.error?.message || 'Error obteniendo detalle';
        }
      });
  }

  iniciarEdicion(p: PedidoLocal) {
    this.selectedPedido = p;
    this.editing = true;
    this.editModel = {
      estado: p.estado ?? undefined,
      direccion: p.direccion ?? undefined
    };
  }

  cancelarEdicion() {
    this.editing = false;
    this.editModel = {};
  }

  guardarEdicion() {
    if (!this.selectedPedido || !this.selectedPedido.id) return;
    const id = this.selectedPedido.id;
    this.cargando = true;
    this.pedidosSvc
      .actualizar(id, this.editModel as any)
      .pipe(finalize(() => (this.cargando = false)))
      .subscribe({
        next: (updated: any) => {
          const norm = this.normalizePedido(updated as Pedido);
          const idx = this.pedidos.findIndex((x) => x.id === norm.id);
          if (idx >= 0) this.pedidos[idx] = { ...this.pedidos[idx], ...norm };
          this.selectedPedido = { ...this.selectedPedido, ...norm };
          this.cancelarEdicion();
        },
        error: (err: any) => {
          console.error('Error guardando pedido', err);
          this.errorMsg = err?.message || err?.error?.message || 'No se pudo guardar';
        }
      });
  }

  confirmarEliminar(p: PedidoLocal) {
    if (!p.id) return;
    if (!confirm(`¿Eliminar pedido #${p.id} de ${p.cliente ?? 'cliente'}? Esta acción es irreversible.`)) return;
    this.cargando = true;
    this.pedidosSvc
      .eliminar(p.id)
      .pipe(finalize(() => (this.cargando = false)))
      .subscribe({
        next: () => {
          this.pedidos = this.pedidos.filter((x) => x.id !== p.id);
          this.total = Math.max(0, this.total - 1);
        },
        error: (err: any) => {
          console.error('Error eliminando pedido', err);
          this.errorMsg = err?.message || err?.error?.message || 'No se pudo eliminar';
        }
      });
  }

  irPagina(n: number) {
    if (n < 1 || n > this.pages) return;
    this.listar(n);
  }
}
