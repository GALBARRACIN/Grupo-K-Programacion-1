import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';


interface LoginResponse {
  message?: string;
  access_token?: string;
  refresh_token?: string;
  usuario?: any;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private loginUrl = `${environment.apiUrl}/auth/login`;
  private refreshUrl = `${environment.apiUrl}/auth/refresh`;
  private logoutUrl = `${environment.apiUrl}/auth/logout`;

  constructor(private http: HttpClient) {}

  login(credentials: { email: string; password: string }): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(this.loginUrl, credentials).pipe(
      tap(resp => {
        if (resp?.access_token) {
          localStorage.setItem('token', resp.access_token);
        }
        if (resp?.refresh_token) {
          localStorage.setItem('refresh_token', resp.refresh_token);
        }
        if (resp?.usuario) {
          localStorage.setItem('usuario', JSON.stringify(resp.usuario));
          // si el objeto usuario tiene rol, guardalo
          if ((resp.usuario as any).rol) {
            localStorage.setItem('rol', (resp.usuario as any).rol);
          }
        }
      })
    );
  }

  refresh(): Observable<any> {
    // envía refresh token como Authorization Bearer o en body según backend; acá ejemplo con Bearer
    const refreshToken = localStorage.getItem('refresh_token');
    return this.http.post<any>(this.refreshUrl, {}, {
      headers: { Authorization: `Bearer ${refreshToken ?? ''}` }
    }).pipe(
      tap(resp => {
        if (resp?.access_token) {
          localStorage.setItem('token', resp.access_token);
        }
      })
    );
  }

  logoutServer(): Observable<any> {
    // llama al endpoint de logout protegido para invalidar token en backend si corresponde
    return this.http.post<any>(this.logoutUrl, {});
  }

  logoutLocal(): void {
    localStorage.removeItem('token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('usuario');
    localStorage.removeItem('rol');
  }

  logout(): void {
    // intento notificar al backend, pero siempre limpiar localStorage
    this.logoutServer().subscribe({
      next: () => this.logoutLocal(),
      error: () => this.logoutLocal()
    });
  }

  isAuthenticated(): boolean {
    return !!localStorage.getItem('token');
  }

  getToken(): string | null {
    return localStorage.getItem('token');
  }

  getRefreshToken(): string | null {
    return localStorage.getItem('refresh_token');
  }

  getUsuario(): any | null {
    const raw = localStorage.getItem('usuario');
    return raw ? JSON.parse(raw) : null;
  }

  getRol(): string | null {
    return localStorage.getItem('rol');
  }
}
