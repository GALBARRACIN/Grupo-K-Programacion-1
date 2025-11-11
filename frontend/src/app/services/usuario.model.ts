// frontend/src/app/services/usuario.model.ts
export interface Usuario {
  id?: number;
  nombre?: string | null;
  apellido?: string | null;
  telefono?: string | null;
  email?: string | null;
  direccion?: string | null;
  rol?: string | null;
  estado?: string | null;
  created_at?: string | null;
  [key: string]: any;
}

export interface UsuariosListResponse {
  usuarios: Usuario[];
  total: number;
  pages: number;
  page: number;
}
