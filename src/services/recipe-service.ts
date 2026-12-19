import { apiFetch } from './useFetch';
import type { ApiResponse, ApiRecipe, UpsertRecipePayload } from '@/types';

/**
 * Recetas por plato — espejo de `GET/PUT /products/:id/recipe`.
 * Al pagar una orden el backend descuenta los ingredientes en unidad base
 * con movimientos `CONSUMPTION`.
 */
class RecipeService {
  /** Receta del producto; `data` es `null` si aún no tiene. */
  async getByProduct(productId: number): Promise<ApiResponse<ApiRecipe | null>> {
    return apiFetch<ApiResponse<ApiRecipe | null>>(
      `products/${productId}/recipe`,
      { method: 'GET' },
    );
  }

  /** Crea o reemplaza la receta y todos sus ingredientes. */
  async upsert(
    productId: number,
    payload: UpsertRecipePayload,
  ): Promise<ApiResponse<ApiRecipe>> {
    return apiFetch<ApiResponse<ApiRecipe>>(
      `products/${productId}/recipe`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
  }
}

export const recipeService = new RecipeService();
