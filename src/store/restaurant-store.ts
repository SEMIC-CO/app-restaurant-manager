import { create } from 'zustand';
import { restaurantService } from '@/services';
import type { Restaurant } from '@/types';

export type RestaurantStatus = 'idle' | 'loading' | 'ready';

export interface RestaurantState {
  status: RestaurantStatus;
  /** Restaurante de la sede del JWT; `null` si aún no se creó o no cargó. */
  restaurant: Restaurant | null;
  /** Pide el restaurante de la sede (`GET /restaurants/mine`). */
  load: () => Promise<void>;
  /** Actualiza el restaurante en memoria (p. ej. tras subir logo o guardar). */
  setRestaurant: (restaurant: Restaurant | null) => void;
  /** Vacía el restaurante (logout o cambio de sesión). */
  reset: () => void;
}

/**
 * Petición en curso: la piden el bootstrap de sesión y el header a la vez, así
 * que se comparte la misma llamada.
 */
let inFlight: Promise<void> | null = null;

/**
 * Identidad pública del restaurante de la sede (logo, estado). El header usa
 * el `logoUrl` para mostrar el logo cargado en "Mi restaurante"; sin logo se
 * queda el `/favicon.svg`.
 */
export const useRestaurantStore = create<RestaurantState>((set) => ({
  status: 'idle',
  restaurant: null,

  load: () => {
    if (inFlight) return inFlight;

    set({ status: 'loading' });

    inFlight = (async () => {
      try {
        const resp = await restaurantService.getMine();
        if (resp.code === 200 && resp.data) {
          set({ status: 'ready', restaurant: resp.data.restaurant });
        } else {
          set({ status: 'ready', restaurant: null });
        }
      } catch {
        set({ status: 'ready', restaurant: null });
      } finally {
        inFlight = null;
      }
    })();

    return inFlight;
  },

  setRestaurant: (restaurant) => set({ status: 'ready', restaurant }),

  reset: () => set({ status: 'idle', restaurant: null }),
}));
