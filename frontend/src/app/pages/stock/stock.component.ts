// frontend/src/app/pages/stock/stock.component.ts
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { finalize } from 'rxjs/operators';
import { ProductosService, Producto } from '../../services/productos.service';
import { StockService, StockItem } from '../../services/stock.service';

@Component({
  standalone: true,
  selector: 'app-stock',
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './stock.component.html',
  styleUrls: ['./stock.component.css']
})
export class StockComponent implements OnInit {
  // Usamos los mismos modelos pero adaptamos campos si vienen desde /productos
  items: StockItem[] = [];
  cargando = false;
  errorMsg = '';

  // filtros / búsqueda
  q = '';
  categoria = '';
  minCantidad: number | null = null;

  // paginación
  page = 1;
  perPage = 12;
  pages = 0;
  total = 0;

  // edición inline (solo admin puede editar nombre, unidad, categoría)
  editingId: number | null = null;
  editModel: Partial<StockItem> = {};

  // listado de categorías (puede venir del backend; aquí un set por defecto)
  categorias: string[] = ['Carnes', 'Harinas', 'Lacteos', 'Bebidas', 'Verduleria'];

  // rol detectado en frontend (decodificando JWT del localStorage.token si existe)
  userRole: string = 'guest';

  // Inyectamos ProductosService para leer el stock desde la tabla products,
  // y StockService para operaciones que requieran endpoints de stock si existen.
  constructor(private productosSvc: ProductosService, private stockSvc: StockService) {}

  ngOnInit(): void {
    this.detectRoleFromToken();
    this.listar();
  }

  // Intenta decodificar un JWT guardado en localStorage bajo 'token' para obtener rol
  private detectRoleFromToken() {
    try {
      const raw = localStorage.getItem('token') || '';
      if (!raw) {
        const saved = localStorage.getItem('userRole');
        if (saved) this.userRole = saved;
        return;
      }
      const parts = raw.split('.');
      if (parts.length < 2) return;
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload && payload.rol) this.userRole = payload.rol;
    } catch (e) {
      console.warn('No fue posible decodificar token para rol', e);
    }
  }

  isAdmin(): boolean {
    return this.userRole === 'admin';
  }

  isEmployee(): boolean {
    return this.userRole === 'employee' || this.userRole === 'admin';
  }

  /**
   * LISTAR
   * Cambié la fuente de datos: ahora consulta GET /productos (ProductosService.list)
   * para que la vista de empleado use exactamente la misma tabla que la gestión de menú.
   * Mapeamos la respuesta (productos) a StockItem esperados por este componente.
   */
  listar(page = 1) {
    this.cargando = true;
    this.errorMsg = '';
    this.page = Math.max(1, page);

    // parámetros compatibles con /productos
    const params = {
      page: this.page,
      per_page: this.perPage,
      q: this.q || undefined,
      categoria: this.categoria || undefined
    };

    this.productosSvc.list(params)
      .pipe(finalize(() => (this.cargando = false)))
      .subscribe({
        next: (res) => {
          // ProductosService.list devuelve { productos, total, pages, page }
          const productos = (res as any).productos ?? [];
          this.items = productos.map((p: Producto) => this.productoToStockItem(p));
          this.total = res.total ?? this.items.length;
          this.pages = res.pages ?? Math.max(1, Math.ceil(this.total / this.perPage));
          // actualizar categorías dinámicamente si backend devolvió categorías implícitas
          const categoriasDesdeItems = Array.from(
            new Set(this.items.map(i => i.categoria).filter(Boolean).map(String))
          );
          if (categoriasDesdeItems.length) {
            this.categorias = Array.from(new Set([...this.categorias, ...categoriasDesdeItems]));
          }
        },
        error: (err) => {
          console.error('Error listando stock desde productos', err);
          this.errorMsg = err?.error?.message || err?.message || 'Error cargando stock';
        }
      });
  }

  // convierte un Producto (tabla products) a StockItem esperado por la vista
  private productoToStockItem(p: Producto): StockItem {
    return {
      id: p.id,
      nombre: p.nombre,
      descripcion: p.descripcion ?? '',
      cantidad: typeof p.cantidad === 'number' ? p.cantidad : (p.cantidad ? Number(p.cantidad) : 0),
      unidad: p.unidad ?? (p.unidad ? String(p.unidad) : 'unidad'),
      categoria: p.categoria ?? '',
      estado: p.estado ?? 'activo',
      // campos extra que la UI podría usar
      imagen: (p as any).imagen ?? ''
    } as StockItem;
  }

  // aplica filtros y resetea a página 1
  aplicarFiltros() {
    this.listar(1);
  }

  limpiarFiltros() {
    this.q = '';
    this.categoria = '';
    this.minCantidad = null;
    this.listar(1);
  }

  // iniciarEdicion habilita edición inline únicamente si el usuario es admin
  iniciarEdicion(it: StockItem) {
    if (!this.isAdmin()) {
      this.errorMsg = 'No estás autorizado para editar insumos';
      setTimeout(() => (this.errorMsg = ''), 3000);
      return;
    }
    this.editingId = it.id ?? null;
    this.editModel = { nombre: it.nombre, cantidad: it.cantidad, unidad: it.unidad, categoria: it.categoria };
  }

  cancelarEdicion() {
    this.editingId = null;
    this.editModel = {};
  }

  // Guardar edición completa: solo admin puede modificar nombre/unidad/categoria
  // Intentamos primero usar StockService.actualizar si existe; si no, usamos ProductosService.update
  guardarEdicion(it: StockItem) {
    if (!this.isAdmin()) {
      this.errorMsg = 'No estás autorizado para guardar cambios';
      setTimeout(() => (this.errorMsg = ''), 3000);
      return;
    }

    const payload: any = {};
    if (typeof this.editModel.nombre === 'string') payload.nombre = this.editModel.nombre;
    if (typeof this.editModel.cantidad === 'number') payload.cantidad = this.editModel.cantidad;
    if (typeof this.editModel.unidad === 'string') payload.unidad = this.editModel.unidad;
    if (typeof this.editModel.categoria === 'string') payload.categoria = this.editModel.categoria;

    this.cargando = true;
    const id = it.id!;
    // preferimos endpoint de stock si dispone de control; si no, fallback a productos
    this.stockSvc.actualizar(id, payload)
      .pipe(finalize(() => (this.cargando = false)))
      .subscribe({
        next: (updated) => {
          // actualizar lista local
          const idx = this.items.findIndex(x => x.id === updated.id);
          if (idx >= 0) this.items[idx] = { ...this.items[idx], ...updated };
          else this.listar(this.page);
          this.cancelarEdicion();
        },
        error: (err) => {
          // si falla (ej: endpoint stock no autorizado), intentamos actualizar via productos endpoint
          console.warn('StockService.update falló, intentando ProductosService.update', err);
          this.productosSvc.update(id, payload).subscribe({
            next: (updatedP) => {
              const idx = this.items.findIndex(x => x.id === updatedP.id);
              if (idx >= 0) this.items[idx] = this.productoToStockItem(updatedP);
              else this.listar(this.page);
              this.cancelarEdicion();
            },
            error: (err2) => {
              console.error('Error actualizando insumo (ambos endpoints):', err2);
              this.errorMsg = err2?.error?.message || 'No se pudo actualizar';
            }
          });
        }
      });
  }

  /**
   * ajustarCantidad
   * Empleados y admins pueden sumar/restar cantidad con delta.
   * Usamos primero StockService.ajustar; si no está permitido, usamos ProductosService.update con campo cantidad.
   */
  ajustarCantidad(it: StockItem, delta: number) {
    const nueva = (it.cantidad || 0) + delta;
    if (nueva < 0) return;
    this.cargando = true;

    this.stockSvc.ajustar(it.id!, { delta })
      .pipe(finalize(() => (this.cargando = false)))
      .subscribe({
        next: (updated) => {
          it.cantidad = updated.cantidad;
        },
        error: (err) => {
          console.warn('Stock adjust falló, intentando via ProductosService.update', err);
          // fallback: actualizar producto cantidad directamente
          this.productosSvc.update(it.id!, { cantidad: nueva }).subscribe({
            next: (updatedP) => {
              it.cantidad = updatedP.cantidad;
            },
            error: (err2) => {
              console.error('Error ajustando cantidad via productos:', err2);
              this.errorMsg = err2?.error?.message || 'Error ajustando cantidad';
            }
          });
        }
      });
  }

  // Para admins: setear cantidad exacta (usa stockSvc.ajustar con { cantidad, mode: 'set' } o productos.update)
  setCantidadExacta(it: StockItem, cantidad: number) {
    if (!this.isAdmin()) {
      this.errorMsg = 'No estás autorizado para fijar cantidades exactas';
      setTimeout(() => (this.errorMsg = ''), 3000);
      return;
    }
    if (cantidad < 0) return;
    this.cargando = true;
    this.stockSvc.ajustar(it.id!, { cantidad, mode: 'set' } as any)
      .pipe(finalize(() => (this.cargando = false)))
      .subscribe({
        next: (updated) => {
          it.cantidad = updated.cantidad;
        },
        error: (err) => {
          console.warn('Stock set falló, intentando via ProductosService.update', err);
          this.productosSvc.update(it.id!, { cantidad }).subscribe({
            next: (updatedP) => {
              it.cantidad = updatedP.cantidad;
            },
            error: (err2) => {
              console.error('Error seteando cantidad via productos:', err2);
              this.errorMsg = err2?.error?.message || 'Error seteando cantidad';
            }
          });
        }
      });
  }

  // Eliminar lógico (solo admin) -> intentar en stock endpoint y fallback a products endpoint
  eliminarItem(it: StockItem) {
    if (!this.isAdmin()) {
      this.errorMsg = 'No estás autorizado para eliminar insumos';
      setTimeout(() => (this.errorMsg = ''), 3000);
      return;
    }
    if (!it.id) return;
    if (!confirm(`¿Marcar como inactivo el insumo "${it.nombre}"?`)) return;
    this.cargando = true;

    this.stockSvc.remove(it.id)
      .pipe(finalize(() => (this.cargando = false)))
      .subscribe({
        next: () => this.listar(this.page),
        error: (err) => {
          console.warn('Stock remove falló, intentando ProductosService.delete', err);
          this.productosSvc.remove(it.id!).subscribe({
            next: () => this.listar(this.page),
            error: (err2) => {
              console.error('Error eliminando insumo en ambos endpoints:', err2);
              this.errorMsg = err2?.error?.message || 'Error eliminando insumo';
            }
          });
        }
      });
  }

  irPagina(n: number) {
    if (n < 1 || n > this.pages) return;
    this.listar(n);
  }
}
