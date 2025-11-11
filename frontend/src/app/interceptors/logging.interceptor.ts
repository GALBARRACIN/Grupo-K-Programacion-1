// frontend/src/app/interceptors/logging.interceptor.ts
import { Injectable } from '@angular/core';
import { HttpInterceptor, HttpRequest, HttpHandler, HttpEvent } from '@angular/common/http';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { SKIP_LOG } from '../http-context.tokens';
import { environment } from '../../environments/environment';

@Injectable()
export class LoggingInterceptor implements HttpInterceptor {
  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (req.context.get(SKIP_LOG) || environment.production) {
      return next.handle(req);
    }

    const start = Date.now();
    console.debug(`[HTTP] → ${req.method} ${req.urlWithParams}`);

    return next.handle(req).pipe(
      tap({
        next: () => console.debug(`[HTTP] ← ${req.method} ${req.urlWithParams} ${Date.now() - start}ms`),
        error: (err) => console.debug(`[HTTP] x ${req.method} ${req.urlWithParams} ${Date.now() - start}ms`, err)
      })
    );
  }
}
