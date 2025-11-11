// frontend/src/app/http-context.tokens.ts
import { HttpContextToken } from '@angular/common/http';

/**
 * Flags por petición:
 * - SKIP_AUTH: evita que el TokenInterceptor añada Authorization
 * - SKIP_LOG: evita que LoggingInterceptor registre la petición
 * - CACHE_TTL: tiempo en segundos para cache (null = no cache)
 */
export const SKIP_AUTH = new HttpContextToken<boolean>(() => false);
export const SKIP_LOG = new HttpContextToken<boolean>(() => false);
export const CACHE_TTL = new HttpContextToken<number | null>(() => null);
