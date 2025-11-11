// frontend/src/app/services/pedidos.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { Pedido, RespuestaPaginadaPedidos } from './pedidos.model';

@Injectable({
  providedIn: 'root'
})
export class PedidosService {
  private base = environment.apiUrl || 'http://localhost:5000';

  constructor(private http: HttpClient) {}

  private buildHeaders(): HttpHeaders {
    const token = localStorage.getItem('token') || localStorage.getItem('access_token') || '';
    let headers = new HttpHeaders({ 'Content-Type': 'application/json', Accept: 'application/json' });
    if (token) headers = headers.set('Authorization', `Bearer ${token}`);
    return headers;
  }

  private handleError(err: any) {
    console.error('PedidosService error', err);
    const status = err?.status ?? 500;
    const message = err?.error?.message ?? err?.message ?? 'Error en la petición';
    return throwError(() => ({ status, message, raw: err }));
  }

  /**
   * Listar pedidos
   * params admite: usuario_id, estado, page, per_page, nombre (para búsqueda por cliente/nota)
   */
  listar(params?: { usuario_id?: number; estado?: string; page?: number; per_page?: number; nombre?: string }): Observable<RespuestaPaginadaPedidos> {
    let httpParams = new HttpParams();
    if (params) {
      if (params.usuario_id != null) httpParams = httpParams.set('usuario_id', String(params.usuario_id));
      if (params.estado) httpParams = httpParams.set('estado', params.estado);
      if (params.page != null) httpParams = httpParams.set('page', String(params.page));
      if (params.per_page != null) httpParams = httpParams.set('per_page', String(params.per_page));
      if (params.nombre) httpParams = httpParams.set('nombre', params.nombre);
    }

    const options: { headers: HttpHeaders; params?: HttpParams } = {
      headers: this.buildHeaders(),
      params: httpParams.keys().length ? httpParams : undefined
    };

    return this.http.get<any>(`${this.base}/pedidos`, options).pipe(
      map(res => {
        return {
          pedidos: res.pedidos ?? res.items ?? [],
          total: typeof res.total === 'number' ? res.total : (Array.isArray(res.pedidos) ? res.pedidos.length : (res.total ?? 0)),
          pages: res.pages ?? Math.max(1, Math.ceil((res.total ?? (Array.isArray(res.pedidos) ? res.pedidos.length : 0)) / (params?.per_page ?? 10))),
          page: res.page ?? (params?.page ?? 1)
        } as RespuestaPaginadaPedidos;
      }),
      catchError(this.handleError.bind(this))
    );
  }

  obtener(id: number): Observable<Pedido> {
    const options = { headers: this.buildHeaders() };
    return this.http.get<Pedido>(`${this.base}/pedido/${id}`, options).pipe(catchError(this.handleError.bind(this)));
  }

  /**
   * Crear pedido
   * Acepta campos adicionales: cliente_nombre, notas, total
   */
  crear(pedido: {
    items: { producto_id: number; cantidad: number; precio_unitario?: number }[];
    direccion?: string;
    telefono?: string;
    usuario_id?: number;
    cliente_nombre?: string;
    notas?: string;
    total?: number;
  }): Observable<Pedido> {
    const options = { headers: this.buildHeaders() };
    return this.http.post<Pedido>(`${this.base}/pedidos`, pedido, options).pipe(catchError(this.handleError.bind(this)));
  }

  actualizar(id: number, updates: { estado?: string; direccion?: string; telefono?: string; cliente_nombre?: string; notas?: string; total?: number }): Observable<Pedido> {
    const options = { headers: this.buildHeaders() };
    return this.http.put<Pedido>(`${this.base}/pedido/${id}`, updates, options).pipe(catchError(this.handleError.bind(this)));
  }

  eliminar(id: number): Observable<{ ok?: boolean; deleted?: number; message?: string }> {
    const options = { headers: this.buildHeaders() };
    return this.http.delete<{ ok?: boolean; deleted?: number; message?: string }>(`${this.base}/pedido/${id}`, options).pipe(catchError(this.handleError.bind(this)));
  }
}
