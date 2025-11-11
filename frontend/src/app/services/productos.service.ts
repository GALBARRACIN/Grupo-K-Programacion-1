// frontend/src/app/services/productos.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams, HttpHeaders } from '@angular/common/http';
import { Observable, throwError, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../environments/environment';

export interface Producto {
  id?: number;
  nombre: string;
  descripcion?: string;
  precio: number;
  categoria?: string;
  estado?: string;
  imagen?: string | null;
  cantidad?: number;
  unidad?: string;
  created_at?: string;
  updated_at?: string;
  [key: string]: any;
}

export interface PaginadoProductos {
  productos: Producto[];
  total: number;
  pages: number;
  page: number;
}

@Injectable({
  providedIn: 'root'
})
export class ProductosService {
  private base = environment.apiUrl; // ejemplo: 'http://localhost:3000' o '' si usás proxy

  constructor(private http: HttpClient) {}

  /**
   * Listar productos con paginación y filtros.
   * params puede incluir: page, per_page, categoria, nombre (q), min_cantidad, sortby
   */
  list(params: {
    page?: number;
    per_page?: number;
    categoria?: string;
    nombre?: string;
    q?: string;
    min_cantidad?: number;
    sortby?: 'asc' | 'desc';
  } = {}): Observable<PaginadoProductos> {
    let httpParams = new HttpParams();
    if (params.page != null) httpParams = httpParams.set('page', String(params.page));
    if (params.per_page != null) httpParams = httpParams.set('per_page', String(params.per_page));
    // compatibilidad: usar q o nombre según frontend/backend
    if (params.q) httpParams = httpParams.set('q', params.q);
    if (params.nombre) httpParams = httpParams.set('nombre', params.nombre);
    if (params.categoria) httpParams = httpParams.set('categoria', params.categoria);
    if (params.min_cantidad != null) httpParams = httpParams.set('min_cantidad', String(params.min_cantidad));
    if (params.sortby) httpParams = httpParams.set('sortby', params.sortby);

    const url = `${this.base}/productos`;
    return this.http.get<any>(url, { params: httpParams }).pipe(
      map((res: any) => ({
        productos: res.productos ?? res.items ?? [],
        total: res.total ?? 0,
        pages: res.pages ?? 0,
        page: res.page ?? (params.page ?? 1)
      })),
      catchError(err => {
        console.error('Error productos.list:', err);
        return throwError(() => err);
      })
    );
  }

  /** Obtener producto por id */
  getById(id: number): Observable<Producto> {
    if (!id) return throwError(() => new Error('ID inválido'));
    const url = `${this.base}/producto/${id}`;
    return this.http.get<Producto>(url).pipe(
      catchError(err => {
        console.error('Error productos.getById:', err);
        return throwError(() => err);
      })
    );
  }

  /** Crear producto (requiere rol admin/empleado) */
  create(payload: Partial<Producto>): Observable<Producto> {
    const url = `${this.base}/productos`;
    return this.http.post<Producto>(url, payload).pipe(
      catchError(err => {
        console.error('Error productos.create:', err);
        return throwError(() => err);
      })
    );
  }

  /** Actualizar producto (requiere rol admin/empleado) */
  update(id: number, payload: Partial<Producto>): Observable<Producto> {
    if (!id) return throwError(() => new Error('ID inválido'));
    const url = `${this.base}/producto/${id}`;
    return this.http.put<Producto>(url, payload).pipe(
      catchError(err => {
        console.error('Error productos.update:', err);
        return throwError(() => err);
      })
    );
  }

  /** Eliminación lógica: marca producto como inactivo (requiere rol admin/empleado) */
  remove(id: number): Observable<{ message?: string }> {
    if (!id) return throwError(() => new Error('ID inválido'));
    const url = `${this.base}/producto/${id}`;
    return this.http.delete<{ message?: string }>(url).pipe(
      catchError(err => {
        console.error('Error productos.remove:', err);
        return throwError(() => err);
      })
    );
  }

  /**
   * Ajustar cantidad (wrapper útil para operaciones rápidas +1 / -1)
   * Llama a update internamente y devuelve el producto actualizado
   */
  ajustarCantidad(id: number, nuevaCantidad: number): Observable<Producto> {
    if (!id || typeof nuevaCantidad !== 'number') return throwError(() => new Error('Parámetros inválidos'));
    return this.update(id, { cantidad: nuevaCantidad }).pipe(
      catchError(err => {
        console.error('Error productos.ajustarCantidad:', err);
        return throwError(() => err);
      })
    );
  }

  /**
   * Obtener listado de categorías (si el backend expone /categorias)
   * Fallback: devuelve lista vacía si endpoint no existe (evita romper la UI)
   */
  listarCategorias(): Observable<string[]> {
    const url = `${this.base}/productos/categorias`; // si usás /api/stock/categorias adaptar
    return this.http.get<any>(url).pipe(
      map((res: any) => {
        if (Array.isArray(res)) return res.map((r: any) => (typeof r === 'string' ? r : r.nombre ?? String(r)));
        if (res.categorias) return res.categorias;
        return [];
      }),
      catchError(err => {
        // no forzar error si no existe endpoint; loguear y devolver lista vacía
        console.warn('productos.listarCategorias no disponible o error:', err);
        return of([]);
      })
    );
  }

  /**
   * Subir imagen (si el backend soporta multipart/form-data en /upload or /productos/:id/upload)
   * Ejemplo: pasar file y opcional productId → POST /productos/upload o PUT /producto/:id/upload
   * Devuelve la respuesta del servidor (por ejemplo URL o base64)
   */
  uploadImage(file: File, productId?: number): Observable<any> {
    if (!file) return throwError(() => new Error('Archivo inválido'));
    const form = new FormData();
    form.append('file', file);
    const url = productId ? `${this.base}/producto/${productId}/upload` : `${this.base}/productos/upload`;
    const headers = new HttpHeaders({ /* 'Authorization': 'Bearer ...' si lo necesitas */ });
    return this.http.post<any>(url, form, { headers }).pipe(
      catchError(err => {
        console.error('Error productos.uploadImage:', err);
        return throwError(() => err);
      })
    );
  }

  /**
   * Helper para construir headers Authorization si necesitás inyectar token manualmente.
   * Normalmente es mejor usar un interceptor que agregue el header automáticamente.
   */
  buildAuthHeaders(token?: string): { headers: HttpHeaders } {
    const headers = token ? new HttpHeaders({ Authorization: `Bearer ${token}` }) : new HttpHeaders();
    return { headers };
  }
}
