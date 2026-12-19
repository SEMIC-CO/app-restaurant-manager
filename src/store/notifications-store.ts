import { create } from 'zustand';
import type { AppNotification } from '@/types';

/** Avisos que se guardan en memoria: lo más reciente manda. */
const MAX_NOTIFICATIONS = 50;
/** Preferencia de silencio: sobrevive a recargas (no es dato de sesión). */
const MUTED_STORAGE_KEY = 'notifications-muted';

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

interface NotificationsState {
  /** Solo lo pendiente: leer un aviso lo saca de la lista. */
  items: AppNotification[];
  /**
   * `true` = no suena el aviso (el toast y la campana siguen igual). Se
   * persiste para que el silencio siga tras recargar.
   */
  muted: boolean;
  /** Añade el aviso por delante y recorta la cola. */
  push: (item: AppNotification) => void;
  /** Marca como leído → se borra de la lista. */
  remove: (id: string) => void;
  /** Marca todas como leídas → vacía la lista. */
  clear: () => void;
  toggleMute: () => void;
}

/** Campana del header: avisos pendientes, su contador y el silencio. */
export const useNotificationsStore = create<NotificationsState>((set) => ({
  items: [],
  muted: readMuted(),

  push: (item) =>
    set((state) => ({
      items: [item, ...state.items].slice(0, MAX_NOTIFICATIONS),
    })),

  remove: (id) =>
    set((state) => ({
      items: state.items.filter((notification) => notification.id !== id),
    })),

  clear: () => set({ items: [] }),

  toggleMute: () =>
    set((state) => {
      const muted = !state.muted;
      try {
        localStorage.setItem(MUTED_STORAGE_KEY, muted ? '1' : '0');
      } catch {
        /* sin almacenamiento: el silencio dura solo esta pestaña */
      }
      return { muted };
    }),
}));
