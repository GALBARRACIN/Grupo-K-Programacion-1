// frontend/src/app/guards/auth.guard.ts
import { CanActivateFn, UrlTree, ActivatedRouteSnapshot, RouterStateSnapshot, Router } from '@angular/router';
import { inject } from '@angular/core';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = (route: ActivatedRouteSnapshot, state: RouterStateSnapshot): boolean | UrlTree => {
  const auth = inject(AuthService);
  const router = inject(Router);

  // Si no está autenticado, redirigir a login y conservar returnUrl
  if (!auth.isAuthenticated()) {
    return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
  }

  // role puede ser string, array de strings o undefined
  const requiredRole = route.data?.['role'] as string | string[] | undefined;
  if (!requiredRole) {
    return true;
  }

  // Obtener rol del usuario en minúsculas para comparar
  const userRole = (auth.getRol() ?? '').toString().toLowerCase();

  const normalize = (r: any) => (r ?? '').toString().toLowerCase().trim();

  // Si requiredRole es un array, comprobar si alguno coincide
  if (Array.isArray(requiredRole)) {
    const allowed = requiredRole.map(normalize);
    if (allowed.includes(userRole) || allowed.includes('admin') && (userRole === 'admin' || userRole === 'administrador')) {
      return true;
    }
    return router.createUrlTree(['/inicio']);
  }

  // Si requiredRole es una cadena que contiene múltiples roles separados por comas/espacios
  if (typeof requiredRole === 'string' && /[,; ]/.test(requiredRole)) {
    const parts = requiredRole.split(/[,; ]+/).map(normalize).filter(p => p.length > 0);
    if (parts.includes(userRole) || parts.includes('admin') && (userRole === 'admin' || userRole === 'administrador')) {
      return true;
    }
    return router.createUrlTree(['/inicio']);
  }

  // Comparaciones por roles individuales (casos comunes)
  const req = normalize(requiredRole);

  if (req === 'admin') {
    if (userRole === 'admin' || userRole === 'administrador') return true;
    return router.createUrlTree(['/inicio']);
  }

  if (req === 'employee' || req === 'empleado') {
    if (userRole === 'employee' || userRole === 'empleado' || userRole === 'admin' || userRole === 'administrador') return true;
    return router.createUrlTree(['/inicio']);
  }

  if (req === 'cliente' || req === 'client') {
    if (userRole === 'cliente' || userRole === 'client' || userRole === '') return true;
    if (userRole === 'admin' || userRole === 'administrador') return true;
    return router.createUrlTree(['/inicio']);
  }

  // Si se especificó un role no contemplado, denegar y redirigir a inicio
  return router.createUrlTree(['/inicio']);
};
