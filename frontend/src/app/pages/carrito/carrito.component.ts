// frontend/src/app/pages/carrito/carrito.component.ts
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Router } from '@angular/router';
import { CarritoService } from '../../services/carrito.service';
import { PedidosService } from '../../services/pedidos.service';

@Component({
  standalone: true,
  selector: 'app-carrito',
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './carrito.component.html',
  styleUrls: ['./carrito.component.css']
})
export class CarritoComponent implements OnInit {
  items: any[] = [];
  total = 0;
  enviando = false;

  // removidos: direccion, telefono
  // agregado: observaciones (conectable a dashboard y calificaciones)
  observaciones = '';

  constructor(
    private carritoSvc: CarritoService,
    private pedidosSvc: PedidosService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.refresh();
    this.carritoSvc.getCart().subscribe(arr => {
      this.items = arr;
      this.total = this.carritoSvc.getTotal();
    });
  }

  refresh() {
    this.items = this.carritoSvc.getSnapshot();
    this.total = this.carritoSvc.getTotal();
  }

  cambiarCantidad(it: any, delta: number) {
    const nueva = it.cantidad + delta;
    this.carritoSvc.updateItemCantidad(it.producto_id, nueva);
    this.refresh();
  }

  quitarItem(it: any) {
    this.carritoSvc.removeItem(it.producto_id);
    this.refresh();
  }

  vaciarCarrito() {
    if (!confirm('Vaciar carrito?')) return;
    this.carritoSvc.clearCart();
    this.refresh();
  }

  private getUserFromToken(): { usuario_id?: number | null; cliente_nombre?: string | null } {
    try {
      const token = localStorage.getItem('token') || '';
      if (!token) return { usuario_id: null, cliente_nombre: null };
      const parts = token.split('.');
      if (parts.length < 2) return { usuario_id: null, cliente_nombre: null };
      const payloadJson = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'));
      const payload = JSON.parse(payloadJson);
      return {
        usuario_id: typeof payload?.id === 'number' ? payload.id : (typeof payload?.usuario_id === 'number' ? payload.usuario_id : null),
        cliente_nombre: payload?.nombre || payload?.name || payload?.cliente_nombre || null
      };
    } catch (e) {
      console.warn('No se pudo decodificar token para usuario', e);
      return { usuario_id: null, cliente_nombre: null };
    }
  }

  confirmarCompra() {
    if (this.items.length === 0) { alert('El carrito está vacío'); return; }

    // Normalizamos items: aseguramos enviar precio_unitario cuando esté disponible
    const itemsPayload = this.items.map(it => ({
      producto_id: it.producto_id,
      cantidad: Number(it.cantidad) || 0,
      precio_unitario: (typeof it.precio_unitario !== 'undefined' && it.precio_unitario !== null)
        ? Number(it.precio_unitario)
        : (typeof it.price !== 'undefined' && it.price !== null) ? Number(it.price) : undefined
    }));

    // Intentamos obtener usuario_id y nombre desde el token (si existe)
    const user = this.getUserFromToken();

    const payload: any = {
      items: itemsPayload,
      // enviamos observaciones en lugar de direccion/telefono
      observaciones: this.observaciones || undefined,
      total: Number(this.total) || undefined
    };

    // agregar usuario si lo tenemos
    if (user.usuario_id) payload.usuario_id = user.usuario_id;
    // agregar nombre de cliente si lo tenemos y no viene de otro lado
    if (user.cliente_nombre) payload.cliente_nombre = user.cliente_nombre;

    console.log('confirmarCompra payload, token=', localStorage.getItem('token'), payload);

    this.enviando = true;
    this.pedidosSvc.crear(payload).subscribe({
      next: (res: any) => {
        this.enviando = false;
        console.log('Pedido creado response:', res);

        // Limpiar carrito localmente
        this.carritoSvc.clearCart();

        // Navegamos a calificacion pasando nueva id para forzar recarga
        const nuevaId = res?.id ?? res?.pedido_id ?? null;
        if (nuevaId) {
          this.router.navigate(['/calificacion'], { queryParams: { nueva: nuevaId } });
        } else {
          this.router.navigate(['/calificacion']);
        }
      },
      error: (err: any) => {
        this.enviando = false;
        console.error('Error al crear pedido', err);
        alert(err?.error?.message || 'Error al crear el pedido');
      }
    });
  }
}
