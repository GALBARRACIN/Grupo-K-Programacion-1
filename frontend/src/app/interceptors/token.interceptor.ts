// frontend/src/app/interceptors/token.interceptor.ts
import { Injectable } from '@angular/core';
import {
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpRequest,
  HttpErrorResponse
} from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { AuthService } from '../services/auth.service';
import { Router } from '@angular/router';

@Injectable()
export class TokenInterceptor implements HttpInterceptor {
  private isRefreshing = false;

  constructor(private auth: AuthService, private router: Router) {}

  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    const token = this.auth.getToken();
    let authReq = req;

    if (token) {
      authReq = req.clone({
        headers: req.headers.set('Authorization', `Bearer ${token}`)
      });
    }

    return next.handle(authReq).pipe(
      catchError((error: HttpErrorResponse) => {
        if (error.status === 401) {
          const refreshToken = this.auth.getRefreshToken();

          if (refreshToken && !this.isRefreshing) {
            this.isRefreshing = true;

            return this.auth.refresh().pipe(
              switchMap(() => {
                this.isRefreshing = false;
                const newToken = this.auth.getToken();
                const retryReq = req.clone({
                  headers: req.headers.set('Authorization', `Bearer ${newToken ?? ''}`)
                });
                return next.handle(retryReq);
              }),
              catchError(refreshErr => {
                this.isRefreshing = false;
                this.auth.logoutLocal();
                this.router.navigate(['/login']);
                return throwError(() => refreshErr);
              })
            );
          } else {
            this.auth.logoutLocal();
            this.router.navigate(['/login']);
          }
        }
        return throwError(() => error);
      })
    );
  }
}
