import { apiFetch } from './useFetch';
import { buildQuery } from './query-utils';
import type {
  ApiCashMovement,
  ApiCashRegister,
  ApiCashSession,
  ApiResponse,
  CashRegisterCurrentState,
  CloseCashSessionPayload,
  CreateCashMovementPayload,
  CreateCashRegisterPayload,
  ListCashRegistersParams,
  OpenCashSessionPayload,
  Paginated,
  UpdateCashRegisterPayload,
} from '@/types';

/**
 * Servicio de cajas y cuadre — espejo de CashRegistersController
 * (`/cash-registers`, alcance sede vía JWT, módulo `/caja`) y de
 * CashRegistersConfigController (CRUD de Configuración → Cajas, alcance
 * empresa, módulo `/configuracion/cajas`).
 *
 * `getCurrent` además crea perezosamente la caja por defecto de la sede
 * si faltara (sedes anteriores a la funcionalidad).
 */
class CashRegisterService {
  /**
   * Estado para la vista de cuadre: caja + sesión abierta + resumen.
   * `registerId` opcional: caja CONCRETA de la sede (selector del cuadre);
   * sin él, la caja por defecto.
   */
  async getCurrent(
    registerId?: number,
  ): Promise<ApiResponse<CashRegisterCurrentState>> {
    return apiFetch<ApiResponse<CashRegisterCurrentState>>(
      `cash-registers/current${buildQuery({ registerId })}`,
      { method: 'GET' },
    );
  }

  /** Cajas de la sede del JWT (selector del cuadre). */
  async listMine(): Promise<ApiResponse<ApiCashRegister[]>> {
    return apiFetch<ApiResponse<ApiCashRegister[]>>('cash-registers/mine', {
      method: 'GET',
    });
  }

  /** Cajas de las sedes de la empresa (Configuración). */
  async list(
    params: ListCashRegistersParams = {},
  ): Promise<ApiResponse<Paginated<ApiCashRegister>>> {
    return apiFetch<ApiResponse<Paginated<ApiCashRegister>>>(
      `cash-registers${buildQuery({
        page: params.page ?? 1,
        limit: params.limit ?? 10,
        headquarterId: params.headquarterId,
        search: params.search,
      })}`,
      { method: 'GET' },
    );
  }

  /** Crea una caja en una sede de la empresa. */
  async create(
    payload: CreateCashRegisterPayload,
  ): Promise<ApiResponse<ApiCashRegister>> {
    return apiFetch<ApiResponse<ApiCashRegister>>('cash-registers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  /** Edita caja: datos, usuario asignado y/o `isActive`. */
  async update(
    id: number,
    payload: UpdateCashRegisterPayload,
  ): Promise<ApiResponse<ApiCashRegister>> {
    return apiFetch<ApiResponse<ApiCashRegister>>(`cash-registers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  /** Abrir caja (monto inicial + notas). 409 si ya hay una abierta. */
  async openSession(
    registerId: number,
    payload: OpenCashSessionPayload,
  ): Promise<ApiResponse<ApiCashSession>> {
    return apiFetch<ApiResponse<ApiCashSession>>(
      `cash-registers/${registerId}/sessions`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
  }

  /** Cerrar caja (cuadres): la API calcula esperado y diferencia. */
  async closeSession(
    registerId: number,
    sessionId: number,
    payload: CloseCashSessionPayload,
  ): Promise<ApiResponse<ApiCashSession>> {
    return apiFetch<ApiResponse<ApiCashSession>>(
      `cash-registers/${registerId}/sessions/${sessionId}/close`,
      { method: 'PUT', body: JSON.stringify(payload) },
    );
  }

  /** Historial de sesiones de la caja (aperturas/cierres). */
  async listSessions(
    registerId: number,
    params: { page?: number; limit?: number } = {},
  ): Promise<ApiResponse<Paginated<ApiCashSession>>> {
    return apiFetch<ApiResponse<Paginated<ApiCashSession>>>(
      `cash-registers/${registerId}/sessions${buildQuery({
        page: params.page ?? 1,
        limit: params.limit ?? 20,
      })}`,
      { method: 'GET' },
    );
  }

  /** Movimientos de una sesión (ventas, ingresos, gastos, retiros…). */
  async listMovements(
    registerId: number,
    sessionId: number,
    params: { page?: number; limit?: number } = {},
  ): Promise<ApiResponse<Paginated<ApiCashMovement>>> {
    return apiFetch<ApiResponse<Paginated<ApiCashMovement>>>(
      `cash-registers/${registerId}/sessions/${sessionId}/movements${buildQuery({
        page: params.page ?? 1,
        limit: params.limit ?? 100,
      })}`,
      { method: 'GET' },
    );
  }

  /** Movimiento manual en la sesión abierta (nunca `SALE`). */
  async createMovement(
    registerId: number,
    sessionId: number,
    payload: CreateCashMovementPayload,
  ): Promise<ApiResponse<ApiCashMovement>> {
    return apiFetch<ApiResponse<ApiCashMovement>>(
      `cash-registers/${registerId}/sessions/${sessionId}/movements`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
  }
}

export const cashRegisterService = new CashRegisterService();
