import { useRef } from 'react';
import { useOrderEvents } from './use-order-events';
import { toast } from './use-toast';
import { useNavigationStore, useNotificationsStore } from '@/store';
import {
  formatOrderNumber,
  formatTableLabel,
  orderTypeFromApi,
  playNotificationSound,
} from '@/utils';
import type { ApiOrder, ApiOrderStatus, AppNotification, NotificationKind } from '@/types';

/** El aviso en pantalla vive 3 s: justo para leerlo sin tapar la interfaz. */
const TOAST_DURATION_MS = 3000;
/** Margen del cierre de respaldo por si el cursor queda encima del toast. */
const TOAST_FORCE_CLOSE_MS = 400;

const TYPE_LABELS: Record<string, string> = {
  mesa: 'Mesa',
  'para-llevar': 'Para llevar',
  domicilio: 'Domicilio',
};

/** Línea descriptiva: tipo/mesa del pedido y cliente si lo hay. */
function orderSummary(order: ApiOrder): string {
  const type = orderTypeFromApi(order);
  const place = type === 'mesa' ? formatTableLabel(order.tableNumber) : TYPE_LABELS[type];
  return order.customerName ? `${place} · ${order.customerName}` : place;
}

/** `true` si el perfil de la sesión ve ese módulo (`/menus/mine`). */
function canSeePath(path: string): boolean {
  const { menus, isAdmin } = useNavigationStore.getState();
  if (isAdmin) return true;
  return menus.some(
    (menu) =>
      menu.path === path || menu.submenus.some((submenu) => submenu.path === path),
  );
}

/** Aviso al usuario: siempre en la campana y en pantalla; el sonido solo si no está silenciado. */
function notify(kind: NotificationKind, order: ApiOrder): void {
  const number = formatOrderNumber(order.orderNumber);
  const title = kind === 'order_created' ? `Nuevo pedido ${number}` : `Pedido ${number} listo`;
  const notification: AppNotification = {
    id: `${kind}-${order.id}-${Date.now()}`,
    kind,
    title,
    description: orderSummary(order),
    orderId: order.id,
    orderNumber: order.orderNumber,
    createdAt: Date.now(),
  };

  const store = useNotificationsStore.getState();
  store.push(notification);

  const { dismiss } = toast({
    variant: kind === 'order_created' ? 'info' : 'success',
    title,
    description: notification.description,
    duration: TOAST_DURATION_MS,
  });
  // Radix pausa el temporizador mientras el cursor está encima del toast:
  // este respaldo lo cierra igual, en cualquier perfil y con el ratón quieto.
  setTimeout(() => dismiss(), TOAST_DURATION_MS + TOAST_FORCE_CLOSE_MS);

  // El silencio solo corta el sonido: el toast sigue saliendo igual.
  if (!store.muted) playNotificationSound(kind);
}

/**
 * Notificaciones de pedidos en tiempo real para la campana del header:
 *
 * - pedido **creado** → solo el perfil que ve Cocina;
 * - pedido que pasa a **listo** → solo el perfil que ve Mesas/Pedidos.
 *
 * La audiencia se resuelve con los módulos del menú del perfil (no con el
 * nombre del perfil: se puede renombrar o crear perfiles propios). El
 * ADMINISTRADOR ve los dos. El aviso "listo" solo salta en la **transición**
 * a `ready`: un update posterior de un pedido ya listo no repite el aviso.
 *
 * El toast dura 3 s y se cierra igual aunque el cursor esté encima; la
 * campana tiene un silencio que **solo corta el sonido** (el toast y la
 * lista siguen funcionando igual).
 */
export function useOrderNotifications(): void {
  /** Último estado conocido por pedido (para detectar el paso a `ready`). */
  const lastStatus = useRef(new Map<number, ApiOrderStatus>());

  useOrderEvents({
    onOrderCreated: (order) => {
      lastStatus.current.set(order.id, order.status);
      if (canSeePath('/cocina')) notify('order_created', order);
    },
    onOrderUpdated: (order) => {
      const previous = lastStatus.current.get(order.id);
      lastStatus.current.set(order.id, order.status);
      if (
        previous !== 'ready' &&
        order.status === 'ready' &&
        (canSeePath('/mesas') || canSeePath('/pedidos'))
      ) {
        notify('order_ready', order);
      }
    },
    onOrderDeleted: (info) => {
      lastStatus.current.delete(info.id);
    },
  });
}
