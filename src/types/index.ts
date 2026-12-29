// Product Types
export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  image?: string;
  categoryId: string;
  isAvailable: boolean;
  stock?: number;
}

export interface Category {
  id: string;
  name: string;
  icon?: string;
  order: number;
}

// Order Types
export interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  /** Imagen miniatura del producto (si la tiene); se usa en las filas del carrito. */
  productImage?: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  notes?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  items: OrderItem[];
  subtotal: number;
  tax: number;
  total: number;
  status: OrderStatus;
  type: OrderType;
  /** Nombre de la mesa ("Mesa 2") o legado numérico ("5"). Ver `formatTableLabel`. */
  tableNumber?: string;
  customerName?: string;
  /** Notas libres del pedido (columna `orders.notes`). */
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
  estimatedTime?: number; // in minutes
}

export type OrderStatus =
  | 'pending'
  | 'preparing'
  | 'ready'
  | 'delivered'
  | 'paid'
  | 'cancelled';

export type OrderType =
  | 'para-llevar'
  | 'mesa'
  | 'domicilio';

// Payment Types
export interface Payment {
  id: string;
  orderId: string;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  createdAt: Date;
}

export type PaymentMethod =
  | 'cash'
  | 'card'
  | 'qr';

export type PaymentStatus =
  | 'pending'
  | 'completed'
  | 'failed'
  | 'refunded';

// User Types
export interface User {
  id: string;
  name: string;
  role: UserRole;
  avatar?: string;
}

export type UserRole =
  | 'admin'
  | 'cashier'
  | 'kitchen';

// Auth Types
export interface LoginCredentials {
  email: string;
  password: string;
  rememberMe?: boolean;
}

// API Types (backend)
export interface ApiResponse<T> {
  code: number;
  msg: string;
  transactionId: string;
  timestamp: string;
  data: T;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// Ubicaciones (API /locations)
export interface Country {
  id: number;
  name: string;
}

export interface Departament {
  id: number;
  name: string;
  code: number | null;
  countryId: number | null;
}

export interface City {
  id: number;
  name: string;
  departamentId: number | null;
  codeCity: string | null;
}

// Sedes (API /headquarters) — alcance empresa del JWT
export interface Headquarters {
  id: number;
  name: string;
  address: string | null;
  companyId: number | null;
  countryId: number | null;
  departamentId: number | null;
  cityId: number | null;
}

export interface ListHeadquartersParams {
  page?: number;
  limit?: number;
  search?: string;
}

/** Campos editables de una sede (`PUT /headquarters/:id`). Todo opcional. */
export interface UpdateHeadquarterPayload {
  name?: string;
  address?: string;
  countryId?: number;
  departamentId?: number;
  cityId?: number;
}

// Restaurante de la sede (API /restaurants/mine) — relación 1:1 con la sede
/** Estados de la carta digital ( CHECK `ck_restaurants_status` ). */
export type RestaurantStatus = 'draft' | 'active' | 'suspended';

export interface Restaurant {
  id: number;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  phone: string | null;
  whatsapp: string | null;
  tipNotice: string | null;
  headquarterId: number;
  status: RestaurantStatus;
}

/** Respuesta de `GET`/`POST`/`PUT`/`POST image /restaurants/mine`. */
export interface MyRestaurantView {
  headquarter: Headquarters;
  restaurant: Restaurant | null;
  /** URL de la carta digital de la sede; `null` mientras no exista. */
  cartaUrl: string | null;
}

/** Alta (`POST /restaurants/mine`): solo los campos editables del restaurante. */
export interface CreateRestaurantPayload {
  logoUrl?: string;
  description?: string;
  phone?: string;
  whatsapp?: string;
  tipNotice?: string;
}

/**
 * Guardado conjunto (`PUT /restaurants/mine`): datos editables de la sede y
 * del restaurante en el mismo body. Ausente = conservar; string vacío en los
 * campos del restaurante los deja en `null`.
 */
export interface UpdateMyRestaurantPayload {
  name?: string;
  address?: string;
  countryId?: number;
  departamentId?: number;
  cityId?: number;
  logoUrl?: string;
  description?: string;
  phone?: string;
  whatsapp?: string;
  tipNotice?: string;
}

// Registro (API /auth/register)
export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  telephone?: string;
  companyName: string;
  companyAddress?: string;
  countryId?: number;
  departamentId?: number;
  cityId?: number;
}

export interface RegisterResponse {
  userId: number;
  companyId: number;
  headquarterId: number;
  name: string;
  email: string;
  companyName: string;
}

// Activación de cuenta (API /auth)
export interface ActivateAccountPayload {
  token: string;
}

export interface ResendActivationPayload {
  email: string;
}

// Recuperación de contraseña (API /auth)
export interface ForgotPasswordPayload {
  email: string;
}

export interface ResetPasswordPayload {
  token: string;
  newPassword: string;
}

export interface MessageResponse {
  message: string;
}

// Sesión (API /auth/login y /auth/refresh)
export interface AuthUser {
  id: number;
  name: string;
  email: string;
  companyId: number | null;
  profileId: number;
  headquarterId: number | null;
}

/**
 * Perfil propio (`GET`/`PUT /auth/profile`): los datos del usuario con los
 * NOMBRES de perfil, empresa y sede resueltos (en el JWT solo viajan ids).
 * A diferencia de `ApiUser` no exige el módulo Usuarios: siempre es el
 * usuario leyendo lo suyo.
 */
export interface AuthProfile {
  id: number;
  name: string;
  email: string;
  telephone: string | null;
  status: ApiUserStatus;
  isOwner: boolean;
  profile: { id: number; name: string; type: string } | null;
  company: Company | null;
  headquarter: {
    id: number;
    name: string;
    address: string | null;
    countryId: number | null;
    departamentId: number | null;
    cityId: number | null;
  } | null;
}

/** Empresa (`companys`) — API `/companies/mine`. */
export interface Company {
  id: number;
  name: string;
}

/** Campos editables del propio perfil (`PUT /auth/profile`). */
export interface UpdateProfilePayload {
  name?: string;
  email?: string;
  telephone?: string | null;
}

/** Cambio de contraseña propio (`PUT /auth/password`). */
export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface LoginPayload {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface LoginResult {
  accessToken: string;
  user: AuthUser;
}

export interface RegisterData {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  phone?: string;
  role?: UserRole;
}

export interface AuthResponse {
  user: User;
  token: string;
  expiresAt: Date;
}

// Shift Types
export interface Shift {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
}

// Secciones y Mesas (API /sections y /tables) — alcance sede del JWT
export interface Section {
  id: number;
  name: string;
  headquarterId: number;
  createdBy: number;
}

/** Estado de activación de la mesa (columna `status` de la BD: ACTIVO/INACTIVO). */
export type TableActiveStatus = 'ACTIVO' | 'INACTIVO';

/**
 * Estado de ocupación de la mesa. SOLO existe en el front: se deriva de las
 * órdenes activas (pending/preparing/ready) cruzadas por `idTable`.
 */
export type FloorTableStatus = 'available' | 'occupied';

export interface RestaurantTable {
  id: number;
  name: string;
  cantPeople: number;
  sectionId: number;
  createdBy: number;
  status: TableActiveStatus;
}

/**
 * Mesa de piso/pedidos: `RestaurantTable` enriquecida con la sección y con
 * el estado de ocupación derivado de las órdenes activas.
 */
export interface FloorTable {
  id: number;
  name: string;
  cantPeople: number;
  sectionId: number;
  sectionName: string;
  status: TableActiveStatus;
  floorStatus: FloorTableStatus;
  /** Id del pedido activo (solo si está ocupada): permite abrir su detalle. */
  orderId?: string;
  orderNumber?: string;
  customerName?: string;
}

export interface CreateSectionPayload {
  name: string;
}

export interface UpdateSectionPayload {
  name?: string;
}

export interface CreateTablePayload {
  name: string;
  cantPeople: number;
  sectionId: number;
  status?: TableActiveStatus;
}

export interface UpdateTablePayload {
  name?: string;
  cantPeople?: number;
  sectionId?: number;
  status?: TableActiveStatus;
}

export interface ListSectionsParams {
  page?: number;
  limit?: number;
  search?: string;
}

export interface ListTablesParams extends ListSectionsParams {
  sectionId?: number;
  status?: TableActiveStatus;
}

// Categorías (API /categories) — alcance sede del JWT
/**
 * Categoría del backend (`categories`). A diferencia del tipo `Category` del
 * catálogo mock, el backend expone `color` y `active` (sin icono ni orden).
 */
export interface ApiCategory {
  id: number;
  name: string;
  color: string | null;
  active: boolean;
  headquarterId: number | null;
  userId: number | null;
}

export interface CreateCategoryPayload {
  name: string;
  color?: string;
}

export interface UpdateCategoryPayload {
  name?: string;
  color?: string;
  active?: boolean;
}

export interface ListCategoriesParams {
  page?: number;
  limit?: number;
  search?: string;
  active?: boolean;
}

// Productos (API /products) — alcance sede del JWT
/**
 * Producto del backend (`products`). A diferencia del tipo `Product` del
 * catálogo mock, los ids son numéricos y la imagen se guarda como **ruta
 * relativa** en `imageUrl` (`productos/prod-<uuid>.webp`): para mostrarla usa
 * `resolveStorageUrl()`.
 */
export interface ApiProduct {
  id: number;
  name: string;
  categoryId: number;
  price: number;
  cost: number;
  available: boolean | null;
  description: string | null;
  imageUrl: string | null;
  headquarterId: number | null;
  userId: number | null;
  /**
   * Artículo de inventario vinculado (`inventory_items.id`). Si tiene, vender
   * este producto genera una salida de stock. `null` = sin control de stock
   * (los platos).
   */
  inventoryItemId: number | null;
}

export interface CreateProductPayload {
  name: string;
  categoryId: number;
  price: number;
  cost: number;
  available?: boolean;
  description?: string;
  /** URL externa opcional; la imagen del formulario viaja aparte (multipart). */
  imageUrl?: string;
  /** Artículo de inventario asociado; `null` = sin control de stock. */
  inventoryItemId?: number | null;
}

export interface UpdateProductPayload {
  name?: string;
  categoryId?: number;
  price?: number;
  cost?: number;
  available?: boolean;
  description?: string;
  imageUrl?: string;
  /** `null` quita el vínculo con inventario. */
  inventoryItemId?: number | null;
}

export interface ListProductsParams {
  page?: number;
  limit?: number;
  search?: string;
  categoryId?: number;
  available?: boolean;
}

// Inventario (API /inventory)
/**
 * Tipos de movimiento de stock. Los valores viajan en **inglés** (check
 * constraint de la BD) y la UI los traduce con `INVENTORY_MOVEMENT_LABELS`.
 * `INITIAL_STOCK`/`ENTRY`/`ADJUSTMENT_IN` suman stock; el resto lo restan
 * (helper `addsStock`).
 */
export type InventoryMovementType =
  | 'INITIAL_STOCK'
  | 'ENTRY'
  | 'EXIT'
  | 'ADJUSTMENT_IN'
  | 'ADJUSTMENT_OUT'
  | 'RETURN_EXIT'
  | 'WASTE'
  | 'CONSUMPTION';

/**
 * Alcance de una categoría de inventario (`inventory_categories.type`):
 * `SYSTEM` = catálogo del sistema (solo lectura) · `EMPRESA` = de la empresa.
 */
export type InventoryCategoryType = 'SYSTEM' | 'EMPRESA';

/** Categoría de inventario — alcance empresa del JWT. */
export interface ApiInventoryCategory {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
  /** Anulable: las categorías SYSTEM no pertenecen a una empresa. */
  companyId: number | null;
  type: InventoryCategoryType;
}

export interface CreateInventoryCategoryPayload {
  name: string;
  description?: string;
}

export interface UpdateInventoryCategoryPayload {
  name?: string;
  description?: string;
  isActive?: boolean;
}

export interface ListInventoryCategoriesParams {
  page?: number;
  limit?: number;
  search?: string;
  isActive?: boolean;
}

/**
 * Tipo de unidad de medida (`measurement_units.type`). Agrupa las unidades
 * del catálogo por naturaleza (cantidad, peso, volumen…).
 */
export type MeasurementUnitType =
  | 'QUANTITY'
  | 'WEIGHT'
  | 'VOLUME'
  | 'LENGTH'
  | 'AREA'
  | 'PACKAGING';

/**
 * Alcance de una unidad de medida (`measurement_units.mode`): `SYSTEM` =
 * configuración del sistema (solo lectura) · `COMPANY` = creada por una sede.
 */
export type MeasurementUnitMode = 'SYSTEM' | 'COMPANY';

/** Unidad de medida del catálogo (SYSTEM solo lectura; COMPANY editable). */
export interface ApiMeasurementUnit {
  id: number;
  name: string;
  abbreviation: string;
  type: MeasurementUnitType;
  isActive: boolean;
  mode: MeasurementUnitMode;
  /** Sede que la creó (`mode = 'COMPANY'`); `null` en las del sistema. */
  headquarterId: number | null;
  /** Factor de conversión a la unidad base (1 en la unidad base). */
  baseConversionFactor: number;
  /** ¿Es la unidad base (de su tipo)? */
  isBaseUnit: boolean;
}

export interface ListMeasurementUnitsParams {
  page?: number;
  limit?: number;
  search?: string;
  isActive?: boolean;
}

export interface CreateMeasurementUnitPayload {
  name: string;
  abbreviation: string;
  type: MeasurementUnitType;
  isActive?: boolean;
  /** Factor de conversión a la unidad base (> 0). */
  baseConversionFactor: number;
  isBaseUnit: boolean;
}

export interface UpdateMeasurementUnitPayload {
  name?: string;
  abbreviation?: string;
  type?: MeasurementUnitType;
  isActive?: boolean;
  baseConversionFactor?: number;
  isBaseUnit?: boolean;
}

/**
 * Unidad alternativa de un artículo (`inventory_item_units`): fila de
 * conversión a la unidad base del artículo. El catálogo de unidades es global
 * (`measurementUnitId` → `measurement_units`).
 */
export interface ApiInventoryItemUnit {
  id: number;
  inventoryItemId: number;
  measurementUnitId: number;
  /** Cuántas unidades base contiene una de esta unidad (> 0). */
  conversionFactor: number;
  barcode: string | null;
  isBaseUnit: boolean;
  isPurchaseUnit: boolean;
  isDefault: boolean;
  isActive: boolean;
}

export interface CreateInventoryItemUnitPayload {
  measurementUnitId: number;
  /** Cuántas unidades base contiene una de esta unidad (debe ser 1 si es la base). */
  conversionFactor: number;
  barcode?: string;
  isPurchaseUnit?: boolean;
  isDefault?: boolean;
}

export interface UpdateInventoryItemUnitPayload {
  conversionFactor?: number;
  /** `''` borra el código de barras de la fila. */
  barcode?: string;
  isPurchaseUnit?: boolean;
  isDefault?: boolean;
}

/**
 * Artículo de inventario. El catálogo es por sede (la empresa va implícita en
 * la sede del JWT); `code` es único dentro de la sede y se puede repetir en
 * otras. `currentStock` es el stock de la sede del JWT, calculado desde
 * `inventory_movements` por el backend.
 */
export interface ApiInventoryItem {
  id: number;
  inventoryCategoryId: number | null;
  code: string | null;
  name: string;
  description: string | null;
  /**
   * @deprecated Deprecado en favor de `baseUnitId`; se conserva por
   * compatibilidad con datos existentes. La UI ya no lo edita.
   */
  unitOfMeasure: string;
  /** Unidad base del catálogo (`measurement_units`); `null` si no está asignada. */
  baseUnitId: number | null;
  barcode: string | null;
  minimumStock: number;
  /** `null` = sin tope de stock. */
  maximumStock: number | null;
  /** Si el artículo se puede configurar en el menú del cliente. */
  allowMenuConfig: boolean;
  /**
   * Costo unitario VIGENTE: promedio ponderado de las entradas. Lo calcula el
   * backend (no se digita). El precio de venta vive en `products.price`.
   */
  costPrice: number;
  trackInventory: boolean;
  isActive: boolean;
  currentStock?: number;
}

export interface CreateInventoryItemPayload {
  name: string;
  /** Vacío/omitido → el backend lo genera (BEB-COC-001). */
  code?: string;
  description?: string;
  inventoryCategoryId?: number;
  unitOfMeasure?: string;
  baseUnitId?: number;
  barcode?: string;
  minimumStock?: number;
  maximumStock?: number | null;
  allowMenuConfig?: boolean;
  trackInventory?: boolean;
  isActive?: boolean;
}

export interface UpdateInventoryItemPayload {
  name?: string;
  code?: string;
  description?: string;
  inventoryCategoryId?: number;
  unitOfMeasure?: string;
  baseUnitId?: number;
  barcode?: string;
  minimumStock?: number;
  /** `null` explícito lo borra. */
  maximumStock?: number | null;
  allowMenuConfig?: boolean;
  trackInventory?: boolean;
  isActive?: boolean;
}

export interface ListInventoryItemsParams {
  page?: number;
  limit?: number;
  search?: string;
  inventoryCategoryId?: number;
  isActive?: boolean;
}

/** Movimiento (kardex) de la sede del JWT, enriquecido con nombres. */
export interface ApiInventoryMovement {
  id: number;
  headquarterId: number;
  inventoryItemId: number;
  movementType: InventoryMovementType;
  /** Cantidad registrada en `unitId` (`null` = unidad base del artículo). */
  quantity: number;
  /** Unidad registrada (`measurement_units.id`); `null` = unidad base. */
  unitId: number | null;
  /** Factor usado al registrar (cantidad → unidad base); `null` si no aplica. */
  conversionFactor: number | null;
  /** Cantidad convertida a unidad base (`quantity × conversionFactor`). */
  baseQuantity: number | null;
  /** Stock en unidad base antes/después de registrar el movimiento. */
  quantityBefore: number | null;
  quantityAfter: number | null;
  /** Costo total de la línea (`quantity × unit_cost` en la unidad registrada). */
  totalCost: number | null;
  /** Costo unitario: solo en las ENTRADAS (alimenta el costo vigente). */
  unitCost: number | null;
  /** Precio de venta: solo en las SALIDAS (sale price del producto). */
  unitPrice: number | null;
  reference: string | null;
  reason: string | null;
  createdBy: number | null;
  createdAt: string | null;
  /**
   * Anulación (`POST /inventory/movements/:id/void`): el movimiento sigue en
   * el kardex pero ya **no cuenta** ni para el stock ni para el costo vigente.
   * `voidedAt` con valor = anulado.
   */
  voidedAt: string | null;
  voidedBy: number | null;
  voidReason: string | null;
  /** Quién anuló (solo lo resuelve el listado; la creación no lo trae). */
  voidedByName?: string | null;
  itemName: string;
  createdByName: string | null;
  /** Método de pago: solo en ENTRADAS y DEVOLUCIONES (null en el resto). */
  paymentMethod?: InventoryMovementPaymentMethod | null;
  /** Caja que pagó en efectivo (solo con `paymentMethod: 'Cash'`). */
  cashRegisterId?: number | null;
}

/** Métodos de pago de una entrada/devolución de inventario. */
export type InventoryMovementPaymentMethod = 'Cash' | 'Card' | 'Transfer';

export interface CreateInventoryMovementPayload {
  inventoryItemId: number;
  movementType: InventoryMovementType;
  /** Siempre positiva: el sentido lo da `movementType`. */
  quantity: number;
  /**
   * Unidades por cada elemento de `quantity` (1 paquete × 20 = 20). El
   * producto `quantity × conversionFactor` es el total de unidades base que
   * mueve el stock. Si se omite, `quantity` ya está en unidades base.
   */
  conversionFactor?: number;
  /**
   * Unidad de `quantity` (`measurement_units.id`). Omitida → la cantidad ya
   * está en la unidad base del artículo.
   */
  unitId?: number;
  unitCost?: number;
  /** Costo TOTAL del lote (p.ej. canasta de30): deriva `unitCost`. */
  totalCost?: number;
  /** Precio de venta unitario en las salidas. */
  unitPrice?: number;
  reference?: string;
  reason?: string;
  /** Solo en `ENTRY`/`RETURN_EXIT`: método de pago del movimiento. */
  paymentMethod?: InventoryMovementPaymentMethod | null;
  /** Caja que paga en efectivo; debe pertenecer a la sede. */
  cashRegisterId?: number | null;
}

export interface ListInventoryMovementsParams {
  page?: number;
  limit?: number;
  inventoryItemId?: number;
  movementType?: InventoryMovementType;
  /** Fecha `YYYY-MM-DD` (inclusive). */
  dateFrom?: string;
  /** Fecha `YYYY-MM-DD` (inclusive). */
  dateTo?: string;
  search?: string;
}

// Órdenes (API /orders)
export type ApiOrderStatus = 'pending' | 'preparing' | 'ready' | 'delivered' | 'paid' | 'cancelled';

export interface ApiOrderItem {
  id: number | null;
  productId: number;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  productName?: string;
}

export interface ApiOrder {
  id: number;
  orderNumber: string;
  customerName: string | null;
  tableNumber: string | null;
  status: ApiOrderStatus;
  subtotal: number;
  discount: number;
  total: number;
  orderDatetime: string;
  paymentMethod: string | null;
  notes: string | null;
  headquarterId: number | null;
  userId: number | null;
  idTable: number | null;
  /** Etiqueta del tipo: 'Mesa' | 'Para Llevar' | 'Domicilio'. */
  orderType?: string;
  /** Entrega a domicilio (solo presentes en ese tipo de orden). */
  address?: string | null;
  customerPhone?: string | null;
  items: ApiOrderItem[];
}

export interface ListOrdersParams {
  page?: number;
  limit?: number;
  /** Un estado (`pending`) o varios separados por coma (`pending,preparing`). */
  status?: ApiOrderStatus | string;
  search?: string;
  /** ISO UTC (p. ej. `2026-11-23T05:00:00.000Z`) o `YYYY-MM-DD` heredado. */
  dateFrom?: string;
  /** ISO UTC (exclusivo) o `YYYY-MM-DD` heredado. */
  dateTo?: string;
}

export interface CreateOrderPayload {
  customerName?: string;
  tableNumber?: string;
  idTable?: number;
  discount?: number;
  notes?: string;
  items: { productId: number; quantity: number }[];
  orderType?: OrderType;
  /** Opcionales; se envían con `orderType: 'domicilio'` (vacío → null). */
  address?: string;
  customerPhone?: string;
}

export interface UpdateOrderPayload {
  status?: ApiOrderStatus;
  customerName?: string;
  tableNumber?: string;
  /** `null` limpia la mesa (cambio de tipo de pedido). */
  idTable?: number | null;
  discount?: number;
  paymentMethod?: string;
  notes?: string;
  orderType?: OrderType;
  address?: string;
  customerPhone?: string;
}

/** Estado de la factura (`invoices.status`): pendiente de emitir, emitida (DIAN) o anulada. */
export type ApiInvoiceStatus = 'pending' | 'emitted' | 'cancelled';

/** Método de pago que acepta `invoices.payment_method` (BD: CHECK propio). */
export type InvoicePaymentMethod = 'Cash' | 'Card' | 'Transfer';

/** Renglón facturado de una factura (cuentas separadas: pagos por platos). */
export interface ApiInvoiceItem {
  id: number;
  invoiceId: number;
  /**
   * Plato del pedido que cubre este renglón. `null` en los pagos por importe
   * (partes iguales / monto libre) y en facturas antiguas sin renglones.
   */
  orderItemId: number | null;
  productId: number | null;
  /** Nombre congelado al facturar (el catálogo puede cambiar después). */
  productName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

/** Factura generada (`POST /invoices`, `GET /invoices/:id`). */
export interface ApiInvoice {
  id: number;
  orderId: number;
  invoiceNumber: string;
  customerName: string | null;
  customerIdentification: string | null;
  customerEmail: string | null;
  invoiceDatetime: string;
  subtotal: number;
  taxes: number;
  discount: number;
  total: number;
  /** Propina voluntaria: no forma parte de `total`. */
  voluntaryTip: number;
  paymentMethod: string | null;
  status: ApiInvoiceStatus;
  companyId: number | null;
  userId: number | null;
  /** Renglones facturados; vacío en facturas antiguas. */
  items?: ApiInvoiceItem[];
  /**
   * Caja en la que se cobró el pedido (`orders.cash_register_id`).
   * `null`/ausente en facturas antiguas; el listado lo trae por pedido.
   */
  cashRegisterId?: number | null;
}

/** Plato del pedido que cubre un pago parcial por platos. */
export interface CreateInvoiceItemPayload {
  orderItemId: number;
  /** Unidades enteras de ese plato que se cobran ahora. */
  quantity: number;
}

/**
 * Payload de `POST /invoices` (solo `orderId` es obligatorio).
 * Con `items` se registra un pago **por platos**; con `amount`, un pago
 * **por importe** (partes iguales o monto libre); sin ambos, la factura
 * cubre el pedido completo.
 */
export interface CreateInvoicePayload {
  orderId: number;
  customerName?: string;
  customerIdentification?: string;
  customerEmail?: string;
  taxes?: number;
  voluntaryTip?: number;
  paymentMethod?: InvoicePaymentMethod;
  status?: ApiInvoiceStatus;
  /** Pago por platos (cuentas separadas). */
  items?: CreateInvoiceItemPayload[];
  /** Pago por importe (partes iguales / monto libre). */
  amount?: number;
  /** Descripción del pago por importe (p. ej. "Partes iguales (1/3)"). */
  label?: string;
  /**
   * Caja seleccionada en la vista de Caja al cobrar: el backend la guarda
   * en `orders.cash_register_id` (fallback: la caja con sesión abierta).
   */
  cashRegisterId?: number;
}

/** Query de `GET /invoices` (fechas en formato `AAAA-MM-DD`). */
export interface ListInvoicesParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: ApiInvoiceStatus;
  /** Filtra por pedido (varias facturas por pedido). */
  orderId?: number;
  dateFrom?: string;
  dateTo?: string;
}

// ─── Cajas / Cuadre de caja (GET /cash-registers/current) ────────────────────

/** Estado de una sesión de caja (`cash_register_sessions.status`). */
export type CashSessionStatus = 'OPEN' | 'CLOSED';

/**
 * Tipo de movimiento (`cash_register_movements.movement_type`): `SALE` y
 * `REFUND` los inserta la facturación; el resto son manuales del cuadre.
 */
export type CashMovementType =
  | 'SALE'
  | 'INCOME'
  | 'EXPENSE'
  | 'REFUND'
  | 'CASH_WITHDRAWAL'
  | 'CASH_DEPOSIT';

/** Movimientos que el cajero registra a mano (la venta es automática). */
export type ManualCashMovementType = Exclude<CashMovementType, 'SALE'>;

/** Caja física de la sede (`cash_registers`). */
export interface ApiCashRegister {
  id: number;
  headquarterId: number;
  name: string;
  code: string;
  description: string | null;
  isActive: boolean;
  /** Usuario asignado (perfil CAJA); `null` = sin asignar. */
  assignedUserId: number | null;
}

/** Sesión de apertura/cierre (cuadre) de una caja. */
export interface ApiCashSession {
  id: number;
  cashRegisterId: number;
  openedBy: number;
  closedBy: number | null;
  openingAmount: number;
  /** Efectivo CONTADO al cerrar (solo sesiones cerradas). */
  closingAmount: number | null;
  /** Efectivo esperado: inicial + entradas − salidas (al cerrar). */
  expectedAmount: number | null;
  /** contado − esperado: positivo = sobrante, negativo = faltante. */
  differenceAmount: number | null;
  status: CashSessionStatus;
  openedAt: string;
  closedAt: string | null;
  openingNotes: string | null;
  closingNotes: string | null;
}

/** Movimiento de una sesión de caja. */
export interface ApiCashMovement {
  id: number;
  cashRegisterSessionId: number;
  movementType: CashMovementType;
  amount: number;
  description: string | null;
  referenceId: string;
  createdBy: number;
  createdAt: string;
}

/** Σ por tipo de la sesión abierta (resumen del cuadre en vivo). */
export interface CashSessionSummary {
  sales: number;
  income: number;
  expenses: number;
  refunds: number;
  withdrawals: number;
  deposits: number;
  /** Efectivo esperado en caja. */
  expected: number;
}

/** Respuesta de `GET /cash-registers/current`. */
export interface CashRegisterCurrentState {
  register: ApiCashRegister;
  activeSession: ApiCashSession | null;
  summary: CashSessionSummary | null;
  /**
   * `true` si la sede tiene ALGUNA caja con sesión abierta (no
   * necesariamente la seleccionada): el cobro se permite mientras
   * haya una caja operando.
   */
  anySessionOpen: boolean;
}

export interface OpenCashSessionPayload {
  openingAmount: number;
  openingNotes?: string;
}

export interface CloseCashSessionPayload {
  closingAmount: number;
  closingNotes?: string;
}

export interface CreateCashMovementPayload {
  movementType: ManualCashMovementType;
  amount: number;
  description?: string;
  referenceId?: string;
}

/** Alta de caja desde Configuración (`POST /cash-registers`). */
export interface CreateCashRegisterPayload {
  headquarterId: number;
  name: string;
  code: string;
  description?: string | null;
  /** `null` = sin asignar. */
  assignedUserId?: number | null;
}

/** Edición/activación de caja (`PUT /cash-registers/:id`), campos parciales. */
export interface UpdateCashRegisterPayload {
  name?: string;
  code?: string;
  description?: string | null;
  /** `null` limpia el usuario asignado. */
  assignedUserId?: number | null;
  isActive?: boolean;
}

export interface ListCashRegistersParams {
  page?: number;
  limit?: number;
  headquarterId?: number;
  search?: string;
}

// ─── Reportes (GET /reports/sales) ───────────────────────────────────────────

/** Producto con sus ventas en el período del reporte. */
export interface ReportProductSales {
  productId: number;
  name: string;
  description: string | null;
  categoryId: number | null;
  categoryName: string | null;
  categoryColor: string | null;
  /** Unidades vendidas. */
  units: number;
  /** Ingresos (Σ subtotales de línea). */
  revenue: number;
}

/** Participación de una categoría sobre las unidades vendidas del período. */
export interface ReportCategoryMix {
  categoryId: number | null;
  name: string;
  color: string | null;
  units: number;
  /** Porcentaje (0–100). */
  percentage: number;
}

/** Reporte de ventas de la sede (`GET /reports/sales`). */
export interface SalesReport {
  range: {
    dateFrom: string | null;
    dateTo: string | null;
  };
  summary: {
    /** Pedidos no cancelados creados en el período. */
    totalOrders: number;
    /** Unidades vendidas en el período. */
    totalUnits: number;
    topProduct: ReportProductSales | null;
    lowestProduct: ReportProductSales | null;
  };
  /** Ranking y detalle: productos con ventas, de mayor a menor. */
  products: ReportProductSales[];
  /** Distribución de unidades por categoría. */
  categoryMix: ReportCategoryMix[];
}

// ─── Informes detallados (GET /reports/products-daily, /orders, /items) ──────

/** Producto consumido en un día concreto del rango. */
export interface ProductDailyRow {
  /** Día `AAAA-MM-DD` (fecha del pedido). */
  day: string;
  productId: number;
  name: string;
  categoryName: string | null;
  categoryColor: string | null;
  /** Unidades consumidas en ese día. */
  units: number;
  /** Ingresos del producto ese día (Σ subtotales de línea). */
  revenue: number;
}

/** Productos consumidos día a día del período (`GET /reports/products-daily`). */
export interface ProductsDailyReport {
  range: {
    dateFrom: string | null;
    dateTo: string | null;
  };
  rows: ProductDailyRow[];
  totals: {
    units: number;
    revenue: number;
  };
}

/** Pedido del informe de pedidos, con mesa, factura(s) generada(s) y caja. */
export interface OrderReportRow {
  id: number;
  orderNumber: string;
  orderDatetime: string;
  /** Nombre de la mesa (`tables.name`) o el `table_number` legado. */
  tableName: string | null;
  customerName: string | null;
  /** Estado crudo del pedido (`pending`, `preparing`, …). */
  status: string;
  subtotal: number;
  discount: number;
  total: number;
  /** Número de platos (renglones) del pedido. */
  itemCount: number;
  /** Números de factura generados (cuentas separadas incluidas). */
  invoices: string[];
  /** Métodos de pago de las facturas (o el del pedido sin factura). */
  paymentMethods: string[];
  /** Nombre de la caja en la que se cobró. */
  cashRegisterName: string | null;
}

/** Informe de pedidos del período (`GET /reports/orders`). */
export interface OrdersReport {
  range: {
    dateFrom: string | null;
    dateTo: string | null;
  };
  rows: OrderReportRow[];
  totals: {
    /** Pedidos del rango (incluidos cancelados). */
    orders: number;
    cancelled: number;
    /** Suma de `total` de los pedidos no cancelados. */
    total: number;
  };
}

/** Plato consumido dentro de un pedido. */
export interface ConsumedItemRow {
  orderId: number;
  orderNumber: string;
  orderDatetime: string;
  tableName: string | null;
  productName: string;
  categoryName: string | null;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

/** Platos consumidos del período (`GET /reports/items`). */
export interface ConsumedItemsReport {
  range: {
    dateFrom: string | null;
    dateTo: string | null;
  };
  rows: ConsumedItemRow[];
  totals: {
    /** Unidades consumidas (Σ cantidades). */
    units: number;
    /** Importe de las líneas (Σ subtotales). */
    amount: number;
  };
}

// ─── Dashboard (GET /reports/dashboard) ──────────────────────────────────────

/** Métricas de un día: pedidos **no cancelados** de la sede. */
export interface DaySalesSummary {
  /** Ingresos: Σ total de los pedidos del día (subtotal − descuento). */
  sales: number;
  /** Pedidos no cancelados creados en el día. */
  orders: number;
  /** Unidades vendidas. */
  units: number;
  /** Ventas ÷ pedidos (0 si no hubo pedidos). */
  avgTicket: number;
}

/**
 * Variación de cada KPI respecto al día anterior, en porcentaje con un
 * decimal. `null` cuando ayer no tuvo base (0), para no pintar deltas raros.
 */
export interface DashboardDelta {
  sales: number | null;
  orders: number | null;
  units: number | null;
  avgTicket: number | null;
}

export interface DashboardKpis {
  today: DaySalesSummary;
  yesterday: DaySalesSummary;
  delta: DashboardDelta;
}

/** Pedidos sin cobrar: los activos y los entregados pendientes de pago. */
export interface ActiveOrdersSummary {
  pending: number;
  preparing: number;
  ready: number;
  delivered: number;
  total: number;
}

/** Mesas ACTIVAS de la sede y cuántas están ocupadas. */
export interface TablesSummary {
  total: number;
  occupied: number;
  available: number;
}

/** Artículo sin stock vigente en la sede (stock ≤ 0). */
export interface StockAlert {
  id: number;
  name: string;
  unitOfMeasure: string;
  stock: number;
}

export interface DashboardAlerts {
  /** Hasta 10 artículos agotados. */
  outOfStock: StockAlert[];
  /** Facturas de la sede todavía sin cobrar. */
  pendingInvoices: number;
  /** Pedidos cancelados en el día. */
  cancelledOrders: number;
}

/** Pedido reciente del día (tabla "Últimos Movimientos"). */
export interface RecentOrder {
  id: number;
  orderNumber: string;
  customerName: string | null;
  status: ApiOrderStatus;
  total: number;
  /** ISO desde la API; se pinta en hora local. */
  orderDatetime: string;
}

/** Snapshot del dashboard de la sede para un día. */
export interface DashboardReport {
  /** Día del reporte (`AAAA-MM-DD`). */
  date: string;
  kpi: DashboardKpis;
  activeOrders: ActiveOrdersSummary;
  tables: TablesSummary;
  products: ReportProductSales[];
  categoryMix: ReportCategoryMix[];
  alerts: DashboardAlerts;
  recentOrders: RecentOrder[];
}

// ─── Reporte financiero (GET /reports/financial) ─────────────────────────────

/** Ingresos de un método de pago en el período (facturas cobradas). */
export interface FinancialIncomeByMethod {
  /** `Cash` | `Card` | `Transfer` | `Sin definir`. */
  method: string;
  invoices: number;
  total: number;
  /** Propinas cobradas con ese método (fuera de `total`; son del mesero). */
  tips: number;
}

/** Reporte financiero de la sede en un rango de fechas. */
export interface FinancialReport {
  range: {
    dateFrom: string | null;
    dateTo: string | null;
  };
  income: {
    /** Σ `invoices.total` (facturas cobradas: `pending` + `emitted`). */
    total: number;
    /** Σ `invoices.voluntary_tip` (no entra en `total`). */
    tips: number;
    byMethod: FinancialIncomeByMethod[];
  };
  /** Egresos: nómina pagada + compras de insumos + gastos operativos. */
  expenses: {
    payroll: number;
    purchases: number;
    operating: number;
    total: number;
  };
  profit: {
    /** Ingresos − Egresos. */
    net: number;
    /** Margen neto (0–100) sobre los ingresos; `0` sin ingresos. */
    marginPct: number;
  };
}

// Empleados (API /employees) — alcance sede del JWT
/** Empleado del backend (`employees`). */
export interface ApiEmployee {
  id: number;
  noDocument: string | null;
  name: string;
  phone: string;
  email: string | null;
  /** Fecha `YYYY-MM-DD` o `null`. */
  birthdate: string | null;
  active: boolean;
  headquarterId: number | null;
}

export interface CreateEmployeePayload {
  noDocument?: string;
  name: string;
  phone: string;
  /** `null` limpia el correo. */
  email?: string | null;
  /** `YYYY-MM-DD`; `null` limpia la fecha. */
  birthdate?: string | null;
  active?: boolean;
}

export interface UpdateEmployeePayload {
  noDocument?: string | null;
  name?: string;
  phone?: string;
  email?: string | null;
  birthdate?: string | null;
  active?: boolean;
}

export interface ListEmployeesParams {
  page?: number;
  limit?: number;
  search?: string;
  active?: boolean;
}

// Pagos de empleados (API /payments-employees) — alcance sede vía empleado
export type ApiPaymentEmployeeStatus = 'DRAFT' | 'PAID' | 'VOIDED';

export interface ApiPaymentEmployee {
  id: number;
  periodStartDate: string;
  periodEndDate: string;
  /** ISO 8601. */
  paymentDate: string;
  subtotal: number;
  totalAdvances: number;
  totalDeductions: number;
  /** Columna `total_payd`. */
  totalPaid: number;
  notes: string | null;
  status: ApiPaymentEmployeeStatus;
  employeeId: number;
}

export interface CreatePaymentEmployeePayload {
  employeeId: number;
  periodStartDate: string;
  periodEndDate: string;
  subtotal: number;
  totalAdvances: number;
  totalDeductions: number;
  totalPaid: number;
  paymentDate?: string;
  notes?: string | null;
  /** `VOIDED` solo se alcanza con `DELETE`. */
  status?: 'DRAFT' | 'PAID';
}

export interface UpdatePaymentEmployeePayload {
  periodStartDate?: string;
  periodEndDate?: string;
  paymentDate?: string;
  subtotal?: number;
  totalAdvances?: number;
  totalDeductions?: number;
  totalPaid?: number;
  notes?: string | null;
  status?: 'DRAFT' | 'PAID';
}

export interface ListPaymentEmployeesParams {
  employeeId: number;
  page?: number;
  limit?: number;
  status?: ApiPaymentEmployeeStatus;
}

// Ajustes de nómina (API /payroll-adjustments) — alcance sede vía empleado
export type ApiPayrollAdjustmentStatus = 'EARRING' | 'APPLIED' | 'CANCELLED';

export interface ApiPayrollAdjustment {
  id: number;
  /** Columna `concepto`. */
  concept: string;
  /** Positivo suma al pago, negativo lo descuenta. */
  adjustmentValue: number;
  description: string | null;
  employeeId: number;
  status: ApiPayrollAdjustmentStatus;
}

export interface CreatePayrollAdjustmentPayload {
  employeeId: number;
  concept: string;
  adjustmentValue: number;
  description?: string | null;
  status?: 'EARRING' | 'APPLIED';
}

export interface UpdatePayrollAdjustmentPayload {
  concept?: string;
  adjustmentValue?: number;
  description?: string | null;
  status?: ApiPayrollAdjustmentStatus;
}

export interface ListPayrollAdjustmentsParams {
  employeeId: number;
  page?: number;
  limit?: number;
  status?: ApiPayrollAdjustmentStatus;
}

// Nómina: configuración de pagos por empleado (API /payroll-templates)
/** Frecuencia de pago configurada en la plantilla de un empleado. */
export type ApiPayrollFrequency = 'DAILY' | 'WEEKLY' | 'FORTNIGHTLY' | 'MONTHLY';

export const PAYROLL_FREQUENCY_LABELS: Record<ApiPayrollFrequency, string> = {
  DAILY: 'Diaria',
  WEEKLY: 'Semanal',
  FORTNIGHTLY: 'Quincenal',
  MONTHLY: 'Mensual',
};

/** Configuración de pago de un empleado (un único registro por empleado). */
export interface ApiPayrollTemplate {
  frequency: ApiPayrollFrequency;
  /** Monto base (subtotal) pagado en cada período. */
  baseAmount: number;
  notes: string | null;
  active: boolean;
}

/** Fila del listado: empleado + su configuración (`null` si no tiene). */
export interface ApiPayrollTemplateRow {
  employeeId: number;
  employeeName: string;
  employeeActive: boolean;
  template: ApiPayrollTemplate | null;
}

export interface UpsertPayrollTemplatePayload {
  frequency: ApiPayrollFrequency;
  baseAmount: number;
  notes?: string | null;
  active?: boolean;
}

/** Ajuste aplicado a un cálculo previo de nómina. */
export interface PreviewAdjustmentRow {
  id: number;
  concept: string;
  adjustmentValue: number;
}

/** Fila del cálculo previo: lo que se sugerirá pagar a un empleado. */
export interface ApiPayrollPreviewRow {
  employeeId: number;
  employeeName: string;
  frequency: ApiPayrollFrequency;
  /** Período PROPIO del empleado, derivado de su frecuencia. */
  periodStartDate: string;
  periodEndDate: string;
  subtotal: number;
  bonuses: number;
  advances: number;
  deductions: number;
  totalPaid: number;
  adjustments: PreviewAdjustmentRow[];
  /**
   * `true` si ya existe un pago para este empleado en SU período: se muestra
   * marcado como pagado y no se vuelve a pagar.
   */
  alreadyPaid: boolean;
}

export interface PreviewPayrollPayload {
  /** Fecha de referencia: cada empleado resuelve su período a partir de ella. */
  referenceDate: string;
  /** Restringe el cálculo a estos empleados; si se omite, a todos. */
  employeeIds?: number[];
}

// Usuarios (API /users) — alcance empresa del JWT
export type ApiUserStatus = 'ACTIVO' | 'INACTIVO';

/**
 * Usuario del backend (`users`). Sin contraseña ni hash; el nombre del perfil
 * NO viene en la respuesta, se resuelve cruzando `profileId` con
 * `GET /profiles`.
 */
export interface ApiUser {
  id: number;
  name: string;
  email: string;
  telephone: string | null;
  isOwner: boolean;
  companyId: number | null;
  profileId: number;
  headquarterId: number | null;
  status: ApiUserStatus;
  acceptTerms: boolean;
  acceptPolicies: boolean;
}

export interface ListUsersParams {
  page?: number;
  limit?: number;
  search?: string;
}

/** `password` es obligatorio solo al crear; la sede la define la empresa. */
export interface CreateUserPayload {
  name: string;
  email: string;
  password: string;
  telephone?: string;
  profileId: number;
  headquarterId: number;
  isOwner?: boolean;
}

export interface UpdateUserPayload {
  name?: string;
  email?: string;
  telephone?: string;
  profileId?: number;
  headquarterId?: number;
  isOwner?: boolean;
  /**
   * Activa/desactiva la cuenta. El backend rechaza cambiarte a ti mismo
   * (`403`: te dejaría sin poder iniciar sesión).
   */
  status?: ApiUserStatus;
}

// Perfiles de usuario (API /profiles) — alcance empresa del JWT
/**
 * Perfil: `SYSTEM` lo creó la plataforma (no se edita ni se borra, el
 * backend responde `403`); `COMPANY` lo creó la empresa del token.
 */
export type ApiProfileType = 'SYSTEM' | 'COMPANY';

export interface ApiProfile {
  id: number;
  /** Nombre del perfil (máx. 50). */
  profile: string;
  type: ApiProfileType;
  companyId: number;
}

export interface CreateProfilePayload {
  profile: string;
}

export interface UpdateProfilePayload {
  profile?: string;
}

// Navegación (API /menus, /submenus, /permissions) — catálogo global
/**
 * Menú de primer nivel. `groupName` es el bloque del sidebar
 * (`PRINCIPAL`, `CONFIGURACIÓN`, `SISTEMA`); el `icon` es el nombre del
 * icono de `lucide-react` que el frontend resuelve con `NavIcon`.
 */
export interface ApiMenu {
  id: number;
  menu: string;
  icon: string;
  path: string;
  groupName: string | null;
  createdBy: number;
}

/** Submenú: página anidada dentro de un menú. */
export interface ApiSubmenu {
  id: number;
  submenu: string;
  icon: string;
  path: string;
  menuId: number;
  groupName: string;
  createdBy: number;
}

/** Permiso: al menos uno de `menuId`, `submenuId` o `actionId` viene informado. */
export interface ApiPermission {
  id: number;
  menuId: number | null;
  submenuId: number | null;
  actionId: number | null;
}

export interface ApiNavigationSubmenu {
  id: number;
  submenu: string;
  icon: string;
  path: string;
  groupName: string;
}

export interface ApiNavigationMenu {
  id: number;
  menu: string;
  icon: string;
  path: string;
  groupName: string | null;
  submenus: ApiNavigationSubmenu[];
}

/** Respuesta de `GET /menus/mine`: sidebar del perfil del JWT. */
export interface ApiNavigation {
  /** `true` para el perfil ADMINISTRADOR: ve todo el catálogo. */
  isAdmin: boolean;
  menus: ApiNavigationMenu[];
}

// Notificaciones en tiempo real (campana del header)
export type NotificationKind = 'order_created' | 'order_ready';

/**
 * Aviso mostrado en la campana del header. Vive en memoria (se pierde al
 * recargar la página); nace de los eventos del socket de pedidos. La lista
 * solo guarda lo **pendiente**: marcarlo como leído lo borra.
 */
export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  description: string;
  orderId: number;
  orderNumber: string;
  /** `Date.now()` → pintar con `formatRelativeTime`. */
  createdAt: number;
}

// Pago de nómina en lote (API /payments-employees/batch)
export interface BatchPaymentItem {
  employeeId: number;
  /** Período PROPIO del empleado; si falta, usa el rango general del lote. */
  periodStartDate?: string;
  periodEndDate?: string;
  subtotal: number;
  totalAdvances: number;
  totalDeductions: number;
  totalPaid: number;
  notes?: string | null;
}

export interface CreatePaymentsBatchPayload {
  /** Rango general: respaldo para las filas que no traen sus propias fechas. */
  periodStartDate?: string;
  periodEndDate?: string;
  paymentDate?: string;
  status?: 'DRAFT' | 'PAID';
  notes?: string | null;
  items: BatchPaymentItem[];
}

export interface BatchPaymentSkipped {
  employeeId: number;
  reason: string;
}

export interface BatchPaymentResult {
  created: ApiPaymentEmployee[];
  skipped: BatchPaymentSkipped[];
  /** Cantidad de ajustes pendientes pasados a `APPLIED`. */
  adjustmentsApplied: number;
}

/**
 * Fila del historial de pagos de la sede (`GET /payments-employees/history`):
 * el pago con el nombre de quien lo recibió.
 */
export interface ApiPaymentHistoryRow extends ApiPaymentEmployee {
  employeeName: string;
  /**
   * Frecuencia derivada del ancho del período: 'Diaria' | 'Semanal' |
   * 'Quincenal' | 'Mensual', o `null` si el rango no encaja con ninguna.
   */
  frequencyLabel: string | null;
}

export interface ListPaymentHistoryParams {
  page?: number;
  limit?: number;
  status?: ApiPaymentEmployeeStatus;
  /** Filtro sobre `periodStartDate` (inclusive). */
  dateFrom?: string;
  /** Filtro sobre `periodStartDate` (inclusive). */
  dateTo?: string;
}

// ─── Gastos operativos (API /expenses) — alcance sede ────────────────────────

/** Mismos valores que las facturas: `Cash` | `Card` | `Transfer`. */
export type ExpensePaymentMethod = 'Cash' | 'Card' | 'Transfer';

/** Gasto operativo de la sede (`GET /expenses`). */
export interface Expense {
  id: number;
  concept: string;
  category: string | null;
  amount: number;
  /** Fecha del gasto `YYYY-MM-DD`. */
  expenseDate: string;
  paymentMethod: ExpensePaymentMethod | null;
  notes: string | null;
  headquarterId: number;
  /** Usuario que registró el gasto. */
  userId: number | null;
  /** Caja que pagó en efectivo (`expenses.cash_register_id`); null si no aplica. */
  cashRegisterId?: number | null;
}

export interface CreateExpensePayload {
  concept: string;
  category?: string | null;
  amount: number;
  /** `YYYY-MM-DD`. */
  expenseDate: string;
  paymentMethod?: ExpensePaymentMethod | null;
  /** Caja que saca la plata (solo con `paymentMethod: 'Cash'`). */
  cashRegisterId?: number | null;
  notes?: string | null;
}

export type UpdateExpensePayload = Partial<CreateExpensePayload>;

export interface ListExpensesParams {
  page?: number;
  limit?: number;
  /** Filtro sobre `expenseDate` (inclusive). */
  dateFrom?: string;
  /** Filtro sobre `expenseDate` (inclusive). */
  dateTo?: string;
  category?: string;
  search?: string;
}

// ── Recetas por plato (API /products/:id/recipe) ────────────────────────────

/** Ingrediente de receta: cantidad en la unidad del artículo de inventario. */
export interface ApiRecipeIngredient {
  id: number;
  inventoryItemId: number;
  /** Fila de `inventory_item_units` (define la unidad de `quantity`). */
  inventoryItemUnitId: number;
  /** Cantidad en esa unidad (p. ej. 0.5 kg o 200 g). */
  quantity: number;
  notes: string | null;
  /** Solo en respuestas enriquecidas (listado de unidades ya cargadas). */
  inventoryItemName?: string;
  unitAbbreviation?: string;
}

/** Receta de un producto del menú. */
export interface ApiRecipe {
  id: number;
  productId: number;
  name: string;
  description: string | null;
  /** Rendimiento (p. ej. 4 porciones). */
  yieldQuantity: number;
  preparationTime: number | null;
  instructions: string | null;
  isActive: boolean;
  ingredients: ApiRecipeIngredient[];
}

export interface RecipeIngredientPayload {
  inventoryItemId: number;
  inventoryItemUnitId: number;
  quantity: number;
  notes?: string | null;
}

export interface UpsertRecipePayload {
  name: string;
  /** `undefined` = conservar la descripción ya guardada en BD. */
  description?: string | null;
  /** Por defecto 1 si se omite. */
  yieldQuantity?: number;
  preparationTime?: number | null;
  instructions?: string | null;
  isActive?: boolean;
  ingredients: RecipeIngredientPayload[];
}
