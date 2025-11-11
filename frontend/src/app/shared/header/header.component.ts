import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  standalone: true,
  selector: 'app-header',
  imports: [CommonModule, RouterModule],
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.css']
})
export class HeaderComponent {
  // Controla el estado del menú móvil usado en la plantilla
  toggleMobile = false;

  constructor(private auth: AuthService, private router: Router) {}

  get isLoggedIn(): boolean {
    return this.auth.isAuthenticated();
  }

  get usuario(): any | null {
    return this.auth.getUsuario();
  }

  get rol(): string | null {
    return this.auth.getRol();
  }

  get isEmployee(): boolean {
    const r = (this.rol ?? '').toString().toLowerCase();
    return r === 'employee' || r === 'empleado' || r === 'admin' || r === 'administrador';
  }

  get isAdmin(): boolean {
    const r = (this.rol ?? '').toString().toLowerCase();
    return r === 'admin' || r === 'administrador';
  }

  onLogout(): void {
    this.auth.logoutLocal();
    this.router.navigate(['/login']);
  }
}
