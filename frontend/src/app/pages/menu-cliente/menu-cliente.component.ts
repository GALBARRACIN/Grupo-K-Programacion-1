// frontend/src/app/pages/menu-cliente/menu-cliente.component.ts
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ProductosService, Producto, PaginadoProductos } from '../../services/productos.service';
import { CarritoService } from '../../services/carrito.service';
import { ValoracionesService, Valoracion } from '../../services/valoraciones.service';

@Component({
  standalone: true,
  selector: 'app-menu-cliente',
  imports: [CommonModule, RouterModule, FormsModule],
  templateUrl: './menu-cliente.component.html',
  styleUrls: ['./menu-cliente.component.css']
})
export class MenuClienteComponent implements OnInit {
  productos: Producto[] = [];
  page = 1;
  perPage = 6;
  total = 0;
  pages = 0;
  cargando = false;
  errorMsg = '';

  // filtros: usamos qFiltro internamente; añadimos nombreFiltro por compatibilidad con plantilla
  qFiltro = '';
  nombreFiltro = ''; // alias / compatibilidad
  categoriaFiltro = '';
  sort: 'asc'|'desc' = 'asc';

  // estado para modal/visibilidad de valoraciones
  comentariosCurrent: Valoracion[] = [];
  comentariosLoading = false;
  comentariosProductoId: number | null = null;

  constructor(
    private productosService: ProductosService,
    private carritoSvc: CarritoService,
    private valorSvc: ValoracionesService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.cargarProductos();
  }

  // sincronizar nombreFiltro <-> qFiltro cuando sea necesario
  private syncFiltrosFromNombre(): void {
    if (this.nombreFiltro && !this.qFiltro) this.qFiltro = this.nombreFiltro;
  }

  cargarProductos(p?: number): void {
    if (p) this.page = p;
    this.cargando = true;
    this.errorMsg = '';

    // asegurar compatibilidad con plantilla que puede usar nombreFiltro
    this.syncFiltrosFromNombre();

    this.productosService.list({
      page: this.page,
      per_page: this.perPage,
      q: this.qFiltro || undefined,
      categoria: this.categoriaFiltro || undefined,
      sortby: this.sort
    }).subscribe({
      next: (res: PaginadoProductos) => {
        this.productos = res.productos ?? [];
        this.total = res.total ?? 0;
        this.pages = res.pages ?? 0;
        this.page = res.page ?? this.page;
        this.cargando = false;
      },
      error: (err) => {
        console.error(err);
        this.errorMsg = err?.error?.message || err.message || 'Error al cargar productos';
        this.cargando = false;
      }
    });
  }

  aplicarFiltros(): void { this.cargarProductos(1); }

  limpiarFiltros(): void {
    this.nombreFiltro = '';
    this.qFiltro = '';
    this.categoriaFiltro = '';
    this.sort = 'asc';
    this.aplicarFiltros();
  }

  irPagina(n: number): void {
    if (n < 1 || n > this.pages || n === this.page) return;
    this.cargarProductos(n);
  }

  paginaSiguiente(): void { if (this.page < this.pages) this.cargarProductos(this.page + 1); }
  paginaAnterior(): void { if (this.page > 1) this.cargarProductos(this.page - 1); }

  agregarAlCarrito(p: Producto, cantidad = 1): void {
    if (!p || p.id == null) return;
    this.carritoSvc.addItem({
      producto_id: p.id,
      cantidad,
      precio_unitario: (p as any).precio ?? (p as any).price ?? 0,
      nombre: (p as any).nombre ?? '',
      imagen: (p as any).imagen ?? ''
    });
    this.router.navigate(['/carrito']);
  }

  verValoraciones(productoId: number): void {
    if (!productoId) return;
    this.comentariosLoading = true;
    this.comentariosProductoId = productoId;
    this.comentariosCurrent = [];

    this.valorSvc.listarPorProducto(productoId).subscribe({
      next: (res: any) => {
        this.comentariosCurrent = (res && res.valoraciones) ? res.valoraciones : [];
        this.comentariosLoading = false;
      },
      error: (err: any) => {
        console.error('Error cargando valoraciones', err);
        this.comentariosCurrent = [];
        this.comentariosLoading = false;
        alert(err?.error?.message || 'No se pudieron cargar las valoraciones');
      }
    });
  }

  cerrarValoraciones(): void {
    this.comentariosProductoId = null;
    this.comentariosCurrent = [];
    this.comentariosLoading = false;
  }
}
