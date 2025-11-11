// frontend/src/app/interceptors/token.interceptor.ts
import { Injectable } from '@angular/core';
import {
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpRequest,
  HttpErrorResponse
} from '@angular/common/http';
import { Observable, BehaviorSubject, throwError } from 'rxjs';
import { catchError, switchMap, filter, take, timeout } from 'rxjs/operators';
import { AuthService } from '../services/auth.service';
import { Router } from '@angular/router';
import { SKIP_AUTH } from '../http-context.tokens';

@Injectable()
export class TokenInterceptor implements HttpInterceptor {
  private isRefreshing = false;
  private tokenSubject: BehaviorSubject<string | null> = new BehaviorSubject<string | null>(null);

  constructor(private auth: AuthService, private router: Router) {}

  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    // Permitir peticiones que explícitamente piden saltarse auth
    if (req.context.get(SKIP_AUTH)) {
      return next.handle(req);
    }

    const token = this.auth.getToken();
    const authReq = this.addTokenHeader(req, token);

    return next.handle(authReq).pipe(
      catchError((error: HttpErrorResponse) => {
        if (error && error.status === 401) {
          return this.handle401Error(authReq, next);
        }
        return throwError(() => error);
      })
    );
  }

  /**
   * Añade el header Authorization si existe token.
   * Mantiene inmutabilidad usando clone.
   */
  private addTokenHeader(req: HttpRequest<any>, token: string | null): HttpRequest<any> {
    if (!token) {
      // No modificar la petición si no hay token
      return req;
    }
    return req.clone({
      setHeaders: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json'
      }
    });
  }

  /**
   * Manejo centralizado de 401:
   * - Si no se está refrescando, intenta refresh() y reintenta la petición original.
   * - Si ya se está refrescando, espera a que termine y reintenta con el nuevo token.
   */
  private handle401Error(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    const refreshToken = this.auth.getRefreshToken();

    if (!refreshToken) {
      // No hay refresh token: forzar logout y redirección
      try { this.auth.logoutLocal(); } catch {}
      try { this.router.navigate(['/login']); } catch {}
      return throwError(() => new Error('No refresh token available'));
    }

    if (!this.isRefreshing) {
      this.isRefreshing = true;
      this.tokenSubject.next(null);

      // Intentar refresh con timeout para evitar bloqueos indefinidos
      return this.auth.refresh().pipe(
        timeout(10000),
        switchMap(() => {
          this.isRefreshing = false;
          const newToken = this.auth.getToken();
          this.tokenSubject.next(newToken);
          return next.handle(this.addTokenHeader(req, newToken));
        }),
        catchError(err => {
          this.isRefreshing = false;
          this.tokenSubject.next(null);
          try { this.auth.logoutLocal(); } catch {}
          try { this.router.navigate(['/login']); } catch {}
          return throwError(() => err);
        })
      );
    } else {
      // Ya se está refrescando: esperar al nuevo token
      return this.tokenSubject.pipe(
        filter(token => token != null),
        take(1),
        switchMap(token => next.handle(this.addTokenHeader(req, token as string)))
      );
    }
  }
}
