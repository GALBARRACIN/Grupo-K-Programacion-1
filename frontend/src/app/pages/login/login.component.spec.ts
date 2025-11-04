import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { of, throwError } from 'rxjs';

import { LoginComponent } from './login.component';
import { AuthService } from '../../services/auth.service';

class AuthServiceStub {
  // por defecto simula login exitoso
  login(payload: any) {
    return of({
      access_token: 'fake-jwt-token',
      refresh_token: 'fake-refresh',
      usuario: { id: 1, email: payload.email, rol: 'user' }
    });
  }
  getToken() { return localStorage.getItem('token'); }
  getRefreshToken() { return localStorage.getItem('refresh_token'); }
  logoutLocal() { localStorage.removeItem('token'); localStorage.removeItem('refresh_token'); localStorage.removeItem('usuario'); localStorage.removeItem('rol'); }
  isAuthenticated() { return !!localStorage.getItem('token'); }
}

describe('LoginComponent', () => {
  let component: LoginComponent;
  let fixture: ComponentFixture<LoginComponent>;
  let authStub: AuthServiceStub;
  let router: Router;

  beforeEach(waitForAsync(async () => {
    await TestBed.configureTestingModule({
      imports: [
        RouterTestingModule.withRoutes([]),
        ReactiveFormsModule,
        LoginComponent
      ],
      providers: [
        { provide: AuthService, useClass: AuthServiceStub }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(LoginComponent);
    component = fixture.componentInstance;
    authStub = TestBed.inject(AuthService) as unknown as AuthServiceStub;
    router = TestBed.inject(Router);
    fixture.detectChanges();
  }));

  it('should create login component', () => {
    expect(component).toBeTruthy();
  });

  it('form should be invalid when empty', () => {
    component.form.reset();
    expect(component.form.invalid).toBeTrue();
    expect(component.f['email'].errors).toBeTruthy();
    expect(component.f['password'].errors).toBeTruthy();
  });

  it('should call auth.login and navigate on successful submit', waitForAsync(() => {
    const navigateSpy = spyOn(router, 'navigateByUrl');
    component.form.setValue({ email: 'test@example.com', password: '1234' });

    // spy sobre el stub para asegurar que se llama
    const loginSpy = spyOn(authStub, 'login').and.callThrough();

    component.onSubmit();

    fixture.whenStable().then(() => {
      expect(loginSpy).toHaveBeenCalledOnceWith({ email: 'test@example.com', password: '1234' });
      expect(navigateSpy).toHaveBeenCalled();
    });
  }));

  it('should set error message on login failure', waitForAsync(() => {
    // Forzar que login devuelva error
    const err = { error: { message: 'Invalid credentials' } };
    spyOn(authStub, 'login').and.returnValue(throwError(() => err));
    component.form.setValue({ email: 'bad@example.com', password: 'bad' });

    component.onSubmit();

    fixture.whenStable().then(() => {
      expect(component.loading).toBeFalse();
      expect(component.error).toBe('Invalid credentials');
    });
  }));
});