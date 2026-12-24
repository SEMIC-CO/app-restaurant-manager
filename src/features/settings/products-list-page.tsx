import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { ConfigLayout } from '@/app/layout';
import {
  ConfigSidebar,
  RecipeFormDialog,
  type RecipeFormSubmit,
} from '@/components/common';
import {
  Card,
  CardContent,
  Button,
  Input,
  Badge,
  Switch,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui';
import { toast } from '@/hooks';
import { cn } from '@/lib/utils';
import {
  categoryService,
  inventoryItemService,
  inventoryMeasurementUnitService,
  productService,
  recipeService,
} from '@/services';
import { formatCurrency, resolveStorageUrl } from '@/utils';
import type {
  ApiCategory,
  ApiInventoryItem,
  ApiInventoryItemUnit,
  ApiMeasurementUnit,
  ApiProduct,
  ApiRecipe,
  ApiResponse,
} from '@/types';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChefHat,
} from 'lucide-react';

const PRODUCTS_PAGE_SIZE = 10;
const ALL_CATEGORIES = 'todas';

type RecipeSummary = {
  status: 'none' | 'active' | 'inactive';
  ingredientsCount: number;
};

function summarizeRecipe(recipe: ApiRecipe | null): RecipeSummary {
  if (!recipe || recipe.ingredients.length === 0) {
    return { status: 'none', ingredientsCount: 0 };
  }
  return {
    status: recipe.isActive ? 'active' : 'inactive',
    ingredientsCount: recipe.ingredients.length,
  };
}

function apiErrorMessage(resp: ApiResponse<unknown>, fallback: string) {
  const data: unknown = resp.data;
  if (Array.isArray(data)) return data.join(', ');
  return resp.msg || fallback;
}

export function ProductsListPage() {
  const navigate = useNavigate();
  const [products, setProducts] = React.useState<ApiProduct[]>([]);
  const [total, setTotal] = React.useState(0);
  const [totalPages, setTotalPages] = React.useState(1);
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [categories, setCategories] = React.useState<ApiCategory[]>([]);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState(ALL_CATEGORIES);
  const isFirstSearchRender = React.useRef(true);

  // ── Receta por plato ──────────────────────────────────────────────────────
  const [recipeOpen, setRecipeOpen] = React.useState(false);
  const [recipeProduct, setRecipeProduct] = React.useState<ApiProduct | null>(
    null,
  );
  const [recipe, setRecipe] = React.useState<ApiRecipe | null>(null);
  const [recipeLoading, setRecipeLoading] = React.useState(false);
  const [inventoryItems, setInventoryItems] = React.useState<ApiInventoryItem[]>(
    [],
  );
  const [unitsByItem, setUnitsByItem] = React.useState<
    Record<number, ApiInventoryItemUnit[]>
  >({});
  const [measurementUnits, setMeasurementUnits] = React.useState<
    ApiMeasurementUnit[]
  >([]);
  /** Estado de receta por producto visible (para colorear el botón ChefHat). */
  const [recipeStatusByProduct, setRecipeStatusByProduct] = React.useState<
    Record<number, RecipeSummary>
  >({});
  const recipeStatusRef = React.useRef<Record<number, RecipeSummary>>({});
  recipeStatusRef.current = recipeStatusByProduct;

  const categoryName = (categoryId: number) =>
    categories.find((category) => category.id === categoryId)?.name ?? '—';

  const load = React.useCallback(
    async (targetPage: number, term: string, selectedCategory: string) => {
      setLoading(true);
      try {
        const resp = await productService.list({
          page: targetPage,
          limit: PRODUCTS_PAGE_SIZE,
          search: term.trim() || undefined,
          categoryId:
            selectedCategory === ALL_CATEGORIES
              ? undefined
              : Number(selectedCategory),
        });
        if (resp.code !== 200) {
          toast({
            variant: 'warning',
            title: '❌ Error al cargar productos',
            description: apiErrorMessage(
              resp,
              'No se pudieron cargar los productos.',
            ),
          });
          return;
        }
        setProducts(resp.data.items);
        setTotal(resp.data.total);
        setTotalPages(resp.data.totalPages);
      } catch {
        toast({
          variant: 'warning',
          title: '❌ Error al cargar productos',
          description: 'No se pudo conectar con el servidor.',
        });
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // Categorías (para el nombre de la columna y para el diálogo de edición)
  React.useEffect(() => {
    void (async () => {
      try {
        const resp = await categoryService.list({ limit: 100 });
        if (resp.code === 200) {
          setCategories(resp.data.items.filter((category) => category.active));
        }
      } catch {
        /* sin categorías el nombre queda como "—" */
      }
    })();
  }, []);

  React.useEffect(() => {
    void load(1, '', ALL_CATEGORIES);
  }, [load]);

  // Consulta en paralelo qué productos de la página actual ya tienen receta
  // (máx. 10 por página; solo se marcan como consultados al recibir respuesta
  // para ser seguro bajo React StrictMode y tras recargar la página).
  React.useEffect(() => {
    const pendingIds = products
      .map((product) => product.id)
      .filter((id) => !(id in recipeStatusRef.current));
    if (pendingIds.length === 0) return;

    let active = true;
    void Promise.all(
      pendingIds.map(async (id) => {
        try {
          const resp = await recipeService.getByProduct(id);
          return [
            id,
            resp.code === 200 ? summarizeRecipe(resp.data) : null,
          ] as const;
        } catch {
          return [id, null] as const;
        }
      }),
    ).then((entries) => {
      if (!active) return;
      setRecipeStatusByProduct((prev) => {
        const next = { ...prev };
        for (const [id, summary] of entries) {
          if (summary) next[id] = summary;
        }
        return next;
      });
    });

    return () => {
      active = false;
    };
  }, [products]);

  // Catálogo de inventario para el selector de ingredientes (una vez)
  React.useEffect(() => {
    void (async () => {
      try {
        const [itemsResp, units] = await Promise.all([
          inventoryItemService.list({ isActive: true, limit: 100 }),
          inventoryMeasurementUnitService.getAll({ isActive: true }),
        ]);
        if (itemsResp.code === 200) {
          setInventoryItems(
            itemsResp.data.items.filter((item) => item.trackInventory),
          );
        }
        setMeasurementUnits(units);
      } catch {
        /* sin catálogo el diálogo mostrará selects vacíos */
      }
    })();
  }, []);

  // Búsqueda y filtro por categoría con debounce — siempre desde la página 1
  React.useEffect(() => {
    if (isFirstSearchRender.current) {
      isFirstSearchRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      setPage(1);
      void load(1, searchQuery, categoryFilter);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchQuery, categoryFilter, load]);

  const goToPage = (targetPage: number) => {
    setPage(targetPage);
    void load(targetPage, searchQuery, categoryFilter);
  };

  const refreshCurrentPage = () => load(page, searchQuery, categoryFilter);

  // Editar: abre el MISMO formulario de creación en modo edición
  const handleEditProduct = (product: ApiProduct) => {
    navigate(`/productos/${product.id}/editar`);
  };

  /** Abre el editor de receta y precarga la existente (si la hay). */
  const handleOpenRecipe = async (product: ApiProduct) => {
    setRecipeProduct(product);
    setRecipe(null);
    setRecipeLoading(true);
    setRecipeOpen(true);
    try {
      const resp = await recipeService.getByProduct(product.id);
      if (resp.code === 200) {
        setRecipeStatusByProduct((prev) => ({
          ...prev,
          [product.id]: summarizeRecipe(resp.data),
        }));
      }
      if (resp.code === 200 && resp.data) {
        // Unidades ANTES de la receta: el form necesita el catálogo para
        // convertir la cantidad a gramos/mililitros al precargar.
        await ensureUnitsForRecipe(resp.data);
        setRecipe(resp.data);
      }
    } catch {
      toast({
        variant: 'warning',
        title: '⚠️ No se pudo cargar la receta',
        description: 'Puedes crear una nueva de todos modos.',
      });
    } finally {
      setRecipeLoading(false);
    }
  };

  /** Guarda la receta y precarga las unidades de cada ingrediente. */
  const handleSaveRecipe = async (data: RecipeFormSubmit) => {
    if (!recipeProduct) return;
    const resp = await recipeService.upsert(recipeProduct.id, data);
    if (resp.code !== 200 && resp.code !== 201) {
      throw new Error(apiErrorMessage(resp, 'No se pudo guardar la receta.'));
    }
    setRecipe(resp.data);
    setRecipeStatusByProduct((prev) => ({
      ...prev,
      [recipeProduct.id]: summarizeRecipe(resp.data),
    }));
    toast({
      variant: 'success',
      title: '✅ Receta guardada',
      description: `«${recipeProduct.name}» descontará inventario al cobrar la orden.`,
    });
    await ensureUnitsForRecipe(resp.data);
  };

  /** Carga las unidades de los artículos que aún no están en caché. */
  const ensureUnitsForRecipe = async (saved: ApiRecipe | null) => {
    if (!saved) return;
    const missing = [
      ...new Set(
        saved.ingredients
          .map((row) => row.inventoryItemId)
          .filter((id) => !(id in unitsByItem)),
      ),
    ];
    if (missing.length === 0) return;
    try {
      const entries = await Promise.all(
        missing.map(async (itemId) => {
          const resp = await inventoryItemService.listUnits(itemId);
          return [itemId, resp.code === 200 ? resp.data : []] as const;
        }),
      );
      setUnitsByItem((prev) => {
        const next = { ...prev };
        for (const [id, rows] of entries) next[id] = rows;
        return next;
      });
    } catch {
      /* las unidades se cargan bajo demanda al elegir artículo */
    }
  };

  /** Carga las unidades de un artículo al elegirlo en el diálogo. */
  const ensureUnitsForItem = async (itemId: number) => {
    if (itemId in unitsByItem) return;
    try {
      const resp = await inventoryItemService.listUnits(itemId);
      setUnitsByItem((prev) => ({
        ...prev,
        [itemId]: resp.code === 200 ? resp.data : [],
      }));
    } catch {
      /* sin unidades el select queda vacío */
    }
  };

  // Disponibilidad: actualización optimista con reversión si falla
  const handleToggleAvailability = async (
    product: ApiProduct,
    isAvailable: boolean,
  ) => {
    setProducts((previous) =>
      previous.map((item) =>
        item.id === product.id ? { ...item, available: isAvailable } : item,
      ),
    );

    const resp = await productService.update(product.id, {
      available: isAvailable,
    });
    if (resp.code !== 200) {
      toast({
        variant: 'warning',
        title: '❌ Error al cambiar disponibilidad',
        description: apiErrorMessage(
          resp,
          'No se pudo actualizar el producto.',
        ),
      });
      void refreshCurrentPage();
    }
  };

  const handleDelete = async (product: ApiProduct) => {
    if (!window.confirm(`¿Seguro que quieres eliminar el producto "${product.name}"?`))
      return;

    const resp = await productService.remove(product.id);
    if (resp.code === 200) {
      toast({
        variant: 'success',
        title: '✅ Producto eliminado',
        description: 'El producto y su imagen se han eliminado correctamente.',
      });
      // Si era el último de la página, vuelve una atrás
      if (products.length === 1 && page > 1) {
        goToPage(page - 1);
      } else {
        await refreshCurrentPage();
      }
    } else {
      toast({
        variant: 'warning',
        title: '❌ Error al eliminar producto',
        description: apiErrorMessage(resp, 'No se pudo eliminar el producto.'),
      });
    }
  };

  const recipeProductInfo = React.useMemo(
    () =>
      recipeProduct
        ? { id: recipeProduct.id, name: recipeProduct.name }
        : null,
    [recipeProduct],
  );

  return (
    <ConfigLayout
      sidebar={<ConfigSidebar />}
      main={
        <div className="space-y-6">
          {/* Header */}
          <div className="border-b bg-background px-6 py-4 rounded-lg">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <h1 className="text-2xl font-semibold tracking-tight">
                  Productos del Menú Registrados
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Administre los productos del menú
                </p>
              </div>
              <Button
                className="shrink-0 gap-2"
                onClick={() => navigate('/productos/nuevo')}
              >
                <Plus className="h-4 w-4" />
                Nuevo Producto
              </Button>
            </div>

            {/* Search & Category Filter */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Buscar por nombre..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10"
                />
              </div>

              <div className="flex items-center gap-2">
                <Label
                  htmlFor="product-category-filter"
                  className="text-sm text-muted-foreground"
                >
                  Categoría
                </Label>
                <Select
                  value={categoryFilter}
                  onValueChange={setCategoryFilter}
                >
                  <SelectTrigger
                    id="product-category-filter"
                    className="w-full sm:w-[220px]"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_CATEGORIES}>Todas</SelectItem>
                    {categories.map((category) => (
                      <SelectItem key={category.id} value={String(category.id)}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Products Table */}
          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="border-b bg-muted/50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Producto
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Categoría
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Precio
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Costo
                      </th>
                      <th className="px-6 py-3 text-center text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Disponible
                      </th>
                      <th className="px-6 py-3 text-center text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {loading && products.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-6 py-10 text-center text-sm text-muted-foreground"
                        >
                          Cargando productos…
                        </td>
                      </tr>
                    )}
                    {!loading && products.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-6 py-10 text-center text-sm text-muted-foreground"
                        >
                          No se encontraron productos.
                        </td>
                      </tr>
                    )}
                    {products.map((product) => {
                      const imageUrl = resolveStorageUrl(product.imageUrl);
                      return (
                        <tr key={product.id} className="hover:bg-muted/50">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              {imageUrl ? (
                                <img
                                  src={imageUrl}
                                  alt={product.name}
                                  loading="lazy"
                                  className="h-10 w-10 rounded object-cover"
                                />
                              ) : (
                                <div className="flex h-10 w-10 items-center justify-center rounded bg-muted text-lg">
                                  🍲
                                </div>
                              )}
                              <span className="font-medium">{product.name}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <Badge variant="secondary">
                              {categoryName(product.categoryId)}
                            </Badge>
                          </td>
                          <td className="px-6 py-4">
                            <span className="font-medium">
                              {formatCurrency(Number(product.price))}
                            </span>
                          </td>
                          <td className="px-6 py-4">
                            <span className="font-medium">
                              {formatCurrency(Number(product.cost))}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-center">
                            <Switch
                              checked={product.available ?? true}
                              onCheckedChange={(checked: boolean) =>
                                void handleToggleAvailability(product, checked)
                              }
                            />
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex items-center justify-center gap-2">
                              {(() => {
                                const summary = recipeStatusByProduct[product.id];
                                const status = summary?.status ?? 'none';
                                const count = summary?.ingredientsCount ?? 0;
                                const countLabel = `${count} ${
                                  count === 1 ? 'ingrediente' : 'ingredientes'
                                }`;
                                const title =
                                  status === 'active'
                                    ? `Receta configurada (${countLabel}) · clic para editar`
                                    : status === 'inactive'
                                      ? `Receta inactiva (${countLabel}) · clic para editar`
                                      : 'Sin receta configurada · clic para configurar';
                                return (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title={title}
                                    aria-label={title}
                                    onClick={() => void handleOpenRecipe(product)}
                                    className={cn(
                                      'relative h-8 w-8',
                                      status === 'active' &&
                                        'bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/25 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300',
                                      status === 'inactive' &&
                                        'bg-amber-500/15 text-amber-600 hover:bg-amber-500/25 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-300',
                                      status === 'none' &&
                                        'text-muted-foreground hover:text-foreground',
                                    )}
                                  >
                                    <ChefHat className="h-4 w-4" />
                                    {status !== 'none' && (
                                      <span
                                        className={cn(
                                          'absolute right-1 top-1 h-2 w-2 rounded-full ring-2 ring-background',
                                          status === 'active'
                                            ? 'bg-emerald-500'
                                            : 'bg-amber-500',
                                        )}
                                      />
                                    )}
                                  </Button>
                                );
                              })()}
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleEditProduct(product)}
                                className="h-8 w-8"
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => void handleDelete(product)}
                                className="h-8 w-8 hover:text-destructive"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-between border-t px-6 py-4">
                <p className="text-sm text-muted-foreground">
                  Mostrando {products.length} de {total} productos
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => goToPage(page - 1)}
                    disabled={page <= 1 || totalPages === 0}
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </Button>
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                    (pageNumber) => (
                      <Button
                        key={pageNumber}
                        variant={pageNumber === page ? 'default' : 'ghost'}
                        size="icon"
                        onClick={() => goToPage(pageNumber)}
                        className="h-8 w-8"
                      >
                        {pageNumber}
                      </Button>
                    ),
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => goToPage(page + 1)}
                    disabled={page >= totalPages || totalPages === 0}
                  >
                    <ChevronRight className="h-5 w-5" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <RecipeFormDialog
            open={recipeOpen}
            onOpenChange={setRecipeOpen}
            product={recipeProductInfo}
            recipe={recipe}
            inventoryItems={inventoryItems}
            unitsByItem={unitsByItem}
            measurementUnits={measurementUnits}
            loading={recipeLoading}
            onItemSelect={(itemId) => void ensureUnitsForItem(itemId)}
            onSubmit={handleSaveRecipe}
          />
        </div>
      }
    />
  );
}
