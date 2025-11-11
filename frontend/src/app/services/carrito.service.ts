// frontend/src/app/services/carrito.service.ts
import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { ItemPedido } from './pedidos.model';

const KEY = 'mi_carrito_v1';

@Injectable({ providedIn: 'root' })
export class CarritoService {
  // uso string keys internamente para evitar problemas al usar índices numéricos en objetos
  private map: { [productoId: string]: ItemPedido } = {};
  private subj = new BehaviorSubject<ItemPedido[]>(this.load());

  private save() {
    const arr = Object.values(this.map);
    try {
      localStorage.setItem(KEY, JSON.stringify(arr));
    } catch (e) {
      console.warn('Carrito: no se pudo guardar en localStorage', e);
    }
    this.subj.next(arr);
  }

  private load(): ItemPedido[] {
    try {
      const raw = localStorage.getItem(KEY);
      const arr = raw ? JSON.parse(raw) as ItemPedido[] : [];
      this.map = {};
      for (const it of arr) {
        const pid = String(it.producto_id);
        // spread primero y luego normalizar/forzar tipos evita duplicar claves en el objeto resultante
        this.map[pid] = {
          ...it,
          producto_id: Number(it.producto_id),
          cantidad: Number(it.cantidad) || 0,
          precio_unitario: typeof it.precio_unitario !== 'undefined' && it.precio_unitario !== null ? Number(it.precio_unitario) : 0,
          nombre: it.nombre,
          imagen: it.imagen
        };
      }
      // asegurar que el subject emita la versión cargada
      setTimeout(() => this.subj.next(Object.values(this.map)), 0);
      return Object.values(this.map);
    } catch (e) {
      console.warn('Carrito: error cargando desde localStorage', e);
      this.map = {};
      return [];
    }
  }

  getCart() { return this.subj.asObservable(); }
  getSnapshot() { return Object.values(this.map); }

  addItem(item: { producto_id: number; cantidad?: number; precio_unitario?: number; nombre?: string; imagen?: string }) {
    const pid = String(item.producto_id);
    const cant = Number(item.cantidad ?? 1);
    const precio_unitario = typeof item.precio_unitario !== 'undefined' && item.precio_unitario !== null
      ? Number(item.precio_unitario)
      : 0;

    if (this.map[pid]) {
      this.map[pid].cantidad = (Number(this.map[pid].cantidad) || 0) + cant;
      // actualizar precio si se pasa uno nuevo
      if (precio_unitario) this.map[pid].precio_unitario = precio_unitario;
    } else {
      this.map[pid] = {
        producto_id: Number(item.producto_id),
        cantidad: cant,
        precio_unitario,
        nombre: item.nombre,
        imagen: item.imagen
      };
    }
    this.save();
  }

  updateItemCantidad(producto_id: number, cantidad: number) {
    const pid = String(producto_id);
    if (!this.map[pid]) return;
    if (cantidad <= 0) {
      delete this.map[pid];
    } else {
      this.map[pid].cantidad = Number(cantidad);
    }
    this.save();
  }

  removeItem(producto_id: number) {
    const pid = String(producto_id);
    delete this.map[pid];
    this.save();
  }

  clearCart() {
    this.map = {};
    this.save();
  }

  getTotal() {
    return Object.values(this.map).reduce((s, it) => s + ((Number(it.precio_unitario || 0)) * Number(it.cantidad || 0)), 0);
  }
}
