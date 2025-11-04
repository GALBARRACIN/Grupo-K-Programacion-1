import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClientModule } from '@angular/common/http';
import { PedidosService } from '../../services/pedidos.service';
import { Pedido } from '../../services/pedidos.model';

interface ItemForm {
  producto_id: number;
  cantidad: number;
  precio_unitario?: number;
}

@Component({
  standalone: true,
  selector: 'app-cargar-pedido',
  imports: [
    CommonModule,
    FormsModule,
    HttpClientModule
  ],
  templateUrl: './cargar-pedido.component.html',
  styleUrls: ['./cargar-pedido.component.css']
})
export class CargarPedidoComponent {
  cliente = '';
  items: ItemForm[] = [];
  precioTotal: number | null = null;
  observaciones = '';
  cargando = false;
  successMsg = '';
  errorMsg = '';

  usuarioId: number | null = null;

  constructor(private pedidosSvc: PedidosService) {
    // intentar extraer usuarioId desde token (si existe) y usarlo como valor por defecto
    try {
      const token = localStorage.getItem('token') || '';
      if (token) {
        const parts = token.split('.');
        if (parts.length >= 2) {
          const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
          if (payload && payload.id) this.usuarioId = Number(payload.id);
        }
      }
    } catch (e) {
      this.usuarioId = null;
    }

    // inicializar con un item por defecto
    this.addItem();
  }

  addItem(): void {
    this.items.push({ producto_id: 0, cantidad: 1, precio_unitario: undefined });
  }

  removeItem(index: number): void {
    if (this.items.length <= 1) {
      this.items.splice(index, 1);
      if (this.items.length === 0) this.addItem();
      return;
    }
    this.items.splice(index, 1);
  }

  calcularTotalItems(): number | null {
    let sum = 0;
    let anyPrice = false;
    for (const it of this.items) {
      if (it.precio_unitario != null && !Number.isNaN(it.precio_unitario)) {
        anyPrice = true;
        sum += (it.precio_unitario || 0) * (it.cantidad || 0);
      }
    }
    return anyPrice ? sum : null;
  }

  private limpiarMensajes(): void {
    this.successMsg = '';
    this.errorMsg = '';
  }

  validar(): boolean {
    this.limpiarMensajes();
    if (!this.cliente || !this.cliente.trim()) {
      this.errorMsg = 'El nombre del cliente es obligatorio.';
      return false;
    }
    if (!this.items || this.items.length === 0) {
      this.errorMsg = 'Debe haber al menos un item en el pedido.';
      return false;
    }
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (it.producto_id == null || Number.isNaN(Number(it.producto_id))) {
        this.errorMsg = `El ID de producto en el item ${i + 1} es obligatorio.`;
        return false;
      }
      if (!it.cantidad || it.cantidad < 1) {
        this.errorMsg = `La cantidad en el item ${i + 1} debe ser 1 o mayor.`;
        return false;
      }
      if (it.precio_unitario != null && Number.isNaN(Number(it.precio_unitario))) {
        this.errorMsg = `El precio unitario en el item ${i + 1} no es válido.`;
        return false;
      }
    }
    return true;
  }

  onSubmit(e: Event): void {
    e.preventDefault();
    this.limpiarMensajes();

    if (!this.validar()) return;

    this.cargando = true;

    // construir body tipado con los campos que el backend espera:
    // items, direccion?, telefono?, usuario_id?, cliente_nombre?, notas?, total?
    const body: {
      items: { producto_id: number; cantidad: number; precio_unitario?: number }[];
      direccion?: string;
      telefono?: string;
      usuario_id?: number;
      cliente_nombre?: string;
      notas?: string;
      total?: number;
    } = {
      items: this.items.map(it => ({
        producto_id: Number(it.producto_id),
        cantidad: Number(it.cantidad),
        precio_unitario: it.precio_unitario != null ? Number(it.precio_unitario) : undefined
      })),
      direccion: undefined,
      telefono: undefined,
      usuario_id: this.usuarioId ?? undefined,
      cliente_nombre: this.cliente.trim() || undefined,
      notas: this.observaciones && this.observaciones.trim() ? this.observaciones.trim() : undefined
    };

    // determinar total: preferir precioTotal manual, si no calcular desde items
    if (this.precioTotal != null && !Number.isNaN(Number(this.precioTotal))) {
      body.total = Number(this.precioTotal);
    } else {
      const calc = this.calcularTotalItems();
      if (calc != null) body.total = calc;
    }

    // Llamada al servicio
    this.pedidosSvc.crear(body as any).subscribe({
      next: (res: Pedido) => {
        this.cargando = false;
        this.successMsg = `Pedido registrado correctamente (ID: ${res?.id ?? '—'})`;
        // limpiar formulario
        this.cliente = '';
        this.items = [];
        this.addItem();
        this.precioTotal = null;
        this.observaciones = '';
      },
      error: (err: any) => {
        this.cargando = false;
        console.error('Error creando pedido', err);
        this.errorMsg = err?.error?.message || err?.message || 'Error registrando pedido';
      }
    });
  }
}
