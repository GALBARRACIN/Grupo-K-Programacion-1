// frontend/src/app/pages/gestion-clientes/gestion-clientes.component.ts
import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { UsuariosService } from '../../services/usuarios.service';
import { Usuario } from '../../services/usuario.model';
import { AuthService } from '../../services/auth.service';
import { Subscription, timer } from 'rxjs';

@Component({
  standalone: true,
  selector: 'app-gestion-clientes',
  imports: [CommonModule, FormsModule],
  templateUrl: './gestion-clientes.component.html',
  styleUrls: ['./gestion-clientes.component.css']
})
export class GestionClientesComponent implements OnInit, OnDestroy {
  clientes: Usuario[] = [];
  cargando = false;
  errorMsg = '';
  page = 1;
  perPage = 12;
  pages = 0;
  total = 0;

  q = '';
  emailFilter = '';

  currentUserRole: string | null = null;

  // opcion: polling suave para detectar cambios externos (opcional)
  private pollSub?: Subscription;
  private visibilityHandler = () => { /* placeholder */ };
  private externalChangeHandler = (e: Event) => {
    // escucha eventos CustomEvent con detail opcional { reason: 'edit'|'delete' }
    try {
      // refrescar la lista manteniendo la página actual
      this.listar(this.page);
    } catch (err) { /* ignore */ }
  };

  constructor(private usuariosSvc: UsuariosService, private auth: AuthService) {}

  ngOnInit(): void {
    const user = (this.auth && (this.auth as any).getUser) ? (this.auth as any).getUser() : null;
    this.currentUserRole = user?.rol ?? user?.role ?? null;
    this.listar();

    // Suscribirse a eventos globales para refrescar listados cuando otra parte de la app emita cambios
    // Por ejemplo: window.dispatchEvent(new CustomEvent('usuarios:changed', { detail: { reason: 'delete' } }));
    window.addEventListener('usuarios:changed', this.externalChangeHandler as EventListener);

    // También añadimos un polling ligero cada 30s solo si la pestaña está visible (evita missing updates)
    // Esto es opcional y puede comentarse si no se desea polling.
    this.pollSub = timer(30000, 30000).subscribe(() => {
      if (document.visibilityState === 'visible') {
        this.listar(this.page);
      }
    });
  }

  ngOnDestroy(): void {
    window.removeEventListener('usuarios:changed', this.externalChangeHandler as EventListener);
    if (this.pollSub) this.pollSub.unsubscribe();
  }

  /**
   * Lista solo clientes. Usa listarClientes() para forzar rol=cliente.
   * Además aplica filtrado defensivo en cliente-side para eliminar cualquier usuario con rol distinto a "cliente".
   */
  listar(page = 1) {
    this.cargando = true;
    this.errorMsg = '';
    this.page = Math.max(1, page);

    this.usuariosSvc
      .listarClientes(this.page, this.perPage, this.q || undefined, this.emailFilter || undefined)
      .pipe(finalize(() => (this.cargando = false)))
      .subscribe({
        next: res => {
          const normalized = (v?: string) => (v ?? '').toString().trim().toLowerCase();
          const filtered = (res.usuarios || []).filter(u => {
            const roleVal = (u.rol ?? (u as any)['role']) as string | undefined;
            const r = normalized(roleVal);
            return r === 'cliente';
          });

          this.clientes = filtered;
          this.total = typeof res.total === 'number' ? Math.min(res.total, filtered.length) : filtered.length;
          this.pages = res.pages ?? Math.max(1, Math.ceil(this.total / this.perPage));
        },
        error: err => {
          console.error('Error listando clientes', err);
          this.errorMsg = err?.message || err?.error?.message || 'Error cargando clientes';
          this.clientes = [];
          this.total = 0;
          this.pages = 0;
        }
      });
  }

  buscar() {
    this.listar(1);
  }

  limpiarFiltro() {
    this.q = '';
    this.emailFilter = '';
    this.listar(1);
  }

  irPagina(n: number) {
    if (n < 1 || n > this.pages) return;
    this.listar(n);
  }

  isAdminView(): boolean {
    return this.currentUserRole === 'admin';
  }

  // Métodos para acciones que actualizan la base: llaman al backend y refrescan la lista.
  // Estos métodos permiten que la vista se actualice inmediatamente después de editar o eliminar.

  /**
   * Actualiza un usuario (parcial). Luego refresca la página actual.
   * Uso: this.actualizar(id, { nombre: 'Nuevo' });
   */
  actualizar(id: number, updates: Partial<Usuario>) {
    if (!id) return;
    this.cargando = true;
    this.usuariosSvc
      .actualizar(id, updates)
      .pipe(finalize(() => (this.cargando = false)))
      .subscribe({
        next: _ => {
          // emitir evento global para notificar otras partes si es necesario
          try { window.dispatchEvent(new CustomEvent('usuarios:changed', { detail: { reason: 'edit', id } })); } catch (e) {}
          // refrescar listado para mostrar cambios
          this.listar(this.page);
        },
        error: err => {
          console.error('Error actualizando usuario', err);
          this.errorMsg = err?.message || err?.error?.message || 'Error actualizando usuario';
        }
      });
  }

  /**
   * Elimina (bloquea) un usuario. Luego refresca la página actual.
   * Confirma antes de ejecutar.
   */
  eliminar(id: number) {
    if (!id) return;
    const ok = window.confirm('¿Seguro que querés bloquear este usuario?');
    if (!ok) return;

    this.cargando = true;
    this.usuariosSvc
      .eliminar(id)
      .pipe(finalize(() => (this.cargando = false)))
      .subscribe({
        next: _ => {
          // notificar globalmente
          try { window.dispatchEvent(new CustomEvent('usuarios:changed', { detail: { reason: 'delete', id } })); } catch (e) {}
          // Si al eliminar se vació la página, retroceder una página si corresponde
          // refrescar desde backend para reflejar estado real
          const maybePage = this.page;
          // reload after a short delay to allow DB to commit if needed
          setTimeout(() => {
            // después de eliminar revisamos si la página actual quedó fuera de rango
            this.listar(maybePage);
            // si la página actual quedó vacía y no es la 1, ir a la anterior
            // la lista se autoreajustará en listar() según el total devuelto por backend
          }, 150);
        },
        error: err => {
          console.error('Error bloqueando usuario', err);
          this.errorMsg = err?.message || err?.error?.message || 'Error bloqueando usuario';
        }
      });
  }
}
