import { apiFetch } from './useFetch';
import type {
    ApiResponse,
    CreateRestaurantPayload,
    MyRestaurantView,
    RestaurantStatus,
    UpdateMyRestaurantPayload,
} from '@/types';

/**
 * Servicio de "Mi restaurante" — espejo de RestaurantsController
 * (`/restaurants/mine`). Alcance **sede** del JWT: siempre habla del
 * restaurante 1:1 de la sede del usuario autenticado.
 */
class RestaurantService {

    /** Sede del JWT con su restaurante (`restaurant: null` si aún no existe). */
    async getMine(): Promise<ApiResponse<MyRestaurantView>> {
        return apiFetch<ApiResponse<MyRestaurantView>>('restaurants/mine', {
            method: 'GET',
        });
    }

    /**
     * Crea el restaurante de la sede (1:1). El backend responde `409` si ya
     * existe; el `slug` se genera solo a partir del nombre de la sede.
     */
    async createMine(
        payload: CreateRestaurantPayload,
    ): Promise<ApiResponse<MyRestaurantView>> {
        return apiFetch<ApiResponse<MyRestaurantView>>('restaurants/mine', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
    }

    /**
     * Guardado conjunto: datos editables de la sede (nombre, dirección,
     * ubicación) y del restaurante (logo, descripción, teléfonos, aviso de
     * propina) en una sola llamada.
     */
    async updateMine(
        payload: UpdateMyRestaurantPayload,
    ): Promise<ApiResponse<MyRestaurantView>> {
        return apiFetch<ApiResponse<MyRestaurantView>>('restaurants/mine', {
            method: 'PUT',
            body: JSON.stringify(payload),
        });
    }

    /**
     * Cambia el estado de la carta digital (`draft` ↔ `active`, también
     * `suspended`). Solo `active` publica en `/public/menu/:slug`.
     * Responde `404` si la sede aún no tiene restaurante.
     */
    async updateStatus(
        status: RestaurantStatus,
    ): Promise<ApiResponse<MyRestaurantView>> {
        return apiFetch<ApiResponse<MyRestaurantView>>(
            'restaurants/mine/status',
            {
                method: 'PUT',
                body: JSON.stringify({ status }),
            },
        );
    }

    /**
     * Sube (o reemplaza) el logo del restaurante en el campo `file` (FormData).
     *
     * El archivo debe venir pre-comprimido (ver `compressImage`): el backend lo
     * recibe en memoria, lo reduce con `sharp` y lo guarda en la carpeta
     * `restaurant/` del almacén (`restaurant/logo-<uuid>.webp`). Responde la
     * vista de "Mi restaurante" con `logoUrl` = ruta relativa.
     */
    async uploadLogo(file: File): Promise<ApiResponse<MyRestaurantView>> {
        const formData = new FormData();
        formData.append('file', file);

        return apiFetch<ApiResponse<MyRestaurantView>>('restaurants/mine/image', {
            method: 'POST',
            body: formData,
        });
    }

}

export const restaurantService = new RestaurantService();
