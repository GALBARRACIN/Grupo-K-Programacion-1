// frontend/src/app/pages/gestion-usuarios/gestion-usuarios.component.ts
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { UsuariosService } from '../../services/usuarios.service';
import { Usuario } from '../../services/usuario.model';

@Component({
  standalone: true,
  selector: 'app-gestion-usuarios',
  imports: [CommonModule, FormsModule],
  templateUrl: './gestion-usuarios.component.html',
  styleUrls: ['./gestion-usuarios.component.css']
})
export class GestionUsuariosComponent implements OnInit {
  usuarios: Usuario[] = [];
  cargando = false;
  errorMsg = '';
  page = 1;
  perPage = 12;
  pages = 0;
  total = 0;

  q = '';
  emailFilter = '';
  estadoFilter = '';
  /** Filtro de rol que se envía en la query string (ej: 'cliente', 'admin', 'employee') */
  rolFilter = '';

  selectedUsuario: Usuario | null = null;
  editing = false;
  editModel: Partial<Usuario> = {};

  // Guarda rol decodificado del JWT para ajustar UX si se desea
  miRol: string | null = null;

  constructor(private usuariosSvc: UsuariosService) {}

  ngOnInit(): void {
    this.miRol = this.getRoleFromToken();
    this.listar();
  }

  listar(page = 1) {
    this.cargando = true;
    this.errorMsg = '';
    this.page = Math.max(1, page);

    const params: any = {
      page: this.page,
      per_page: this.perPage
    };
    if (this.q) params.nombre = this.q;
    if (this.emailFilter) params.email = this.emailFilter;
    if (this.estadoFilter) params.estado = this.estadoFilter;
    if (this.rolFilter) params.rol = this.rolFilter;

    this.usuariosSvc
      .listar(params)
      .pipe(finalize(() => (this.cargando = false)))
      .subscribe({
        next: res => {
          this.usuarios = res.usuarios || [];
          this.total = res.total ?? this.usuarios.length;
          this.pages = res.pages ?? Math.max(1, Math.ceil(this.total / this.perPage));
        },
        error: err => {
          console.error('Error listando usuarios', err);
          this.errorMsg = err?.message || err?.error?.message || 'Error cargando usuarios';
        }
      });
  }

  buscar() {
    this.listar(1);
  }

  limpiarFiltro() {
    this.q = '';
    this.emailFilter = '';
    this.estadoFilter = '';
    this.rolFilter = '';
    this.listar(1);
  }

  /**
   * Conveniencia: listar solo clientes (fuerza rol=cliente)
   */
  listarClientes() {
    this.rolFilter = 'cliente';
    this.listar(1);
  }

  verDetalle(u: Usuario) {
    if (!u.id) return;
    this.selectedUsuario = null;
    this.cargando = true;
    this.usuariosSvc.obtener(u.id).pipe(finalize(() => (this.cargando = false))).subscribe({
      next: detalle => {
        this.selectedUsuario = detalle;
        this.editing = false;
        this.editModel = {};
      },
      error: err => {
        console.error('Error obteniendo usuario', err);
        this.errorMsg = err?.message || err?.error?.message || 'Error obteniendo usuario';
      }
    });
  }

  iniciarEdicion(u: Usuario) {
    this.selectedUsuario = u;
    this.editing = true;
    this.editModel = {
      nombre: u.nombre ?? undefined,
      apellido: u.apellido ?? undefined,
      telefono: u.telefono ?? undefined,
      email: u.email ?? undefined,
      direccion: u.direccion ?? undefined,
      rol: u.rol ?? undefined
    };
  }

  cancelarEdicion() {
    this.editing = false;
    this.editModel = {};
  }

  guardarEdicion() {
    if (!this.selectedUsuario || !this.selectedUsuario.id) return;
    const id = this.selectedUsuario.id;
    this.cargando = true;
    this.usuariosSvc.actualizar(id, this.editModel as any).pipe(finalize(() => (this.cargando = false))).subscribe({
      next: updated => {
        const idx = this.usuarios.findIndex(x => x.id === updated.id);
        if (idx >= 0) this.usuarios[idx] = { ...this.usuarios[idx], ...updated };
        this.selectedUsuario = { ...this.selectedUsuario, ...updated };
        this.cancelarEdicion();
      },
      error: err => {
        console.error('Error guardando usuario', err);
        this.errorMsg = err?.message || err?.error?.message || 'No se pudo guardar';
      }
    });
  }

  /**
   * Confirmar y ejecutar eliminación.
   * UX:
   *  - Primera confirm: confirmar acción irreversible.
   *  - Si el usuario local es admin (miRol === 'admin') se pregunta por borrado físico (hard).
   *  - Si no es admin se realiza eliminación lógica (bloqueo).
   */
  confirmarEliminar(u: Usuario) {
    if (!u.id) return;
    const name = `${u.nombre ?? ''} ${u.apellido ?? ''}`.trim();
    if (!confirm(`¿Eliminar usuario ${name}? Esta acción es irreversible.`)) return;

    // Solo preguntar por hard si localmente sabemos que somos admin; backend validará de todos modos.
    let wantHard = false;
    if (this.miRol === 'admin') {
      wantHard = confirm('¿Desea eliminar permanentemente (borrado físico)? Aceptar = físico, Cancelar = bloqueo lógico.');
    }

    this.cargando = true;
    this.usuariosSvc.eliminar(u.id, wantHard).pipe(finalize(() => (this.cargando = false))).subscribe({
      next: () => {
        // Actualizar UI inmediatamente y forzar recarga para consistencia
        this.usuarios = this.usuarios.filter(x => x.id !== u.id);
        this.total = Math.max(0, this.total - 1);
        if (this.selectedUsuario?.id === u.id) this.selectedUsuario = null;
        // Forzar recarga desde servidor para confirmar estado
        this.listar(this.page);
      },
      error: err => {
        console.error('Error eliminando usuario', err);
        if (err?.status === 403) {
          this.errorMsg = err?.message || 'No autorizado para la operación solicitada';
        } else if (err?.status === 404) {
          this.errorMsg = 'Usuario no encontrado';
          this.listar(this.page);
        } else {
          this.errorMsg = err?.message || 'No se pudo eliminar';
        }
      }
    });
  }

  irPagina(n: number) {
    if (n < 1 || n > this.pages) return;
    this.listar(n);
  }

  // Decodifica token JWT local para extraer rol (solo para UX, no para seguridad)
  private getRoleFromToken(): string | null {
    const token = localStorage.getItem('token') || localStorage.getItem('access_token') || '';
    if (!token) return null;
    try {
      const parts = token.split('.');
      if (parts.length < 2) return null;
      const payload = JSON.parse(atob(parts[1]));
      return payload?.rol || payload?.role || null;
    } catch (e) {
      return null;
    }
  }
}
