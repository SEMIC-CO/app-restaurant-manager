import { useEffect } from 'react';
import { useAuthStore } from '@/store/auth-store';
import { useRestaurantStore } from '@/store/restaurant-store';

/**
 * Carga el restaurante de la sede (logo, estado) cuando hay sesión y lo vacía
 * al cerrarla. Cubre el login, el refresh de arranque (recarga de la pestaña)
 * y el logout, igual que `useNavigationBootstrap`.
 */
export function useRestaurantBootstrap() {
  const status = useAuthStore((state) => state.status);
  const headquarterId = useAuthStore(
    (state) => state.user?.headquarterId ?? null,
  );

  useEffect(() => {
    if (status !== 'authenticated' || headquarterId === null) {
      useRestaurantStore.getState().reset();
      return;
    }

    void useRestaurantStore.getState().load();
  }, [status, headquarterId]);
}
