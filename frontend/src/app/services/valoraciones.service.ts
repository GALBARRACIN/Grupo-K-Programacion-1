// frontend/src/app/services/valoraciones.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Valoracion {
  id?: number;
  producto_id: number;
  pedido_id?: number;
  usuario_id?: number;
  puntuacion: number;
  comentario?: string;
  fecha?: string;
}

@Injectable({
  providedIn: 'root'
})
export class ValoracionesService {
  private base = (environment && environment.apiUrl) ? environment.apiUrl : 'http://localhost:5000';

  constructor(private http: HttpClient) {}

  private buildHeaders(): HttpHeaders {
    const token = localStorage.getItem('token') || '';
    let headers = new HttpHeaders({ 'Content-Type': 'application/json' });
    if (token) headers = headers.set('Authorization', `Bearer ${token}`);
    return headers;
  }

  crear(payload: { producto_id: number; puntuacion: number; comentario?: string; pedido_id?: number }): Observable<Valoracion> {
    const options = { headers: this.buildHeaders() };
    return this.http.post<Valoracion>(`${this.base}/valoraciones`, payload, options);
  }

  listar(params?: { producto_id?: number; page?: number; per_page?: number }): Observable<{ valoraciones: Valoracion[] }> {
    let httpParams = new HttpParams();
    if (params) {
      if (params.producto_id != null) httpParams = httpParams.set('producto_id', String(params.producto_id));
      if (params.page != null) httpParams = httpParams.set('page', String(params.page));
      if (params.per_page != null) httpParams = httpParams.set('per_page', String(params.per_page));
    }

    const options: { headers: HttpHeaders; params?: HttpParams } = {
      headers: this.buildHeaders(),
      params: httpParams.keys().length ? httpParams : undefined
    };

    return this.http.get<{ valoraciones: Valoracion[] }>(`${this.base}/valoraciones`, options);
  }

  listarPorProducto(productoId: number): Observable<{ valoraciones: Valoracion[] }> {
    return this.listar({ producto_id: productoId });
  }

  obtener(id: number): Observable<Valoracion> {
    const options = { headers: this.buildHeaders() };
    return this.http.get<Valoracion>(`${this.base}/valoraciones/${id}`, options);
  }

  eliminar(id: number): Observable<any> {
    const options = { headers: this.buildHeaders() };
    return this.http.delete<any>(`${this.base}/valoraciones/${id}`, options);
  }
}
