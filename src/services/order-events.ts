import { io, type Socket } from 'socket.io-client';
import type { ApiOrder } from '@/types';
import { refreshSession } from './useFetch';

/** Socket.IO vive en el mismo servidor que la API (sin `/api/v1`). */
const SOCKET_ORIGIN = new URL(import.meta.env.VITE_URL_API).origin;
/** Evita disparar refreshes repetidos si el servidor está caído o rechazando. */
const AUTH_REFRESH_COOLDOWN_MS = 10_000;
let lastAuthRefreshAt = 0;

function isAuthSocketError(error: Error): boolean {
  const msg = (error.message || '').toLowerCase();
  return (
    msg.includes('unauthorized') ||
    msg.includes('jwt') ||
    msg.includes('token') ||
    msg.includes('auth') ||
    msg.includes('401')
  );
}

export interface OrderEventHandlers {
  onOrderCreated?: (order: ApiOrder) => void;
  onOrderUpdated?: (order: ApiOrder) => void;
  onOrderDeleted?: (info: { id: number }) => void;
}

export interface OrderEventsSubscription {
  disconnect: () => void;
}

interface SingletonState {
  token: string;
  socket: Socket;
  subscribers: Set<OrderEventHandlers>;
  disposeTimer: ReturnType<typeof setTimeout> | null;
}

let activeState: SingletonState | null = null;

function dispatch<K extends keyof OrderEventHandlers>(
  event: K,
  ...args: Parameters<NonNullable<OrderEventHandlers[K]>>
): void {
  if (!activeState) return;
  for (const handlers of activeState.subscribers) {
    const fn = handlers[event] as
      | ((...params: Parameters<NonNullable<OrderEventHandlers[K]>>) => void)
      | undefined;
    fn?.(...args);
  }
}

function createSocket(token: string): Socket {
  const socket = io(SOCKET_ORIGIN, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
  });

  socket.on('order:created', (order: ApiOrder) =>
    dispatch('onOrderCreated', order),
  );
  socket.on('order:updated', (order: ApiOrder) =>
    dispatch('onOrderUpdated', order),
  );
  socket.on('order:deleted', (info: { id: number }) =>
    dispatch('onOrderDeleted', info),
  );
  // Si el JWT de 15 min venció en una pantalla pasiva (Cocina, Dashboard,
  // Entregas) y el socket intenta reconectar, renovamos la sesión una vez por
  // ventana de cooldown; al actualizarse el token en el store, `useOrderEvents`
  // reconecta automáticamente con el token nuevo.
  socket.on('connect_error', (error: Error) => {
    const now = Date.now();
    if (
      isAuthSocketError(error) &&
      now - lastAuthRefreshAt >= AUTH_REFRESH_COOLDOWN_MS
    ) {
      lastAuthRefreshAt = now;
      void refreshSession();
    }
  });

  return socket;
}

/**
 * Suscripción compartida a los eventos de pedidos (Socket.IO).
 *
 * Reutiliza una única conexión por sesión (access token): evita abrir y cerrar
 * sockets repetidos al navegar o bajo el doble montaje de React StrictMode.
 * Cierra la conexión real 150 ms después de que se va el último suscriptor.
 */
export function connectOrderEvents(
  accessToken: string,
  handlers: OrderEventHandlers,
): OrderEventsSubscription {
  if (activeState && activeState.token !== accessToken) {
    disconnectOrderEvents();
  }

  if (!activeState) {
    activeState = {
      token: accessToken,
      socket: createSocket(accessToken),
      subscribers: new Set(),
      disposeTimer: null,
    };
  } else if (activeState.disposeTimer !== null) {
    clearTimeout(activeState.disposeTimer);
    activeState.disposeTimer = null;
  }

  const state = activeState;
  state.subscribers.add(handlers);

  let unsubscribed = false;
  return {
    disconnect() {
      if (unsubscribed) return;
      unsubscribed = true;
      state.subscribers.delete(handlers);
      if (state.subscribers.size === 0 && state.disposeTimer === null) {
        state.disposeTimer = setTimeout(() => {
          if (state.subscribers.size === 0 && activeState === state) {
            state.socket.disconnect();
            activeState = null;
          }
        }, 150);
      }
    },
  };
}

/** Cierra la conexión compartida al instante (p. ej. al cerrar sesión). */
export function disconnectOrderEvents(): void {
  if (!activeState) return;
  if (activeState.disposeTimer !== null) {
    clearTimeout(activeState.disposeTimer);
  }
  activeState.socket.disconnect();
  activeState = null;
}
