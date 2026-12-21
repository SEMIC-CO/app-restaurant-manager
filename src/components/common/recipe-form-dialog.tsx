import * as React from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
  Input,
  Label,
  Textarea,
  Switch,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui';
import { Plus, Trash2 } from 'lucide-react';
import type {
  ApiInventoryItem,
  ApiInventoryItemUnit,
  ApiMeasurementUnit,
  ApiRecipe,
} from '@/types';

const ingredientSchema = z.object({
  inventoryItemId: z.string().min(1, 'Selecciona un artículo'),
  /** Se resuelve solo con la unidad base del artículo (sin selector). */
  inventoryItemUnitId: z.string().min(1, 'Selecciona un artículo con unidad base'),
  quantity: z
    .number('Ingresa la cantidad')
    .positive('La cantidad debe ser mayor a 0'),
  notes: z.string().trim().max(255, 'Máximo 255 caracteres'),
});

const recipeSchema = z.object({
  name: z.string().min(1, 'Ingresa el nombre de la receta').max(150),
  preparationTime: z
    .number()
    .min(0, 'No puede ser negativo')
    .nullable()
    .optional(),
  instructions: z.string().trim().max(5000),
  isActive: z.boolean(),
  ingredients: z
    .array(ingredientSchema)
    .min(1, 'Agrega al menos un ingrediente'),
});

export type RecipeFormData = z.infer<typeof recipeSchema>;

export type RecipeFormSubmit = {
  name: string;
  description: string | null;
  yieldQuantity: number;
  preparationTime: number | null;
  instructions: string | null;
  isActive: boolean;
  ingredients: Array<{
    inventoryItemId: number;
    inventoryItemUnitId: number;
    quantity: number;
    notes: string | null;
  }>;
};

interface RecipeFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Producto del menú al que pertenece la receta. */
  product: { id: number; name: string } | null;
  /** Receta existente (`null` = crear). */
  recipe?: ApiRecipe | null;
  /** Artículos de inventario activos con control de stock. */
  inventoryItems: ApiInventoryItem[];
  /** Unidades de cada artículo (`inventoryItem.id` → filas). */
  unitsByItem: Record<number, ApiInventoryItemUnit[]>;
  /** Catálogo de unidades de medida (resuelve la base del tipo). */
  measurementUnits: ApiMeasurementUnit[];
  loading?: boolean;
  /** Se dispara al elegir un artículo: el padre trae sus unidades. */
  onItemSelect?: (inventoryItemId: number) => void;
  onSubmit: (data: RecipeFormSubmit) => Promise<void>;
}

function emptyIngredient() {
  return { inventoryItemId: '', inventoryItemUnitId: '', quantity: 1, notes: '' };
}

/** Gramo → gramos, Mililitro → mililitros, Unidad → unidades. */
function pluralUnitName(name: string): string {
  if (name === 'Unidad') return 'Unidades';
  if (name.endsWith('o')) return `${name}s`;
  return name;
}

interface ResolvedIngredientUnit {
  /** Fila de `inventory_item_units` a guardar en la receta. */
  unit: ApiInventoryItemUnit | null;
  /** Label del campo cantidad (base del tipo: Gramos, Mililitros…). */
  label: string;
  /**
   * Cantidad mostrada → cantidad en la fila guardada.
   * Si el label es gramos pero la fila es kg, divide entre el factor del
   * artículo (1 kg = 1000 g → 500 g se guarda como 0.5).
   */
  toStorage: (displayQty: number) => number;
  /** Cantidad guardada → cantidad a mostrar en el form. */
  toDisplay: (storageQty: number) => number;
}

function identity(n: number): number {
  return n;
}

/**
 * Resuelve el ingrediente al elegir el artículo.
 *
 * - **Label**: siempre la unidad base del **tipo** en `measurement_units`
 *   (WEIGHT → Gramos), igual que en movimientos — no la base del artículo
 *   (p. ej. carne en kg muestra «Gramos»).
 * - **Fila**: la del tipo base si el artículo la tiene; si no, la base del
 *   artículo, y la cantidad se convierte al guardar/cargar.
 */
function resolveIngredientUnit(
  itemId: number,
  inventoryItems: ApiInventoryItem[],
  unitsByItem: Record<number, ApiInventoryItemUnit[]>,
  measurementUnits: ApiMeasurementUnit[],
): ResolvedIngredientUnit {
  const item = inventoryItems.find((row) => row.id === itemId);
  const units = unitsByItem[itemId] ?? [];

  const itemBaseUnit =
    item?.baseUnitId != null
      ? (measurementUnits.find((u) => u.id === item.baseUnitId) ?? null)
      : null;

  /** Base del tipo (WEIGHT → Gramo), como `labelBaseUnit` en movimientos. */
  const typeBaseUnit = itemBaseUnit
    ? (measurementUnits.find(
        (u) => u.type === itemBaseUnit.type && u.isBaseUnit,
      ) ?? itemBaseUnit)
    : null;

  /** Fila del tipo base si el artículo la tiene; si no, la base del artículo. */
  const typeBaseRow =
    typeBaseUnit &&
    units.find((u) => u.measurementUnitId === typeBaseUnit.id && u.isActive);
  const preferred =
    typeBaseRow ||
    units.find((u) => u.isBaseUnit && u.isActive) ||
    units.find((u) => u.isActive) ||
    null;

  const labelSource = typeBaseUnit ?? itemBaseUnit;
  const label = labelSource ? pluralUnitName(labelSource.name) : '';

  // La fila guardada es la del tipo base → la cantidad ya está en el label.
  if (typeBaseRow || !itemBaseUnit || !typeBaseUnit) {
    return { unit: preferred, label, toStorage: identity, toDisplay: identity };
  }

  // Fila = base del artículo (p. ej. kg) pero el label pide gramos:
  // convierte con `baseConversionFactor` (1 kg = 1000 g → factor 1000).
  const factor = itemBaseUnit.baseConversionFactor || 1;
  return {
    unit: preferred,
    label,
    toStorage: (displayQty) => displayQty / factor,
    toDisplay: (storageQty) => storageQty * factor,
  };
}

/**
 * Configuración de receta por plato. La cantidad se muestra en la unidad
 * base del tipo (gramos, mililitros, unidades…), igual que en movimientos.
 * Sin campo de rendimiento (fijo en 1) ni descripción (van las instrucciones).
 */
export function RecipeFormDialog({
  open,
  onOpenChange,
  product,
  recipe,
  inventoryItems,
  unitsByItem,
  measurementUnits,
  loading = false,
  onItemSelect,
  onSubmit,
}: RecipeFormDialogProps) {
  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RecipeFormData>({
    resolver: zodResolver(recipeSchema),
    defaultValues: {
      name: product?.name ?? '',
      preparationTime: null,
      instructions: '',
      isActive: true,
      ingredients: [emptyIngredient()],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'ingredients',
  });

  const watchedIngredients = useWatch({ control, name: 'ingredients' });
  const watchedName = useWatch({ control, name: 'name' });

  /**
   * Precarga al abrir. Depende de `recipe`/`product`/`open`; las unidades
   * solo se usan para convertir la cantidad al mostrar — si aún no llegaron,
   * se reprecarga cuando cambien (una sola vez por receta, sin pisar ediciones
   * del usuario si ya tocó el form).
   */
  const loadedKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!open) {
      loadedKeyRef.current = null;
      return;
    }
    const key = recipe ? `r:${recipe.id}` : `n:${product?.id ?? 0}`;
    const hasAllUnits = recipe
      ? recipe.ingredients.every(
          (row) => (unitsByItem[row.inventoryItemId] ?? []).length > 0,
        )
      : true;
    // Si ya precargamos esta receta (con sus unidades), no resetear.
    if (loadedKeyRef.current === key && hasAllUnits) return;

    if (recipe) {
      reset({
        name: recipe.name,
        preparationTime: recipe.preparationTime,
        instructions: recipe.instructions ?? '',
        isActive: recipe.isActive,
        ingredients:
          recipe.ingredients.length > 0
            ? recipe.ingredients.map((row) => {
                const conv = resolveIngredientUnit(
                  row.inventoryItemId,
                  inventoryItems,
                  unitsByItem,
                  measurementUnits,
                );
                return {
                  inventoryItemId: String(row.inventoryItemId),
                  inventoryItemUnitId: String(row.inventoryItemUnitId),
                  quantity: conv.toDisplay(row.quantity),
                  notes: row.notes ?? '',
                };
              })
            : [emptyIngredient()],
      });
      // Marca precargada solo si ya tenemos unidades para convertir.
      const hasUnits = recipe.ingredients.every(
        (row) => (unitsByItem[row.inventoryItemId] ?? []).length > 0,
      );
      if (hasUnits || recipe.ingredients.length === 0) {
        loadedKeyRef.current = key;
      }
    } else {
      reset({
        name: product?.name ?? '',
        preparationTime: null,
        instructions: '',
        isActive: true,
        ingredients: [emptyIngredient()],
      });
      loadedKeyRef.current = key;
    }
  }, [
    open,
    recipe,
    product,
    reset,
    inventoryItems,
    unitsByItem,
    measurementUnits,
  ]);

  /**
   * Al elegir artículo: pide sus unidades al padre y, si ya están en caché,
   * fija la unidad en la fila del ingrediente.
   */
  const handleItemChange = (index: number, itemId: string) => {
    setValue(`ingredients.${index}.inventoryItemId`, itemId);
    setValue(`ingredients.${index}.inventoryItemUnitId`, '');
    if (!itemId) return;
    onItemSelect?.(Number(itemId));
    const resolved = resolveIngredientUnit(
      Number(itemId),
      inventoryItems,
      unitsByItem,
      measurementUnits,
    );
    if (resolved.unit) {
      setValue(
        `ingredients.${index}.inventoryItemUnitId`,
        String(resolved.unit.id),
      );
    }
  };

  // Cuando llegan las unidades del artículo elegido, completa la unidad.
  React.useEffect(() => {
    if (!open) return;
    watchedIngredients?.forEach((row, index) => {
      if (!row?.inventoryItemId || row.inventoryItemUnitId) return;
      const resolved = resolveIngredientUnit(
        Number(row.inventoryItemId),
        inventoryItems,
        unitsByItem,
        measurementUnits,
      );
      if (resolved.unit) {
        setValue(
          `ingredients.${index}.inventoryItemUnitId`,
          String(resolved.unit.id),
        );
      }
    });
  }, [open, unitsByItem, inventoryItems, measurementUnits, watchedIngredients, setValue]);

  const handleFormSubmit = async (data: RecipeFormData) => {
    const ingredients = data.ingredients.map((row) => {
      const resolved = resolveIngredientUnit(
        Number(row.inventoryItemId),
        inventoryItems,
        unitsByItem,
        measurementUnits,
      );
      return {
        inventoryItemId: Number(row.inventoryItemId),
        inventoryItemUnitId: Number(
          row.inventoryItemUnitId || resolved.unit?.id || 0,
        ),
        // Lo que se muestra (gramos) → lo que se guarda en la fila (kg si hace falta).
        quantity: resolved.toStorage(row.quantity),
        notes: row.notes.trim() || null,
      };
    });

    try {
      await onSubmit({
        name: data.name.trim(),
        description: recipe?.description ?? null,
        yieldQuantity: recipe?.yieldQuantity ?? 1,
        preparationTime: data.preparationTime ?? null,
        instructions: data.instructions.trim() || null,
        isActive: data.isActive,
        ingredients,
      });
      onOpenChange(false);
    } catch (error) {
      console.error('Error guardando receta:', error);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-2xl overflow-y-auto overscroll-contain">
        <DialogHeader>
          <DialogTitle>
            {recipe ? 'Editar receta' : 'Configurar receta'}
          </DialogTitle>
          <DialogDescription>
            {product
              ? `Receta de «${product.name}». Al cobrar la orden se descuentan los ingredientes en la unidad base del inventario.`
              : 'Define los ingredientes de inventario que consume este plato.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
          {loading && (
            <p className="text-sm text-muted-foreground">Cargando receta…</p>
          )}

          <div className="space-y-2">
            <Label htmlFor="recipe-name">Nombre de la receta *</Label>
            <Input
              id="recipe-name"
              placeholder={product?.name ?? 'Nombre del plato'}
              maxLength={150}
              {...register('name')}
            />
            {!recipe && product && watchedName === product.name && (
              <p className="text-xs text-muted-foreground">
                Cargado desde el plato del menú.
              </p>
            )}
            {errors.name && (
              <p className="text-xs text-red-500">{errors.name.message}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="recipe-prep-time">Tiempo de preparación (min)</Label>
            <Input
              id="recipe-prep-time"
              type="number"
              min="0"
              step="1"
              placeholder="15"
              {...register('preparationTime', {
                valueAsNumber: true,
                setValueAs: (value) => {
                  if (value === '' || value === null || Number.isNaN(value)) {
                    return null;
                  }
                  return Number(value);
                },
              })}
            />
            {errors.preparationTime && (
              <p className="text-xs text-red-500">
                {errors.preparationTime.message}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between rounded-lg border px-3 py-2.5">
            <div>
              <Label htmlFor="recipe-active" className="text-sm font-medium">
                Receta activa
              </Label>
              <p className="text-xs text-muted-foreground">
                Solo las recetas activas descuentan stock al cobrar
              </p>
            </div>
            <Switch id="recipe-active" {...register('isActive')} />
          </div>

          {/* Ingredientes */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>Ingredientes de inventario *</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1"
                onClick={() => append(emptyIngredient())}
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar
              </Button>
            </div>

            {errors.ingredients?.root && (
              <p className="text-xs text-red-500">
                {errors.ingredients.root.message}
              </p>
            )}
            {typeof errors.ingredients?.message === 'string' && (
              <p className="text-xs text-red-500">{errors.ingredients.message}</p>
            )}

            <div className="space-y-3">
              {fields.map((field, index) => {
                const row = watchedIngredients?.[index];
                const itemId = row?.inventoryItemId
                  ? Number(row.inventoryItemId)
                  : null;
                const itemError = errors.ingredients?.[index];
                const resolved =
                  itemId != null
                    ? resolveIngredientUnit(
                        itemId,
                        inventoryItems,
                        unitsByItem,
                        measurementUnits,
                      )
                    : { unit: null, label: '', toStorage: identity, toDisplay: identity };

                return (
                  <div
                    key={field.id}
                    className="rounded-lg border p-3 space-y-3"
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">
                          Artículo
                        </Label>
                        <Select
                          value={row?.inventoryItemId ?? ''}
                          onValueChange={(value) =>
                            handleItemChange(index, value)
                          }
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Selecciona artículo" />
                          </SelectTrigger>
                          <SelectContent>
                            {inventoryItems.map((item) => (
                              <SelectItem key={item.id} value={String(item.id)}>
                                {item.name}
                                {item.code ? ` (${item.code})` : ''}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {itemError?.inventoryItemId && (
                          <p className="text-xs text-red-500">
                            {itemError.inventoryItemId.message}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">
                          Cantidad
                          {resolved.label ? ` (${resolved.label})` : ''}
                        </Label>
                        <Input
                          type="number"
                          min="0.0001"
                          step="any"
                          placeholder="100"
                          {...register(`ingredients.${index}.quantity`, {
                            valueAsNumber: true,
                          })}
                        />
                        {itemError?.quantity && (
                          <p className="text-xs text-red-500">
                            {itemError.quantity.message}
                          </p>
                        )}
                        {itemError?.inventoryItemUnitId && (
                          <p className="text-xs text-red-500">
                            {itemError.inventoryItemUnitId.message}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <div className="flex-1 space-y-1">
                        <Input
                          placeholder="Notas (opcional)"
                          maxLength={255}
                          {...register(`ingredients.${index}.notes`)}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 shrink-0 hover:text-destructive"
                        onClick={() => remove(index)}
                        disabled={fields.length === 1}
                        aria-label="Quitar ingrediente"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    {itemError?.notes && (
                      <p className="text-xs text-red-500">
                        {itemError.notes.message}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <p className="text-xs text-muted-foreground">
              La cantidad se ingresa en la unidad base del tipo (gramos,
              mililitros, unidades…), igual que en movimientos. Al cobrar se
              descuenta en esa unidad.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="recipe-instructions">Instrucciones</Label>
            <Textarea
              id="recipe-instructions"
              rows={3}
              placeholder="Pasos de preparación…"
              {...register('instructions')}
            />
            {errors.instructions && (
              <p className="text-xs text-red-500">
                {errors.instructions.message}
              </p>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting || loading}>
              {isSubmitting ? 'Guardando...' : 'Guardar receta'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
