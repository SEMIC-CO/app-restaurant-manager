import {
  cashRegisterService,
  invoiceService,
  orderService,
  productService,
} from '@/services';
import type {
  ApiCashMovement,
  ApiCashSession,
  ApiInvoice,
  ApiOrder,
} from '@/types';

/** Modo del listado de movimientos (normal / con ítems del pedido). */
export type PrintCuadreMode = 'normal' | 'detailed';

/** Renglón de pedido (o de factura) para el listado detallado. */
export interface PrintCuadreItem {
  name: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

/** Desglose opcional de un movimiento (ítems del pedido asociado). */
export interface PrintCuadreMovementDetail {
  orderNumber?: string;
  items: PrintCuadreItem[];
}

/** Mapa `movements.id` → desglose (modo detallado). */
export type MovementDetailsMap = Map<number, PrintCuadreMovementDetail>;

/** `AAAA-MM-DD` en horario local. */
export function toISODate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Referencia de un `SALE`: el backend guarda `ORD-<orderNumber>`
 * (p. ej. `ORD-20261025-0007`). Devuelve el número de pedido crudo.
 */
function parseOrderNumber(referenceId: string): string | null {
  const ref = referenceId.trim();
  if (!ref) return null;
  if (ref.startsWith('ORD-')) return ref.slice(4);
  return ref;
}

function itemsFromOrder(
  order: ApiOrder,
  nameByProduct: Map<number, string>,
): PrintCuadreItem[] {
  return order.items.map((item) => ({
    name: nameByProduct.get(item.productId) ?? `Producto #${item.productId}`,
    quantity: item.quantity,
    unitPrice: Number(item.unitPrice),
    subtotal: Number(item.subtotal),
  }));
}

function itemsFromInvoice(invoice: ApiInvoice): PrintCuadreItem[] {
  if (invoice.items && invoice.items.length > 0) {
    return invoice.items.map((item) => ({
      name: item.productName || `Producto #${item.productId ?? '—'}`,
      quantity: item.quantity,
      unitPrice: Number(item.unitPrice),
      subtotal: Number(item.subtotal),
    }));
  }
  return [];
}

/** Recorre `GET /orders` por página para el rango de fechas del día. */
async function loadOrdersForDays(days: string[]): Promise<ApiOrder[]> {
  const collected: ApiOrder[] = [];
  const seen = new Set<number>();
  for (const day of days) {
    for (let page = 1; page <= 10; page += 1) {
      const resp = await orderService.list({
        page,
        limit: 100,
        dateFrom: day,
        dateTo: day,
      });
      if (resp.code !== 200) break;
      for (const order of resp.data.items) {
        if (seen.has(order.id)) continue;
        seen.add(order.id);
        collected.push(order);
      }
      if (page >= resp.data.totalPages) break;
    }
  }
  return collected;
}

/**
 * Carga ítems de pedido para el modo detallado:
 * - `SALE` → pedido por `referenceId` (`ORD-<número>`)
 * - `REFUND` → factura por `referenceId` (id numérico) y sus renglones
 */
export async function loadMovementDetails(
  movements: ApiCashMovement[],
  session: ApiCashSession,
): Promise<MovementDetailsMap> {
  const details: MovementDetailsMap = new Map();
  const saleMoves = movements.filter((m) => m.movementType === 'SALE');
  const refundMoves = movements.filter((m) => m.movementType === 'REFUND');
  if (saleMoves.length === 0 && refundMoves.length === 0) return details;

  const nameByProduct = new Map<number, string>();
  try {
    const products = await productService.listAll();
    for (const product of products) nameByProduct.set(product.id, product.name);
  } catch {
    // Sin catálogo: se usan `Producto #id`.
  }

  const daySet = new Set<string>();
  daySet.add(toISODate(new Date(session.openedAt)));
  if (session.closedAt) daySet.add(toISODate(new Date(session.closedAt)));
  for (const movement of movements) {
    if (movement.createdAt) daySet.add(toISODate(new Date(movement.createdAt)));
  }

  const orders = await loadOrdersForDays([...daySet]);
  const orderByNumber = new Map<string, ApiOrder>();
  for (const order of orders) orderByNumber.set(order.orderNumber, order);

  for (const movement of saleMoves) {
    const orderNumber = parseOrderNumber(movement.referenceId);
    if (!orderNumber) continue;
    const order =
      orderByNumber.get(orderNumber) ??
      orderByNumber.get(`ORD-${orderNumber}`) ??
      orderByNumber.get(movement.referenceId);
    if (!order) continue;
    details.set(movement.id, {
      orderNumber: order.orderNumber,
      items: itemsFromOrder(order, nameByProduct),
    });
  }

  for (const movement of refundMoves) {
    const invoiceId = Number(movement.referenceId);
    if (!Number.isFinite(invoiceId) || invoiceId <= 0) continue;
    try {
      const resp = await invoiceService.getById(invoiceId);
      if (resp.code !== 200 || !resp.data) continue;
      const items = itemsFromInvoice(resp.data);
      if (items.length === 0) continue;
      details.set(movement.id, { items });
    } catch {
      // Factura no disponible: el movimiento queda sin desglose.
    }
  }

  return details;
}

/** Movimientos de una sesión concreta (recorriendo páginas). */
export async function loadSessionMovements(
  registerId: number,
  sessionId: number,
): Promise<ApiCashMovement[]> {
  const collected: ApiCashMovement[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const resp = await cashRegisterService.listMovements(registerId, sessionId, {
      page,
      limit: 100,
    });
    if (resp.code !== 200) break;
    collected.push(...resp.data.items);
    if (page >= resp.data.totalPages) break;
  }
  return collected;
}
