// frontend/src/app/services/stock.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams, HttpHeaders } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../environments/environment';

export interface StockItem {
  id?: number;
  nombre: string;
  descripcion?: string;
  cantidad?: number;
  unidad?: string;
  categoria?: string;
  estado?: string;
  created_at?: string;
  updated_at?: string;
  [key: string]: any;
}

export interface PaginadoStock {
  items: StockItem[];
  total: number;
  pages: number;
  page: number;
}

@Injectable({
  providedIn: 'root'
})
export class StockService {
  private base = environment.apiUrl || ''; // ej: 'http://localhost:3000'

  constructor(private http: HttpClient) {}

  listar(params: { page?: number; per_page?: number; q?: string; categoria?: string; min_cantidad?: number } = {}): Observable<PaginadoStock> {
    let p = new HttpParams();
    if (params.page != null) p = p.set('page', String(params.page));
    if (params.per_page != null) p = p.set('per_page', String(params.per_page));
    if (params.q) p = p.set('q', params.q);
    if (params.categoria) p = p.set('categoria', params.categoria);
    if (typeof params.min_cantidad !== 'undefined' && params.min_cantidad !== null) p = p.set('min_cantidad', String(params.min_cantidad));
    return this.http.get<any>(`${this.base}/stock`, { params: p }).pipe(
      map(res => ({
        items: res.items ?? [],
        total: res.total ?? 0,
        pages: res.pages ?? 0,
        page: res.page ?? (params.page ?? 1)
      })),
      catchError(err => {
        console.error('Error stock.listar', err);
        return throwError(() => err);
      })
    );
  }

  getById(id: number): Observable<StockItem> {
    return this.http.get<StockItem>(`${this.base}/stock/${id}`).pipe(
      catchError(err => {
        console.error('Error stock.getById', err);
        return throwError(() => err);
      })
    );
  }

  // Crear (admin)
  crear(payload: Partial<StockItem>): Observable<StockItem> {
    return this.http.post<StockItem>(`${this.base}/stock`, payload).pipe(
      catchError(err => {
        console.error('Error stock.crear', err);
        return throwError(() => err);
      })
    );
  }

  // Actualizar completo (admin)
  actualizar(id: number, payload: Partial<StockItem>): Observable<StockItem> {
    return this.http.put<StockItem>(`${this.base}/stock/${id}`, payload).pipe(
      catchError(err => {
        console.error('Error stock.actualizar', err);
        return throwError(() => err);
      })
    );
  }

  // Ajustar cantidad (admin|employee): enviar { delta } para sumar/restar; admin puede enviar { cantidad, mode: 'set' } llamando a actualizar con role admin o usar patch ajustar
  ajustar(id: number, deltaOrPayload: { delta?: number } | { cantidad?: number; mode?: 'set' } ): Observable<StockItem> {
    return this.http.patch<StockItem>(`${this.base}/stock/${id}/ajustar`, deltaOrPayload).pipe(
      catchError(err => {
        console.error('Error stock.ajustar', err);
        return throwError(() => err);
      })
    );
  }

  // Eliminar lógico (admin)
  remove(id: number) {
    return this.http.delete<{ message?: string }>(`${this.base}/stock/${id}`).pipe(
      catchError(err => {
        console.error('Error stock.remove', err);
        return throwError(() => err);
      })
    );
  }

  // Helper: construir headers con token si no usas interceptor
  buildAuthHeaders(token?: string) {
    const headers = token ? new HttpHeaders({ Authorization: `Bearer ${token}` }) : new HttpHeaders();
    return { headers };
  }
}
