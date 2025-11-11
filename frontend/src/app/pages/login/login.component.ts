import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { finalize } from 'rxjs/operators';

@Component({
  standalone: true,
  selector: 'app-login',
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterModule
  ],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css']
})
export class LoginComponent {
  form: FormGroup;
  loading = false;
  error = '';

  private returnUrl = '/menu-cliente';

  constructor(
    private fb: FormBuilder,
    private auth: AuthService,
    private router: Router,
    private route: ActivatedRoute
  ) {
    this.form = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(4)]]
    });

    const qReturn = this.route.snapshot.queryParamMap.get('returnUrl');
    if (qReturn) {
      this.returnUrl = qReturn;
    }
  }

  get f() {
    return this.form.controls;
  }

  onSubmit(): void {
    this.error = '';

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading = true;

    this.auth.login(this.form.value).pipe(
      finalize(() => this.loading = false)
    ).subscribe({
      next: (res: any) => {
        // Guardar tokens y usuario en localStorage con las claves que usan los servicios
        if (res?.access_token) {
          localStorage.setItem('token', res.access_token);
        }
        if (res?.refresh_token) {
          localStorage.setItem('refresh_token', res.refresh_token);
        }
        if (res?.usuario) {
          try {
            localStorage.setItem('usuario', JSON.stringify(res.usuario));
          } catch {
            // si falla stringify, guardar solo el id/email mínimamente
            if (res.usuario.id) localStorage.setItem('usuario_id', String(res.usuario.id));
            if (res.usuario.email) localStorage.setItem('usuario_email', res.usuario.email);
          }
        }

        // navegar a la ruta de retorno
        this.router.navigateByUrl(this.returnUrl);
      },
      error: (err) => {
        const msg = err?.error?.message ?? err?.message ?? 'Credenciales inválidas';
        this.error = msg;
      }
    });
  }
}
