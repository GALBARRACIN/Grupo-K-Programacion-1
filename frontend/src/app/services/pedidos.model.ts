// frontend/src/app/services/pedidos.model.ts
/**
 * Modelo de datos para pedidos y items.
 * Versión adaptada para mayor compatibilidad con distintos backends:
 * - campos alias (product_id / nombre / name)
 * - campos opcionales donde el backend puede devolver null/ausente
 * - items pueden venir vacíos o no incluir algunos campos
 */

export interface ItemPedido {
  id?: number;
  producto_id?: number;
  product_id?: number;           // alias por compatibilidad con distintos backends
  cantidad?: number;
  precio_unitario?: number;
  precio?: number;               // posible alias usado en frontend/backend
  nombre?: string | null;
  name?: string | null;          // alias
  imagen?: string | null;
  uiKey?: string;                // clave opcional para estado UI por fila (ej: "pedidoId_productoId")
  [key: string]: any;
}

export interface Usuario {
  id?: number;
  nombre?: string | null;
  name?: string | null;          // alias
  email?: string | null;
  [key: string]: any;
}

export interface Pedido {
  id?: number;

  // relación con usuario
  usuario_id?: number | null;
  usuario?: Usuario | null;

  // nombres alternativos que pueden venir del backend
  cliente_nombre?: string | null;
  cliente?: string | null;
  nombre_cliente?: string | null;
  customer_name?: string | null;

  // fecha / created
  fecha?: string | null;
  created_at?: string | null;
  createdAt?: string | null;

  estado?: string | null;

  // totales con alternativas
  total?: number | null;
  precio_total?: number | null;
  amount?: number | null;
  price?: number | null;

  direccion?: string | null;
  telefono?: string | null;

  // observaciones / notas con variantes
  observaciones?: string | null;
  notas?: string | null;
  notes?: string | null;
  comentario?: string | null;

  // items puede ser opcional (algunas respuestas devuelven pedidos sin items embebidos)
  items?: ItemPedido[] | any;

  // cualquier campo extra que venga del backend
  [key: string]: any;
}

/**
 * Respuesta paginada esperada por el frontend al listar pedidos
 */
export interface RespuestaPaginadaPedidos {
  pedidos: Pedido[];
  total: number;
  pages: number;
  page: number;
}
