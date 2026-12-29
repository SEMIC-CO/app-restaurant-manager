import { apiFetch } from './useFetch';
import { buildQuery } from './query-utils';
import { useAuthStore } from '@/store/auth-store';
import type {
  ApiProduct,
  ApiResponse,
  CreateProductPayload,
  ListProductsParams,
  Paginated,
  UpdateProductPayload,
} from '@/types';

const PRODUCT_LIST_TTL_MS = 20_000;

interface CachedProductList {
  items: ApiProduct[];
  expiresAt: number;
}

const listAllCache = new Map<string, CachedProductList>();
const listAllInFlight = new Map<string, Promise<ApiProduct[]>>();

function buildListAllKey(params: ListProductsParams): string {
  const headquarterId = useAuthStore.getState().user?.headquarterId ?? 'anon';
  return JSON.stringify({
    headquarterId,
    search: params.search ?? null,
    categoryId: params.categoryId ?? null,
    available: params.available ?? null,
  });
}

/** Limpia la caché en memoria de `productService.listAll` (tras mutaciones o logout). */
export function invalidateProductListCache(): void {
  listAllCache.clear();
  listAllInFlight.clear();
}

export const productService = {
  // === API real (backend NestJS /products) ===

  /** Lista los productos de la sede (paginado, con búsqueda). */
  async list(params: ListProductsParams = {}): Promise<ApiResponse<Paginated<ApiProduct>>> {
    return apiFetch<ApiResponse<Paginated<ApiProduct>>>(
      `products${buildQuery({
        page: params.page ?? 1,
        limit: params.limit ?? 10,
        search: params.search,
        categoryId: params.categoryId,
        available:
          params.available === undefined ? undefined : String(params.available),
      })}`,
      { method: 'GET' },
    );
  },

  /**
   * Todos los productos de la sede (recorre páginas; el backend limita a 100).
   * Usa caché corta en memoria (20 s) y deduplicación en vuelo por sede/filtros
   * para evitar recargar todo el catálogo en cada cambio de pantalla o evento
   * de socket. Se invalida automáticamente al crear/editar/eliminar productos.
   */
  async listAll(params: ListProductsParams = {}): Promise<ApiProduct[]> {
    const key = buildListAllKey(params);
    const cached = listAllCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.items;
    }

    const pending = listAllInFlight.get(key);
    if (pending) {
      return pending;
    }

    const request = (async () => {
      const items: ApiProduct[] = [];
      let page = 1;
      let totalPages = 1;

      do {
        const resp = await productService.list({
          ...params,
          page,
          limit: 100,
        });
        if (resp.code !== 200) {
          throw new Error(resp.msg || 'No se pudieron cargar los productos');
        }
        items.push(...resp.data.items);
        totalPages = resp.data.totalPages;
        page += 1;
      } while (page <= totalPages);

      listAllCache.set(key, {
        items,
        expiresAt: Date.now() + PRODUCT_LIST_TTL_MS,
      });

      return items;
    })().finally(() => {
      listAllInFlight.delete(key);
    });

    listAllInFlight.set(key, request);
    return request;
  },

  async listAllAvailable(categoryId?: number): Promise<ApiProduct[]> {
    return productService.listAll({ categoryId, available: true });
  },

  /** Detalle de un producto (`GET /products/:id`) — precarga del formulario. */
  async getById(id: number): Promise<ApiResponse<ApiProduct>> {
    return apiFetch<ApiResponse<ApiProduct>>(`products/${id}`, {
      method: 'GET',
    });
  },

  /**
   * Crea el producto en el backend (JSON puro).
   * La imagen se sube aparte con `uploadImage()` (multipart).
   */
  async create(payload: CreateProductPayload): Promise<ApiResponse<ApiProduct>> {
    const resp = await apiFetch<ApiResponse<ApiProduct>>('products', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (resp.code === 200 || resp.code === 201) {
      invalidateProductListCache();
    }
    return resp;
  },

  /** Actualiza los datos del producto (`PUT /products/:id`). */
  async update(
    id: number,
    payload: UpdateProductPayload,
  ): Promise<ApiResponse<ApiProduct>> {
    const resp = await apiFetch<ApiResponse<ApiProduct>>(`products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (resp.code === 200) {
      invalidateProductListCache();
    }
    return resp;
  },

  /** Elimina el producto (el backend borra también su imagen del disco). */
  async remove(id: number): Promise<ApiResponse<null>> {
    const resp = await apiFetch<ApiResponse<null>>(`products/${id}`, {
      method: 'DELETE',
    });
    if (resp.code === 200) {
      invalidateProductListCache();
    }
    return resp;
  },

  /**
   * Sube (o reemplaza) la imagen del producto en el campo `file` (FormData).
   *
   * El archivo debe venir pre-comprimido (ver `useImageUpload`): el backend lo
   * recibe en memoria, lo reduce con `sharp` a 1200px/WebP y devuelve el
   * producto con `imageUrl` = ruta relativa (`productos/prod-<uuid>.webp`).
   */
  async uploadImage(productId: number, file: File): Promise<ApiResponse<ApiProduct>> {
    const formData = new FormData();
    formData.append('file', file);

    const resp = await apiFetch<ApiResponse<ApiProduct>>(`products/${productId}/image`, {
      method: 'POST',
      body: formData,
    });
    if (resp.code === 200 || resp.code === 201) {
      invalidateProductListCache();
    }
    return resp;
  },
};
