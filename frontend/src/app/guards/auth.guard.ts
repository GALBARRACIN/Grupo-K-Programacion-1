import { CanActivateFn, UrlTree, ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { inject } from '@angular/core';
import { AuthService } from '../services/auth.service';
import { Router } from '@angular/router';

export const authGuard: CanActivateFn = (route: ActivatedRouteSnapshot, state: RouterStateSnapshot): boolean | UrlTree => {
  const auth = inject(AuthService);
  const router = inject(Router);

  // Si no está autenticado, redirigir a login y conservar returnUrl
  if (!auth.isAuthenticated()) {
    return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
  }

  // Si la ruta no requiere rol específico, permitir
  const requiredRole = route.data?.['role'] as string | undefined;
  if (!requiredRole) {
    return true;
  }

  // Obtener rol del usuario en minúsculas para comparar
  const userRole = (auth.getRol() ?? '').toString().toLowerCase();

  // Normalizar nombres comunes
  const normalize = (r: string) => r.toString().toLowerCase();

  // Regla de autorización:
  // - Si requiredRole === 'admin' solo admin
  // - Si requiredRole === 'employee' allow employee y admin
  // - Si requiredRole === 'cliente' allow cliente y admin (si fuera necesario)
  const req = normalize(requiredRole);

  if (req === 'admin') {
    if (userRole === 'admin' || userRole === 'administrador') return true;
    return router.createUrlTree(['/inicio']);
  }

  if (req === 'employee' || req === 'empleado') {
    if (userRole === 'employee' || userRole === 'empleado' || userRole === 'admin' || userRole === 'administrador') return true;
    return router.createUrlTree(['/inicio']);
  }

  if (req === 'cliente') {
    if (userRole === 'cliente' || userRole === 'client' || userRole === '') return true;
    // permitir admin por defecto
    if (userRole === 'admin' || userRole === 'administrador') return true;
    return router.createUrlTree(['/inicio']);
  }

  // Si se especificó un role no contemplado, denegar y redirigir a inicio
  return router.createUrlTree(['/inicio']);
};
