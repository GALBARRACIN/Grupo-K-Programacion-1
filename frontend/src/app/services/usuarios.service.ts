// frontend/src/app/services/usuarios.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { Usuario, UsuariosListResponse } from './usuario.model';

@Injectable({
  providedIn: 'root'
})
export class UsuariosService {
  private base = environment.apiUrl || 'http://localhost:5000';

  constructor(private http: HttpClient) {}

  private buildHeaders(): HttpHeaders {
    const token = localStorage.getItem('token') ?? localStorage.getItem('access_token') ?? '';
    let headers = new HttpHeaders({ 'Content-Type': 'application/json', Accept: 'application/json' });
    if (token) headers = headers.set('Authorization', `Bearer ${token}`);
    return headers;
  }

  private handleError(err: any) {
    console.error('UsuariosService error', err);
    const status = err?.status ?? 500;
    const message = err?.error?.message ?? err?.message ?? 'Error en la petición';
    return throwError(() => ({ status, message, raw: err }));
  }

  listar(params?: { page?: number; per_page?: number; nombre?: string; email?: string; estado?: string; sortby_nombre?: string; rol?: string }): Observable<UsuariosListResponse> {
    let httpParams = new HttpParams();
    if (params) {
      if (params.page != null) httpParams = httpParams.set('page', String(params.page));
      if (params.per_page != null) httpParams = httpParams.set('per_page', String(params.per_page));
      if (params.nombre) httpParams = httpParams.set('nombre', params.nombre);
      if (params.email) httpParams = httpParams.set('email', params.email);
      if (params.estado) httpParams = httpParams.set('estado', params.estado);
      if (params.sortby_nombre) httpParams = httpParams.set('sortby_nombre', params.sortby_nombre);
      if (params.rol) {
        const normalized = String(params.rol).trim().toLowerCase();
        httpParams = httpParams.set('rol', normalized);
      }
    }

    const options: { headers: HttpHeaders; params?: HttpParams } = {
      headers: this.buildHeaders(),
      params: httpParams.keys().length ? httpParams : undefined
    };

    try {
      console.debug('[UsuariosService.listar] GET', `${this.base}/usuarios`, 'params:', httpParams.keys().map(k => `${k}=${httpParams.getAll(k)}`));
    } catch (e) {}

    return this.http.get<any>(`${this.base}/usuarios`, options).pipe(
      map(res => {
        const rawUsuarios: any[] = res.usuarios ?? res.items ?? [];

        const requestedRol = httpParams.get('rol');
        let usuariosFiltered = rawUsuarios;

        if (requestedRol) {
          const want = String(requestedRol).trim().toLowerCase();
          usuariosFiltered = rawUsuarios.filter(u => {
            const r = (u?.rol ?? u?.role ?? '').toString().trim().toLowerCase();
            return r === want;
          });
        }

        const total = typeof res.total === 'number' ? res.total : usuariosFiltered.length;
        const perPage = params?.per_page ?? 10;
        const pages = res.pages ?? Math.max(1, Math.ceil(total / perPage));

        return {
          usuarios: usuariosFiltered,
          total,
          pages,
          page: res.page ?? (params?.page ?? 1)
        } as UsuariosListResponse;
      }),
      catchError(this.handleError.bind(this))
    );
  }

  listarClientes(page = 1, per_page = 50, nombre?: string, email?: string, estado?: string): Observable<UsuariosListResponse> {
    const params: any = {
      page,
      per_page,
      rol: 'cliente'
    };
    if (nombre) params.nombre = nombre;
    if (email) params.email = email;
    if (estado) params.estado = estado;
    return this.listar(params).pipe(
      tap(() => {
        console.debug('[UsuariosService.listarClientes] requested clientes page', page, 'per_page', per_page, 'nombre', nombre, 'email', email, 'estado', estado);
      })
    );
  }

  obtener(id: number): Observable<Usuario> {
    const options = { headers: this.buildHeaders() };
    return this.http.get<Usuario>(`${this.base}/usuario/${id}`, options).pipe(catchError(this.handleError.bind(this)));
  }

  actualizar(id: number, updates: Partial<Usuario>): Observable<Usuario> {
    const options = { headers: this.buildHeaders() };
    return this.http.put<Usuario>(`${this.base}/usuario/${id}`, updates, options).pipe(catchError(this.handleError.bind(this)));
  }

  /**
   * Eliminar usuario
   * - hard = true -> envía ?hard=true para solicitar borrado físico (solo admin lo permite en backend)
   * - hard = false -> eliminación lógica (bloquear/estado)
   */
  eliminar(id: number, hard = false): Observable<{ message?: string }> {
    const headers = this.buildHeaders();
    const params = hard ? new HttpParams().set('hard', 'true') : undefined;
    // Asegurar tipado para que HttpClient infiera Observable<{...}> en vez de HttpEvent<...>
    const options: { headers: HttpHeaders; params?: HttpParams; observe?: 'body' } = { headers, params, observe: 'body' };
    return this.http.delete<{ message?: string }>(`${this.base}/usuario/${id}`, options).pipe(
      catchError(this.handleError.bind(this))
    );
  }
}
