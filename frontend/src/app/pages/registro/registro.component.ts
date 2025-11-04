import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { RouterModule, Router } from '@angular/router';
import { finalize } from 'rxjs/operators';
import { AuthService } from '../../services/auth.service';

@Component({
  standalone: true,
  selector: 'app-registro',
  imports: [CommonModule, ReactiveFormsModule, RouterModule],
  templateUrl: './registro.component.html',
  styleUrls: ['./registro.component.css']
})
export class RegistroComponent {
  form: FormGroup;
  loading = false;
  feedback = '';
  fieldErrors: Record<string, string> = {};

  constructor(
    private fb: FormBuilder,
    private auth: AuthService,
    private router: Router
  ) {
    this.form = this.fb.group({
      fullname: ['', [Validators.required, Validators.maxLength(120)]],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(4)]],
      confirm_password: ['', [Validators.required]],
      rol: ['cliente', [Validators.required]] // siempre 'cliente'
    }, { validators: this.passwordsMatchValidator });
  }

  get f() { return this.form.controls; }

  private passwordsMatchValidator(group: FormGroup) {
    const p = group.get('password')?.value;
    const c = group.get('confirm_password')?.value;
    return p === c ? null : { passwordsMismatch: true };
  }

  submit(): void {
    this.feedback = '';
    this.fieldErrors = {};

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      if (this.form.errors?.['passwordsMismatch']) {
        this.fieldErrors['confirm_password'] = 'Las contraseñas no coinciden';
      }
      return;
    }

    const payload = {
      nombre: this.f['fullname'].value,
      email: this.f['email'].value,
      password: this.f['password'].value,
      rol: this.f['rol'].value // siempre 'cliente'
    };

    this.loading = true;
    this.auth.register(payload).pipe(
      finalize(() => this.loading = false)
    ).subscribe({
      next: (res) => {
        this.feedback = res?.message ?? 'Usuario creado correctamente';
        setTimeout(() => this.router.navigateByUrl('/login'), 900);
      },
      error: (err: any) => {
        if (!err || err.status === 0) {
          this.feedback = 'No se pudo conectar con el servidor';
          return;
        }

        if (err.status === 409) {
          const body = err.error ?? {};
          const msg = body?.message ?? 'El usuario ya existe';
          this.fieldErrors['email'] = msg;
          this.feedback = msg;
          return;
        }

        const body = err.error ?? {};
        if (body?.errors && typeof body.errors === 'object') {
          Object.keys(body.errors).forEach(key => {
            this.fieldErrors[key] = body.errors[key];
          });
          this.feedback = body?.message ?? 'Revisá los campos indicados';
          return;
        }

        if (body?.message) {
          this.feedback = body.message;
          if (/email/i.test(body.message)) this.fieldErrors['email'] = body.message;
          return;
        }

        if (err.status === 404) {
          this.feedback = 'Endpoint no encontrado (404). Verificá la URL del backend';
          return;
        }

        this.feedback = err.statusText || 'Error al crear usuario';
      }
    });
  }
}
