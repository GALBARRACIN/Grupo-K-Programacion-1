// frontend/src/app/pages/calificacion/calificacion.component.ts
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { finalize } from 'rxjs/operators';
import { PedidosService } from '../../services/pedidos.service';
import { ValoracionesService } from '../../services/valoraciones.service';
import { Pedido } from '../../services/pedidos.model';

type ValorUI = { puntuacion: number; comentario: string; sending: boolean; hover: number };

@Component({
  standalone: true,
  selector: 'app-calificacion',
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './calificacion.component.html',
  styleUrls: ['./calificacion.component.css']
})
export class CalificacionComponent implements OnInit {
  pedidos: Pedido[] = [];
  cargando = false;
  errorMsg = '';
  search = '';
  page = 1;
  perPage = 10;
  pages = 0;
  total = 0;

  // clave compuesta "pedidoId_productoId" para separar estados por fila
  valoracionesUI: { [key: string]: ValorUI } = {};

  constructor(
    private pedidosSvc: PedidosService,
    private valorSvc: ValoracionesService,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    // Si viene ?nueva=ID (navegado desde carrito), cargamos ese pedido en primer lugar
    this.route.queryParams.subscribe(params => {
      const nueva = params['nueva'];
      if (nueva) {
        const idNum = Number(nueva);
        if (!Number.isNaN(idNum)) {
          this.cargando = true;
          this.pedidosSvc.obtener(idNum).pipe(finalize(() => (this.cargando = false))).subscribe({
            next: (res: any) => {
              const p = this.normalizePedido(res);
              // insertar al principio para que se vea inmediatamente y evitar duplicados
              this.pedidos = [p, ...this.pedidos.filter(x => x.id !== p.id)];
              this.inicializarValoracionesParaPedido(p);
            },
            error: (err: any) => {
              console.warn('No se pudo obtener el pedido recien creado', err);
              this.listarMisPedidos(1);
            }
          });
          return;
        }
      }
      // Si no hay nuevo pedido, simplemente listamos normalmente
      this.listarMisPedidos(1);
    });
  }

  // pública para usarla desde la plantilla
  public keyFor(pedidoId: number | undefined | null, productoId: number): string {
    const pid = pedidoId == null ? 'nop' : String(pedidoId);
    return `${pid}_${productoId}`;
  }

  // Garantiza objeto UI para clave compuesta
  private ensureValorUIByKey(key: string): ValorUI {
    if (!this.valoracionesUI[key]) {
      this.valoracionesUI[key] = { puntuacion: 0, comentario: '', sending: false, hover: 0 };
    }
    return this.valoracionesUI[key];
  }

  // Normaliza campos de pedido para compatibilidad con distintos backends
  private normalizePedido(raw: any): Pedido {
    const p: any = { ...(raw || {}) };

    p.items = Array.isArray(p.items) ? p.items : (p.items_list || p.line_items || []);
    p.items = p.items.map((it: any) => {
      const producto_id = it.producto_id ?? it.product_id ?? null;
      const normalizedItem: any = {
        id: it.id,
        producto_id,
        cantidad: Number(it.cantidad) || 0,
        precio_unitario:
          (typeof it.precio_unitario !== 'undefined' && it.precio_unitario !== null)
            ? Number(it.precio_unitario)
            : (typeof it.price !== 'undefined' && it.price !== null) ? Number(it.price) : undefined,
        nombre: it.nombre ?? it.name ?? null,
        imagen: it.imagen ?? it.image ?? null,
        ...it
      };
      // añadir uiKey para uso en plantilla y estado independiente por fila
      normalizedItem.uiKey = this.keyFor(p.id, producto_id);
      return normalizedItem;
    });

    p.cliente_nombre =
      p.cliente_nombre ||
      p.cliente ||
      p.customer_name ||
      p.nombre_cliente ||
      (p.usuario && (p.usuario.nombre || p.usuario.name)) ||
      null;

    p.notas = p.notas || p.observaciones || p.notes || p.comentario || null;
    p.observaciones = p.observaciones || p.notas;

    p.total = (typeof p.total !== 'undefined' && p.total !== null)
      ? Number(p.total)
      : (typeof p.precio_total !== 'undefined' && p.precio_total !== null)
        ? Number(p.precio_total)
        : (typeof p.amount !== 'undefined' && p.amount !== null)
          ? Number(p.amount)
          : (typeof p.price !== 'undefined' && p.price !== null)
            ? Number(p.price)
            : null;

    p.fecha = p.fecha || p.created_at || p.createdAt || null;

    p.usuario = p.usuario || (p.usuario_id ? { id: p.usuario_id } : null);
    if (p.usuario) {
      p.usuario.nombre = p.usuario.nombre || p.usuario.name || null;
      p.usuario.name = p.usuario.name || p.usuario.nombre || null;
    } else if (p.usuario_id && typeof p.usuario_id === 'number') {
      p.usuario = { id: p.usuario_id, nombre: null };
    }

    return p as Pedido;
  }

  private inicializarValoracionesParaPedido(p: Pedido): void {
    for (const it of (p.items || [])) {
      if (it && typeof it.producto_id !== 'undefined' && it.producto_id !== null) {
        const key = this.keyFor(p.id, it.producto_id);
        this.ensureValorUIByKey(key);
      }
    }
  }

  listarMisPedidos(page = 1): void {
    this.cargando = true;
    this.errorMsg = '';
    this.page = page;

    if (this.search && this.search.trim()) {
      const q = this.search.trim();
      const asNum = Number(q);
      if (!Number.isNaN(asNum) && q !== '') {
        this.pedidosSvc.obtener(asNum).pipe(finalize(() => (this.cargando = false))).subscribe({
          next: (res: any) => {
            const normalized = this.normalizePedido(res);
            this.pedidos = [normalized];
            this.page = 1;
            this.pages = 1;
            this.total = 1;
            this.inicializarValoracionesParaPedido(normalized);
          },
          error: (err: any) => {
            console.error('Error buscando pedido por ID', err);
            this.errorMsg = err?.error?.message || 'Pedido no encontrado';
            this.pedidos = [];
          }
        });
        return;
      } else {
        const params: any = { page: this.page, per_page: this.perPage, nombre: q };
        this.pedidosSvc.listar(params).pipe(finalize(() => (this.cargando = false))).subscribe({
          next: (res: any) => {
            const rawList = res.pedidos || res.results || [];
            let normalized = rawList.map((r: any) => this.normalizePedido(r));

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
                  for (const p of this.pedidos) this.inicializarValoracionesParaPedido(p);
                },
                error: (err2: any) => {
                  console.error('Error fallback al listar pedidos', err2);
                  this.errorMsg = err2?.error?.message || 'Error en la búsqueda';
                }
              });
              return;
            }

            this.pedidos = normalized;
            this.page = res.page || page;
            this.pages = res.pages || Math.max(1, Math.ceil((normalized.length || 0) / this.perPage));
            this.total = res.total || normalized.length || 0;
            for (const p of this.pedidos) this.inicializarValoracionesParaPedido(p);
          },
          error: (err: any) => {
            console.error('Error buscando pedidos por nombre', err);
            this.errorMsg = err?.error?.message || 'Error en la búsqueda';
          }
        });
        return;
      }
    }

    const params: any = { page: this.page, per_page: this.perPage };
    this.pedidosSvc.listar(params).pipe(finalize(() => (this.cargando = false))).subscribe({
      next: (res: any) => {
        const raw = (res.pedidos || []);
        this.pedidos = raw.map((r: any) => this.normalizePedido(r));
        this.page = res.page || page;
        this.pages = res.pages || Math.max(1, Math.ceil((res.total || raw.length) / this.perPage));
        this.total = res.total || raw.length || 0;
        for (const p of this.pedidos) this.inicializarValoracionesParaPedido(p);
      },
      error: (err: any) => {
        console.error('Error cargando pedidos', err);
        this.errorMsg = err?.error?.message || 'Error cargando pedidos';
      }
    });
  }

  /* Interacciones de estrellas (hover / click) usando clave compuesta */
  onStarMouseEnter(pedidoId: number | undefined | null, productoId: number, starIndex: number) {
    const key = this.keyFor(pedidoId, productoId);
    const ui = this.ensureValorUIByKey(key);
    ui.hover = starIndex;
  }

  onStarMouseLeave(pedidoId: number | undefined | null, productoId: number) {
    const key = this.keyFor(pedidoId, productoId);
    const ui = this.ensureValorUIByKey(key);
    ui.hover = 0;
  }

  setPuntuacion(pedidoId: number | undefined | null, productoId: number, value: number) {
    const key = this.keyFor(pedidoId, productoId);
    const ui = this.ensureValorUIByKey(key);
    ui.puntuacion = value;
  }

  /* Accesibilidad teclado */
  onStarKeydown(event: KeyboardEvent, pedidoId: number | undefined | null, productoId: number, starValue: number) {
    const key = this.keyFor(pedidoId, productoId);
    const ui = this.ensureValorUIByKey(key);
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.setPuntuacion(pedidoId, productoId, starValue);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      const newVal = Math.max(1, (ui.puntuacion || 0) - 1);
      this.setPuntuacion(pedidoId, productoId, newVal);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      const newVal = Math.min(5, (ui.puntuacion || 0) + 1);
      this.setPuntuacion(pedidoId, productoId, newVal);
    }
  }

  publicarValoracion(pedidoId: number | undefined | null, productoId: number) {
    const key = this.keyFor(pedidoId, productoId);
    const ui = this.ensureValorUIByKey(key);
    if (!ui || !ui.puntuacion || ui.puntuacion < 1) {
      return alert('Seleccioná una puntuación (1-5) antes de publicar.');
    }
    ui.sending = true;

    // buscar pedido que contenga el item, preferentemente por pedidoId si lo pasamos
    let pedidoQueContiene: any = null;
    if (pedidoId) {
      pedidoQueContiene = this.pedidos.find(p => p.id === pedidoId);
    }
    if (!pedidoQueContiene) {
      pedidoQueContiene = this.pedidos.find(p => (p.items || []).some((it: any) => it.producto_id === productoId));
    }

    const payload: any = {
      producto_id: productoId,
      puntuacion: ui.puntuacion,
      comentario: ui.comentario || ''
    };
    if (pedidoQueContiene) payload.pedido_id = pedidoQueContiene.id;

    this.valorSvc.crear(payload).pipe(finalize(() => (ui.sending = false))).subscribe({
      next: () => {
        alert('Valoración publicada. Gracias!');
        ui.puntuacion = 0;
        ui.comentario = '';
      },
      error: (err: any) => {
        console.error('Error publicando valoración', err);
        alert(err?.error?.message || 'Error publicando valoración');
      }
    });
  }

  paginaAnterior() { if (this.page > 1) this.listarMisPedidos(this.page - 1); }
  paginaSiguiente() { if (this.page < this.pages) this.listarMisPedidos(this.page + 1); }
  irPagina(n: number) { if (n >= 1 && n <= this.pages) this.listarMisPedidos(n); }

  /* Helper público para la plantilla */
  formatCurrency(v?: number | null): string {
    const num = (v ?? 0);
    try {
      return num.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
    } catch {
      return '$ ' + num;
    }
  }
}
