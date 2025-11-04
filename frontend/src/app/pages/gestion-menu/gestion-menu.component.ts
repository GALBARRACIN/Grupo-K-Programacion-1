// frontend/src/app/pages/gestion-menu/gestion-menu.component.ts
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { finalize } from 'rxjs/operators';
import { ProductosService, Producto } from '../../services/productos.service';

@Component({
  standalone: true,
  selector: 'app-gestion-menu',
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './gestion-menu.component.html',
  styleUrls: ['./gestion-menu.component.css']
})
export class GestionMenuComponent implements OnInit {
  productos: Producto[] = [];
  cargando = false;
  errorMsg = '';

  // filtros / búsqueda
  q = '';
  categoria = '';
  page = 1;
  perPage = 12;
  pages = 0;
  total = 0;

  // formulario creación/edición
  isEditing = false;
  editingId: number | null = null;
  model: Partial<Producto> = {
    nombre: '',
    descripcion: '',
    precio: 0,
    categoria: '',
    cantidad: 0,
    unidad: 'unidad',
    imagen: null
  };

  // categorías (puede venir del backend; lista por defecto)
  categorias: string[] = ['Entrada', 'Plato principal', 'Postre', 'Bebida', 'Vegetariano', 'Promoción'];

  constructor(private productosSvc: ProductosService) {}

  ngOnInit(): void {
    this.listar();
    // intentar cargar categorías desde backend (si existe endpoint)
    this.productosSvc.listarCategorias().subscribe({
      next: (cats) => {
        if (cats && cats.length) {
          // unir y mantener únicas
          this.categorias = Array.from(new Set([...this.categorias, ...cats.filter(Boolean).map(String)]));
        }
      },
      error: () => {
        // no bloquear si falla
      }
    });
  }

  listar(page = 1): void {
    this.cargando = true;
    this.errorMsg = '';
    this.page = Math.max(1, page);

    this.productosSvc
      .list({
        page: this.page,
        per_page: this.perPage,
        q: this.q || undefined,
        categoria: this.categoria || undefined
      })
      .pipe(finalize(() => (this.cargando = false)))
      .subscribe({
        next: (res) => {
          this.productos = res.productos ?? [];
          this.total = res.total ?? this.productos.length;
          this.pages = res.pages ?? Math.max(1, Math.ceil(this.total / this.perPage));
          this.page = res.page ?? this.page;
        },
        error: (err) => {
          console.error('Error listando productos', err);
          this.errorMsg = err?.error?.message || err.message || 'Error listando productos';
        }
      });
  }

  aplicarFiltros(): void {
    this.listar(1);
  }

  limpiarFiltros(): void {
    this.q = '';
    this.categoria = '';
    this.listar(1);
  }

  iniciarCrear(): void {
    this.isEditing = false;
    this.editingId = null;
    this.model = { nombre: '', descripcion: '', precio: 0, categoria: '', cantidad: 0, unidad: 'unidad', imagen: null };
    // opcional: desplazar la vista al formulario
  }

  iniciarEdicion(p: Producto): void {
    this.isEditing = true;
    this.editingId = p.id ?? null;
    this.model = { ...p };
    if (this.model.precio == null) this.model.precio = 0;
    if (this.model.cantidad == null) this.model.cantidad = 0;
  }

  cancelarEdicion(): void {
    this.isEditing = false;
    this.editingId = null;
    this.model = { nombre: '', descripcion: '', precio: 0, categoria: '', cantidad: 0, unidad: 'unidad', imagen: null };
  }

  guardar(): void {
    this.errorMsg = '';

    if (!this.model.nombre || this.model.nombre.toString().trim() === '') {
      this.errorMsg = 'El nombre es obligatorio';
      return;
    }
    if (this.model.precio == null || Number.isNaN(Number(this.model.precio))) {
      this.errorMsg = 'El precio es obligatorio y debe ser numérico';
      return;
    }

    const payload: Partial<Producto> = {
      nombre: String(this.model.nombre).trim(),
      descripcion: this.model.descripcion ? String(this.model.descripcion) : '',
      precio: Number(this.model.precio),
      categoria: this.model.categoria ? String(this.model.categoria) : '',
      cantidad: typeof this.model.cantidad === 'number' ? this.model.cantidad : (this.model.cantidad ? Number(this.model.cantidad) : 0),
      unidad: this.model.unidad ? String(this.model.unidad) : 'unidad',
      imagen: this.model.imagen ?? null
    };

    if (this.isEditing && this.editingId) {
      this.productosSvc.update(this.editingId, payload).subscribe({
        next: (updated) => {
          const idx = this.productos.findIndex(x => x.id === updated.id);
          if (idx >= 0) this.productos[idx] = updated;
          else this.listar(this.page);
          this.cancelarEdicion();
        },
        error: (err) => {
          console.error('Error actualizando producto', err);
          this.errorMsg = err?.error?.message || 'No se pudo actualizar el producto';
        }
      });
      return;
    }

    // crear nuevo producto
    this.productosSvc.create(payload).subscribe({
      next: () => {
        this.listar(1);
        this.cancelarEdicion();
      },
      error: (err) => {
        console.error('Error creando producto', err);
        this.errorMsg = err?.error?.message || 'No se pudo crear el producto';
      }
    });
  }

  confirmarEliminar(p: Producto): void {
    if (!p.id) return;
    if (!confirm(`¿Eliminar producto "${p.nombre}"? (se marcará como inactivo)`)) return;
    this.productosSvc.remove(p.id).subscribe({
      next: () => {
        this.listar(this.page);
      },
      error: (err) => {
        console.error('Error eliminando producto', err);
        this.errorMsg = err?.error?.message || 'No se pudo eliminar el producto';
      }
    });
  }

  // Control de stock rápido desde gestión de menú (+1 / -1)
  ajustarCantidad(p: Producto, delta: number): void {
    if (!p.id) return;
    const nueva = (p.cantidad || 0) + delta;
    if (nueva < 0) return;
    this.productosSvc.update(p.id, { cantidad: nueva }).subscribe({
      next: (updated) => {
        p.cantidad = updated.cantidad;
      },
      error: (err) => {
        console.error('Error ajustando cantidad', err);
        this.errorMsg = err?.error?.message || 'Error ajustando cantidad';
      }
    });
  }

  /**
   * Subir imagen: recibe el Event del input file, extrae FileList de forma segura
   * y convierte la primera imagen a base64 (si se desea enviar FormData, implementar endpoint correspondiente y usar ProductosService.uploadImage)
   */
  subirImagen(event: Event | null): void {
    try {
      const input = event?.target as HTMLInputElement | null;
      const files = input?.files ?? null;
      if (!files || files.length === 0) return;
      const f = files[0];
      const reader = new FileReader();
      reader.onload = () => {
        // guardamos base64 en model.imagen; backend debe aceptar este formato o adaptar
        this.model.imagen = reader.result as string;
      };
      reader.readAsDataURL(f);
    } catch (e) {
      console.warn('Error leyendo archivo de imagen', e);
    }
  }

  irPagina(n: number): void {
    if (n < 1 || n > this.pages) return;
    this.listar(n);
  }
}
