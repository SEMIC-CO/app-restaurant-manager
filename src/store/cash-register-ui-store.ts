import { create } from 'zustand';

interface CashRegisterUiState {
  /**
   * Caja seleccionada para ver/operar entre vistas de caja
   * (`/caja` → `/caja/cuadre`): `null` = caja por defecto de la sede.
   * Vive en memoria (se pierde al recargar), como los demás stores de UI.
   */
  selectedRegisterId: number | null;
  setSelectedRegisterId: (id: number | null) => void;
}

/**
 * Selección de caja compartida entre la vista de Caja (selector del
 * header) y el Cuadre de caja: lo que el administrador elige en una
 * vista se refleja en la otra (p. ej. "Abrir caja" entra al formulario
 * de ESA caja).
 */
export const useCashRegisterUiStore = create<CashRegisterUiState>((set) => ({
  selectedRegisterId: null,
  setSelectedRegisterId: (selectedRegisterId) => set({ selectedRegisterId }),
}));
