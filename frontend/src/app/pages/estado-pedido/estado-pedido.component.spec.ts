import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RouterTestingModule }      from '@angular/router/testing';

import { EstadoPedidoComponent } from './estado-pedido.component';

describe('EstadoPedidoComponent', () => {
  let component: EstadoPedidoComponent;
  let fixture: ComponentFixture<EstadoPedidoComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        RouterTestingModule,
        EstadoPedidoComponent
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(EstadoPedidoComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create estado-pedido component', () => {
    expect(component).toBeTruthy();
  });
});
