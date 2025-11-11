// frontend/src/app/services/auth.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { tap, timeout } from 'rxjs/operators';
import { environment } from '../../environments/environment';

export interface LoginResponse {
  message?: string;
  access_token?: string;
  refresh_token?: string;
  token?: string;
  usuario?: any;
}

export interface RegisterResponse {
  message?: string;
  usuario?: any;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private base = `${environment.apiUrl}/auth`;
  private loginUrl = `${this.base}/login`;
  private refreshUrl = `${this.base}/refresh`;
  private logoutUrl = `${this.base}/logout`;
  private registerUrl = `${this.base}/register`;

  constructor(private http: HttpClient) {}

  /**
   * Iniciar sesión: envía credenciales y guarda sesión si la respuesta contiene tokens/usuario.
   */
  login(credentials: { email: string; password: string }): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(this.loginUrl, credentials).pipe(
      tap(resp => this.saveSessionFromResponse(resp))
    );
  }

  /**
   * Registro de usuario.
   */
  register(payload: { nombre: string; email: string; password: string; rol?: string }): Observable<RegisterResponse> {
    return this.http.post<RegisterResponse>(this.registerUrl, payload);
  }

  /**
   * Refrescar token usando refresh_token guardado en localStorage.
   * Devuelve observable con la respuesta del backend y guarda tokens si vienen.
   */
  refresh(): Observable<any> {
    const refreshToken = this.getRefreshToken() ?? '';
    const headers = new HttpHeaders({
      Authorization: `Bearer ${refreshToken}`
    });

    return this.http.post<any>(this.refreshUrl, {}, { headers }).pipe(
      timeout(10000),
      tap(resp => {
        if (resp?.access_token) {
          this.setTokens(resp.access_token, resp.refresh_token ?? null);
        }
      })
    );
  }

  /**
   * Guarda tokens en localStorage de forma centralizada.
   */
  setTokens(access: string | null, refresh: string | null = null): void {
    if (access) {
      localStorage.setItem('access_token', access);
      localStorage.setItem('token', access);
    }
    if (refresh) {
      localStorage.setItem('refresh_token', refresh);
    }
  }

  /**
   * Llamada al backend para cerrar sesión (invalidar refresh token en servidor).
   */
  logoutServer(): Observable<any> {
    const token = this.getToken() ?? '';
    const headers = new HttpHeaders({
      Authorization: `Bearer ${token}`
    });

    return this.http.post<any>(this.logoutUrl, {}, { headers });
  }

  /**
   * Limpia la sesión en localStorage.
   */
  logoutLocal(): void {
    localStorage.removeItem('token');
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('usuario');
    localStorage.removeItem('rol');
  }

  /**
   * Ejecuta logout tanto en servidor como local (fallback a local si falla).
   */
  logout(): void {
    this.logoutServer().subscribe({
      next: () => this.logoutLocal(),
      error: () => this.logoutLocal()
    });
  }

  /**
   * Estado de autenticación (presence of token).
   */
  isAuthenticated(): boolean {
    return !!this.getToken();
  }

  getToken(): string | null {
    return localStorage.getItem('token') ?? localStorage.getItem('access_token');
  }

  getRefreshToken(): string | null {
    return localStorage.getItem('refresh_token');
  }

  /**
   * Devuelve el usuario desde localStorage (campo usuario) o decodifica el JWT si existe.
   * Retorna null si no hay sesión válida.
   */
  getUsuario(): any | null {
    const raw = localStorage.getItem('usuario');
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch {
        // ignore JSON error and fall through to token-based decode
      }
    }
    // fallback: decode JWT payload if present
    const token = this.getToken();
    if (!token) return null;
    try {
      const parts = token.split('.');
      if (parts.length < 2) return null;
      const payload = JSON.parse(atob(parts[1]));
      return payload;
    } catch {
      return null;
    }
  }

  /**
   * Compatibilidad: método getUser usado en varios componentes.
   * Devuelve lo mismo que getUsuario.
   */
  getUser(): any | null {
    return this.getUsuario();
  }

  getRol(): string | null {
    return localStorage.getItem('rol') ?? (this.getUsuario()?.rol ?? null);
  }

  /**
   * Guarda en localStorage los valores de sesión devueltos por el backend.
   * Acepta varias formas de respuesta (access_token, token, refresh_token, usuario).
   */
  saveSessionFromResponse(resp: LoginResponse | any): void {
    if (!resp) return;
    const access = resp.access_token ?? resp.token ?? null;
    const refresh = resp.refresh_token ?? null;

    if (access) {
      this.setTokens(access, refresh ?? null);
    } else if (refresh) {
      // si solo viene refresh, guardarlo
      localStorage.setItem('refresh_token', refresh);
    }

    if (resp.usuario) {
      try {
        localStorage.setItem('usuario', JSON.stringify(resp.usuario));
        const rol = (resp.usuario as any).rol ?? (resp.usuario as any).role ?? '';
        if (rol) localStorage.setItem('rol', rol);
      } catch {
        // ignore JSON serialization errors
      }
    } else {
      // si no viene usuario pero sí token, intentar decodificar token para extraer user/rol
      if (access) {
        try {
          const parts = access.split('.');
          if (parts.length >= 2) {
            const payload = JSON.parse(atob(parts[1]));
            if (payload) {
              if (!localStorage.getItem('usuario')) {
                localStorage.setItem('usuario', JSON.stringify(payload));
              }
              const rol = payload.rol ?? payload.role ?? '';
              if (rol) localStorage.setItem('rol', rol);
            }
          }
        } catch {
          // ignore decode errors
        }
      }
    }
  }
}
