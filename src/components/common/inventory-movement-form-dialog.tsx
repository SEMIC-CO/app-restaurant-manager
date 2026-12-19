import * as React from 'react';
import { Controller, useWatch, useForm } from 'react-hook-form';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  MoneyInput,
} from '@/components/ui';
import { formatCurrency, resolveStockDisplay } from '@/utils';
import { cn } from '@/lib/utils';
import { cashRegisterService, inventoryMeasurementUnitService } from '@/services';
import type {
  ApiCashRegister,
  ApiInventoryItem,
  ApiMeasurementUnit,
  InventoryMovementPaymentMethod,
  InventoryMovementType,
} from '@/types';
import {
  INVENTORY_MOVEMENT_LABELS,
  INVENTORY_MOVEMENT_OPTIONS,
  addsStock,
} from './inventory-labels';

/** Sentinel para "sin método de pago" / "sin caja" (Radix Select). */
const NO_PAYMENT = 'none';
const NO_REGISTER = 'none';

const PAYMENT_LABELS: Record<InventoryMovementPaymentMethod, string> = {
  Cash: 'Efectivo',
  Card: 'Tarjeta',
  Transfer: 'Transferencia',
};

/** El método de pago solo aplica a estas dos clases de movimiento. */
function acceptsPayment(type: InventoryMovementType): boolean {
  return type === 'ENTRY' || type === 'RETURN_EXIT';
}

const inventoryMovementSchema = z
  .object({
    inventoryItemId: z.string().min(1, 'Selecciona un producto'),
    movementType: z.enum([
      'INITIAL_STOCK',
      'ENTRY',
      'EXIT',
      'ADJUSTMENT_IN',
      'ADJUSTMENT_OUT',
      'RETURN_EXIT',
      'WASTE',
      'CONSUMPTION',
    ] satisfies readonly InventoryMovementType[]),
    /**
     * Unidad (tipo de medida) de la cantidad (`measurement_units.id` como
     * string). Vacío = sin unidad explícita.
     */
    unitId: z.string(),
    /** Siempre positiva (check de la BD): el sentido lo da el tipo. */
    quantity: z
      .number('Ingresa la cantidad')
      .positive('La cantidad debe ser mayor a 0'),
    /**
     * Unidades por cada elemento de «cantidad» (1 paquete × 20 = 20
     * unidades). El producto es lo que mueve el stock. Por defecto 1 (la
     * cantidad ya está en unidades sueltas).
     */
    conversionFactor: z
      .number('Ingresa las unidades por cantidad')
      .positive('Las unidades deben ser mayor a 0'),
    /**
     * Costo TOTAL del lote (entrada): el backend deriva de aquí el costo
     * unitario. Es lo que permite registrar una canasta de30 a $30.000.
     */
    totalCost: z
      .number('El costo debe ser un número')
      .min(0, 'El costo no puede ser negativo')
      .optional(),
    /** Precio de venta unitario registrado en las salidas. */
    unitPrice: z
      .number('El precio de venta debe ser un número')
      .min(0, 'El precio de venta no puede ser negativo')
      .optional(),
    reference: z.string().trim().max(100, 'La referencia no puede superar los 100 caracteres'),
    reason: z.string().trim().max(255, 'El motivo no puede superar los 255 caracteres'),
    /** Solo en ENTRY/RETURN_EXIT (select con sentinel `none`). */
    paymentMethod: z.string(),
    /** Caja pagadora en efectivo (select con sentinel `none` = sin caja). */
    cashRegisterId: z.string(),
  })
  .refine(
    (data) =>
      data.movementType !== 'ENTRY' ||
      (data.totalCost !== undefined && data.totalCost > 0),
    {
      message: 'La entrada necesita el costo total del lote',
      path: ['totalCost'],
    },
  );

export type InventoryMovementFormData = z.infer<typeof inventoryMovementSchema>;

/**
 * Datos ya convertidos para enviar al servicio: `inventoryItemId` y `unitId`
 * pasan de string (select) a `number | undefined`. `conversionFactor` viaja
 * tal cual (cantidad × factor = total de unidades que mueve el stock).
 */
export type InventoryMovementFormSubmit = Omit<
  InventoryMovementFormData,
  'inventoryItemId' | 'unitId' | 'paymentMethod' | 'cashRegisterId'
> & {
  inventoryItemId: number;
  unitId?: number;
  paymentMethod: InventoryMovementPaymentMethod | null;
  cashRegisterId: number | null;
};

/**
 * Movimiento que se está corrigiendo. La corrección **anula el original** y
 * registra este con el mismo producto y tipo (la cantidad/costo se ajustan a lo
 * correcto), de modo que el dato erróneo deja de contar para el stock y para el
 * costo vigente.
 */
export interface InventoryMovementCorrection {
  movementId: number;
  inventoryItemId: number;
  /** Tipo original: la corrección se registra con el mismo tipo. */
  movementType: InventoryMovementType;
  quantity: number;
  /** Unidad registrada (`measurement_units.id`); `null` = sin unidad explícita. */
  unitId: number | null;
  /** Factor registrado (unidades por cada elemento de `quantity`). */
  conversionFactor: number | null;
  /** Total de unidades base que movió el original (la anulación lo devuelve). */
  baseQuantity: number | null;
  reference: string | null;
  /** Costo unitario registrado, para precargar el total del lote. */
  unitCost: number | null;
  /** Precio de venta registrado (solo salidas). */
  unitPrice: number | null;
  /** Método de pago registrado (solo entradas/devoluciones). */
  paymentMethod: InventoryMovementPaymentMethod | null;
  /** Caja que pagó en efectivo. */
  cashRegisterId: number | null;
}

interface InventoryMovementFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Productos para el selector (con su stock actual de la sede). */
  items: ApiInventoryItem[];
  onSubmit: (data: InventoryMovementFormSubmit) => Promise<void>;
  /** Modo corrección (`null`/omitido = registro normal). */
  correction?: InventoryMovementCorrection | null;
}

/** Mapea datos válidos del formulario al payload del servicio. */
function toSubmit(data: InventoryMovementFormData): InventoryMovementFormSubmit {
  const withPayment = acceptsPayment(data.movementType);
  return {
    ...data,
    inventoryItemId: Number(data.inventoryItemId),
    unitId: data.unitId ? Number(data.unitId) : undefined,
    reference: data.reference.trim(),
    reason: data.reason.trim(),
    // Fuera de entrada/devolución no viaja método; sin efectivo no viaja caja.
    paymentMethod:
      withPayment && data.paymentMethod !== NO_PAYMENT
        ? (data.paymentMethod as InventoryMovementPaymentMethod)
        : null,
    cashRegisterId:
      withPayment &&
      data.paymentMethod === 'Cash' &&
      data.cashRegisterId !== NO_REGISTER
        ? Number(data.cashRegisterId)
        : null,
  };
}

/**
 * Stock que resultaría de un movimiento. `baseQuantity` va ya convertido a
 * unidad base (cantidad × factor): el stock siempre se compara en base.
 * En modo corrección el original se **anula** antes de registrar este, así que
 * su efecto sale del cálculo: el punto de partida es el stock actual más lo
 * que devuelve esa anulación.
 */
function resolveStock(
  item: ApiInventoryItem | undefined,
  type: InventoryMovementType,
  baseQuantity: number,
  correction: InventoryMovementCorrection | null | undefined,
): { base: number | null; result: number | null } {
  if (!item?.trackInventory || baseQuantity <= 0) {
    return { base: null, result: null };
  }
  const current = item.currentStock ?? 0;
  // Lo que devuelve la anulación son las unidades base que movió el original
  // (`baseQuantity`); `quantity` solo es la cantidad registrada.
  const undone = correction?.baseQuantity ?? correction?.quantity ?? 0;
  const base = correction
    ? current + (addsStock(correction.movementType) ? -undone : undone)
    : current;
  return {
    base,
    result: base + (addsStock(type) ? baseQuantity : -baseQuantity),
  };
}

/** Cantidad sin ceros colgantes de la conversión (p. ej. 2 × 1.5 → 3). */
function trimQuantity(value: number): number {
  return Number(value.toFixed(4));
}

/**
 * Registro de un movimiento de inventario (entrada, salida o ajuste).
 *
 * Dos salvaguardas contra datos mal digitados:
 * 1. muestra el **stock resultante** en vivo y bloquea el envío si dejaría el
 *    stock en negativo (el backend lo rechazaría igual con `409`);
 * 2. pide una **confirmación con el resumen** antes de mandar nada.
 *
 * En modo corrección precarga el movimiento original, explica que se anulará y
 * registra este como su corrección (quien ejecuta ambas acciones es el padre).
 * El diálogo se cierra solo si `onSubmit` resuelve; si lanza, permanece abierto.
 */
export function InventoryMovementFormDialog({
  open,
  onOpenChange,
  items,
  onSubmit,
  correction,
}: InventoryMovementFormDialogProps) {
  const [step, setStep] = React.useState<'form' | 'confirm'>('form');
  const [validated, setValidated] =
    React.useState<InventoryMovementFormData | null>(null);
  const [confirming, setConfirming] = React.useState(false);

  /** Catálogo de unidades de medida (una vez): resuelve la unidad base. */
  const [measurementUnits, setMeasurementUnits] = React.useState<
    ApiMeasurementUnit[]
  >([]);
  /** Cajas de la sede: opciones del selector cuando el pago es en efectivo. */
  const [registers, setRegisters] = React.useState<ApiCashRegister[]>([]);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
    reset,
    setValue,
  } = useForm<InventoryMovementFormData>({
    resolver: zodResolver(inventoryMovementSchema),
    defaultValues: {
      inventoryItemId: '',
      movementType: 'ENTRY',
      unitId: '',
      quantity: 1,
      conversionFactor: 1,
      totalCost: undefined,
      unitPrice: undefined,
      reference: '',
      reason: '',
      paymentMethod: NO_PAYMENT,
      cashRegisterId: NO_REGISTER,
    },
  });

  React.useEffect(() => {
    if (!open) return;
    setStep('form');
    setValidated(null);
    setConfirming(false);
    reset(
      correction
        ? {
            inventoryItemId: String(correction.inventoryItemId),
            movementType: correction.movementType,
            unitId:
              correction.unitId != null ? String(correction.unitId) : '',
            quantity: correction.quantity,
            conversionFactor: correction.conversionFactor ?? 1,
            // El total que se había registrado: el nuevo se recalcula sobre
            // el total de unidades (unitCost × total unidades).
            totalCost:
              correction.unitCost !== null && correction.quantity > 0
                ? Number(
                    (
                      correction.unitCost *
                      (correction.baseQuantity ?? correction.quantity)
                    ).toFixed(2),
                  )
                : undefined,
            unitPrice: correction.unitPrice ?? undefined,
            reference: correction.reference ?? '',
            reason: `Corrección del movimiento #${correction.movementId}`,
            paymentMethod: correction.paymentMethod ?? NO_PAYMENT,
            cashRegisterId:
              correction.cashRegisterId != null
                ? String(correction.cashRegisterId)
                : NO_REGISTER,
          }
        : {
            inventoryItemId: '',
            movementType: 'ENTRY',
            unitId: '',
            quantity: 1,
            conversionFactor: 1,
            totalCost: undefined,
            unitPrice: undefined,
            reference: '',
            reason: '',
            paymentMethod: NO_PAYMENT,
            cashRegisterId: NO_REGISTER,
          },
    );
  }, [open, reset, correction]);

  React.useEffect(() => {
    void (async () => {
      try {
        setMeasurementUnits(await inventoryMeasurementUnitService.getAll());
      } catch {
        /* sin catálogo las etiquetas caen a `#id`; el formulario sigue útil */
      }
    })();
    void cashRegisterService
      .listMine()
      .then((resp) => {
        if (resp.code === 200) setRegisters(resp.data);
      })
      .catch(() => {
        /* sin cajas el selector queda solo con "Sin caja" */
      });
  }, []);

  const selectedItemId = useWatch({ control, name: 'inventoryItemId' });
  const movementType = useWatch({ control, name: 'movementType' });
  const watchedPaymentMethod = useWatch({ control, name: 'paymentMethod' });
  const watchedUnitId = useWatch({ control, name: 'unitId' });
  const quantity = useWatch({ control, name: 'quantity' }) || 0;
  const totalCost = useWatch({ control, name: 'totalCost' });
  const selectedItem = items.find(
    (item) => String(item.id) === selectedItemId,
  );

  /** Unidad base del producto resuelta en el catálogo (`null` si no está). */
  const baseCatalogUnit =
    selectedItem?.baseUnitId != null
      ? (measurementUnits.find(
          (unit) => unit.id === selectedItem.baseUnitId,
        ) ?? null)
      : null;

  /**
   * Unidades del catálogo que el selector ofrece: si el producto tiene unidad
   * base, solo las del mismo tipo (peso con peso, volumen con volumen…);
   * sin producto o sin base, todas las activas.
   */
  const selectableUnits = React.useMemo(() => {
    const active = measurementUnits.filter((unit) => unit.isActive);
    if (!baseCatalogUnit) return active;
    return active.filter((unit) => unit.type === baseCatalogUnit.type);
  }, [measurementUnits, baseCatalogUnit]);

  /**
   * Unidad (tipo de medida) elegida para la cantidad: su abreviatura va
   * entre paréntesis junto a «Cantidad».
   */
  const selectedUnit =
    measurementUnits.find((unit) => String(unit.id) === watchedUnitId) ?? null;
  const selectedUnitAbbrev = selectedUnit?.abbreviation ?? '';

  /**
   * Unidad base del tipo de la elegida (p. ej. kg → «Gramo»): referencia
   * para las etiquetas de factor y total. Si aún no hay unidad, la base del
   * producto.
   */
  const labelBaseUnit = selectedUnit
    ? (measurementUnits.find(
        (unit) => unit.type === selectedUnit.type && unit.isBaseUnit,
      ) ?? selectedUnit)
    : baseCatalogUnit;

  /**
   * Unidad en la que se muestra el **stock**: la base del **tipo** en
   * `measurement_units` (p. ej. WEIGHT → Gramo), igual que el factor y el
   * total. El backend acumula `base_quantity` en esa base (carne en kg
   * muestra gramos, no kg).
   */
  const stockUnitLabel =
    labelBaseUnit?.abbreviation ??
    baseCatalogUnit?.abbreviation ??
    selectedItem?.unitOfMeasure ??
    '';

  /** Nombre plural para textos de stock («gramos», «mililitros»…). */
  const stockUnitName = (() => {
    const name = labelBaseUnit?.name ?? baseCatalogUnit?.name;
    if (!name) return stockUnitLabel;
    if (name === 'Unidad') return 'Unidades';
    return name.endsWith('o') ? `${name}s` : name;
  })();

  /**
   * Stock en dos lecturas (base del tipo + preferida del artículo): la misma
   * helper que en listados — 5000 g · 5 kg.
   */
  const stockDisplay = selectedItem
    ? resolveStockDisplay(selectedItem, measurementUnits)
    : null;

  /** Formatea un valor de stock en ambas unidades (o solo la base). */
  const formatStockValue = (baseValue: number): string => {
    if (!stockDisplay) return `${baseValue} ${stockUnitName}`;
    if (stockDisplay.isSameUnit) {
      return `${baseValue} ${stockDisplay.baseAbbrev}`;
    }
    const factor =
      stockDisplay.baseValue !== 0 && stockDisplay.preferredValue !== 0
        ? stockDisplay.baseValue / stockDisplay.preferredValue
        : 1;
    const pref = Number((baseValue / factor).toFixed(4));
    return `${baseValue} ${stockDisplay.baseAbbrev} · ${pref} ${stockDisplay.preferredAbbrev}`;
  };

  /** Etiqueta del campo factor: la unidad base (p. ej. «Gramo»). */
  const factorFieldLabel = labelBaseUnit?.name ?? 'Unidades';
  /** Etiqueta del total: «Total» + unidad base (p. ej. «Total Gramo»). */
  const totalFieldLabel = labelBaseUnit
    ? `Total ${labelBaseUnit.name}`
    : 'Total unidades';

  /**
   * Con unidad elegida el factor lo define el catálogo
   * (`baseConversionFactor`): el campo queda bloqueado.
   */
  const isFactorLocked = selectedUnit != null;

  /** Unidades por cada elemento de «cantidad» (1 paquete × 20 = 20). */
  const conversionFactor = useWatch({ control, name: 'conversionFactor' }) || 1;
  /** Total de unidades base: es lo que se suma o descuenta del stock. */
  const baseQuantity = quantity > 0 ? quantity * conversionFactor : 0;

  // Al elegir producto (registro normal) la unidad por defecto es su unidad
  // base. En corrección manda la unidad precargada del original.
  React.useEffect(() => {
    if (!open || correction || !selectedItemId) return;
    const item = items.find((candidate) => String(candidate.id) === selectedItemId);
    setValue('unitId', item?.baseUnitId != null ? String(item.baseUnitId) : '');
  }, [open, correction, selectedItemId, items, setValue]);

  /**
   * Al cambiar la unidad (tipo de medida), el factor de conversión se carga
   * desde `baseConversionFactor` del catálogo y el campo se bloquea: la
   * conversión la define la tabla, no se digita. En corrección se respeta
   * el factor original del movimiento.
   */
  React.useEffect(() => {
    if (!open || correction) return;
    if (!watchedUnitId) {
      setValue('conversionFactor', 1);
      return;
    }
    const unit = measurementUnits.find(
      (candidate) => String(candidate.id) === watchedUnitId,
    );
    if (unit) setValue('conversionFactor', unit.baseConversionFactor);
  }, [open, correction, watchedUnitId, measurementUnits, setValue]);

  const isExit = !addsStock(movementType);
  const isEntry = movementType === 'ENTRY';
  /**
   * Precio de venta: solo salidas que salen del local (no el consumo interno
   * de preparación de recetas, que no se cobra).
   */
  const showsUnitPrice = isExit && movementType !== 'CONSUMPTION';

  /** Costo unitario resultante (total ÷ total de unidades) en vivo. */
  const derivedUnitCost =
    totalCost !== undefined && totalCost > 0 && baseQuantity > 0
      ? Number((totalCost / baseQuantity).toFixed(2))
      : undefined;

  // ===== Stock resultante (evita mandar lo que el backend rechazará) =====
  const rawStock =
    selectedItem?.trackInventory && baseQuantity > 0
      ? (selectedItem.currentStock ?? 0)
      : null;
  const { base: baseStock, result: resultingStock } = resolveStock(
    selectedItem,
    movementType,
    baseQuantity,
    correction,
  );
  const stockError =
    resultingStock !== null && resultingStock < 0
      ? `No alcanza: el stock no puede quedar en ${trimQuantity(resultingStock)}. Ajusta la cantidad.`
      : null;

  /** Paso 1 → pasa al resumen si todo cuadra. */
  const handleFormSubmit = async (data: InventoryMovementFormData) => {
    if (stockError) return;
    setValidated(data);
    setStep('confirm');
  };

  /** Paso 2 → registra. Si `onSubmit` lanza, el diálogo sigue abierto. */
  const handleConfirm = async () => {
    if (!validated) return;
    setConfirming(true);
    try {
      await onSubmit(toSubmit(validated));
      onOpenChange(false);
    } catch (error) {
      console.error('Error registrando movimiento:', error);
    } finally {
      setConfirming(false);
    }
  };

  const summaryItem = items.find(
    (item) => String(item.id) === validated?.inventoryItemId,
  );
  const summaryQuantity = validated?.quantity ?? 0;
  const summarySubtracts = validated
    ? !addsStock(validated.movementType)
    : false;
  /** Unidad en la que se registró la cantidad del resumen. */
  const summaryUnitAbbrev =
    (validated?.unitId &&
      measurementUnits.find((unit) => unit.id === Number(validated.unitId))
        ?.abbreviation) ||
    stockUnitLabel;
  const summaryFactor = validated?.conversionFactor ?? 1;
  const summaryBaseQuantity = trimQuantity(summaryQuantity * summaryFactor);
  const summaryRawStock = summaryItem?.trackInventory
    ? (summaryItem.currentStock ?? 0)
    : null;
  const { base: summaryBaseStock, result: summaryResultingStock } = validated
    ? resolveStock(
        summaryItem,
        validated.movementType,
        summaryQuantity * summaryFactor,
        correction,
      )
    : { base: null, result: null };

  const dialogTitle = correction
    ? `Corregir movimiento #${correction.movementId}`
    : step === 'confirm'
      ? 'Confirmar movimiento'
      : 'Registrar Movimiento';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-2xl overflow-y-auto overscroll-contain">
        <DialogHeader>
          <DialogTitle>{dialogTitle}</DialogTitle>
          <DialogDescription>
            {step === 'confirm'
              ? 'Revisa el resumen: al confirmar, el stock cambia de inmediato.'
              : 'Stock inicial, entrada y ajuste positivo suman stock; salida, ajuste negativo, devolución, merma y consumo lo restan'}
          </DialogDescription>
        </DialogHeader>

        {step === 'confirm' && validated ? (
          <div className="space-y-4">
            <div className="rounded-lg border bg-muted/40 p-4 text-sm space-y-2">
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Producto</span>
                <span className="text-right font-medium">
                  {summaryItem?.name ?? '—'}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Tipo</span>
                <span className="text-right font-medium">
                  {INVENTORY_MOVEMENT_LABELS[validated.movementType]}
                </span>
              </div>
              {validated.paymentMethod !== NO_PAYMENT && (
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Método de pago</span>
                  <span className="text-right font-medium">
                    {
                      PAYMENT_LABELS[
                        validated.paymentMethod as InventoryMovementPaymentMethod
                      ]
                    }
                    {validated.cashRegisterId !== NO_REGISTER &&
                      ` · ${
                        registers.find(
                          (register) =>
                            String(register.id) === validated.cashRegisterId,
                        )?.name ?? `Caja #${validated.cashRegisterId}`
                      }`}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Cantidad</span>
                <span className="text-right font-medium tabular-nums">
                  {summarySubtracts ? '−' : '+'}
                  {summaryQuantity} {summaryUnitAbbrev}
                  {summaryFactor !== 1 && (
                    <span className="text-muted-foreground">
                      {' '}
                      × {summaryFactor} = {summaryBaseQuantity}{' '}
                      {stockUnitName}
                    </span>
                  )}
                </span>
              </div>
              {summaryResultingStock !== null && (
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">
                    {correction ? 'Stock tras corregir' : 'Stock resultante'}
                  </span>
                  <span className="text-right font-semibold tabular-nums">
                    {correction && summaryBaseStock !== null
                      ? `${summaryRawStock} → ${summaryBaseStock} → `
                      : `${summaryRawStock} → `}
                    {trimQuantity(summaryResultingStock)} {stockUnitName}
                  </span>
                </div>
              )}
              {(addsStock(validated.movementType) ||
                validated.movementType === 'CONSUMPTION') &&
                validated.totalCost !== undefined && (
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">
                      Costo total del lote
                    </span>
                    <span className="text-right font-medium">
                      {formatCurrency(validated.totalCost)}
                      {summaryBaseQuantity > 0 && (
                        <span className="text-muted-foreground">
                          {' '}
                          ({formatCurrency(
                            validated.totalCost / summaryBaseQuantity,
                          )}/u)
                        </span>
                      )}
                    </span>
                  </div>
                )}
              {!addsStock(validated.movementType) &&
                validated.movementType !== 'CONSUMPTION' &&
                validated.unitPrice !== undefined && (
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">
                      Precio de venta unitario
                    </span>
                    <span className="text-right font-medium">
                      {formatCurrency(validated.unitPrice)}
                    </span>
                  </div>
                )}
              {validated.reference && (
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Referencia</span>
                  <span className="text-right font-medium">
                    {validated.reference}
                  </span>
                </div>
              )}
              {validated.reason && (
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Motivo</span>
                  <span className="text-right font-medium">
                    {validated.reason}
                  </span>
                </div>
              )}
            </div>

            <p className="text-xs text-muted-foreground">
              {correction
                ? `Se anula el movimiento #${correction.movementId} y se registra este como su reemplazo: nada se borra, el original queda marcado y deja de contar.`
                : 'Este movimiento entra al kardex y no se puede editar ni borrar: si queda mal digitado, se corrige con «Corregir» o se anula.'}
            </p>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep('form')}
                disabled={confirming}
              >
                Volver
              </Button>
              <Button
                type="button"
                onClick={() => void handleConfirm()}
                disabled={confirming}
              >
                {confirming
                  ? 'Registrando...'
                  : correction
                    ? 'Anular y registrar'
                    : 'Confirmar'}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit(handleFormSubmit)}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label>Producto *</Label>
              {correction ? (
                // Bloqueado: corregir un movimiento de otro producto no tiene
                // sentido y dejaría el kardex sin cuadrar.
                <div className="flex h-9 items-center rounded-md border bg-muted/50 px-3 text-sm">
                  {summaryItemName(items, correction.inventoryItemId)}
                </div>
              ) : (
                <Controller
                  control={control}
                  name="inventoryItemId"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Selecciona un producto" />
                      </SelectTrigger>
                      <SelectContent>
                        {items.map((item) => (
                          <SelectItem key={item.id} value={String(item.id)}>
                            {item.name}
                            {item.code ? ` (${item.code})` : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              )}
              {errors.inventoryItemId && (
                <p className="text-xs text-red-500">
                  {errors.inventoryItemId.message}
                </p>
              )}
              {selectedItem && (
                <p className="text-xs text-muted-foreground">
                  Stock actual:{' '}
                  <span className="font-medium text-foreground">
                    {selectedItem.trackInventory
                      ? formatStockValue(selectedItem.currentStock ?? 0)
                      : 'sin control de stock'}
                  </span>
                </p>
              )}
            </div>

            {/* Fila de 3: tipo, medida y cantidad. */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-2">
                <Label>Tipo de movimiento *</Label>
                {correction ? (
                  // Bloqueado: la corrección reemplaza al original con el
                  // mismo tipo (una entrada errónea se reemplaza por entrada).
                  <div className="flex h-9 items-center rounded-md border bg-muted/50 px-3 text-sm">
                    {INVENTORY_MOVEMENT_LABELS[correction.movementType]}
                  </div>
                ) : (
                  <Controller
                    control={control}
                    name="movementType"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {INVENTORY_MOVEMENT_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                )}
              </div>

              <div className="space-y-2">
                <Label>Tipo de medida</Label>
                <Controller
                  control={control}
                  name="unitId"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Unidad base" />
                      </SelectTrigger>
                      <SelectContent>
                        {selectableUnits.map((unit) => (
                          <SelectItem key={unit.id} value={String(unit.id)}>
                            {unit.name} ({unit.abbreviation})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="inventory-movement-quantity">
                  Cantidad{selectedUnitAbbrev ? ` (${selectedUnitAbbrev})` : ''}{' '}
                  *
                </Label>
                <Input
                  id="inventory-movement-quantity"
                  type="number"
                  min="0.0001"
                  step="any"
                  placeholder="10"
                  {...register('quantity', { valueAsNumber: true })}
                />
                {errors.quantity && (
                  <p className="text-xs text-red-500">
                    {errors.quantity.message}
                  </p>
                )}
              </div>
            </div>

            {/* Fila de 3: factor (bloqueado), total y costo/precio. */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="inventory-movement-conversion-factor">
                  {factorFieldLabel}
                </Label>
                <Input
                  id="inventory-movement-conversion-factor"
                  type="number"
                  min="0.0001"
                  step="any"
                  placeholder="1"
                  disabled={isFactorLocked}
                  className={isFactorLocked ? 'bg-muted/50' : undefined}
                  {...register('conversionFactor', { valueAsNumber: true })}
                />
                {errors.conversionFactor && (
                  <p className="text-xs text-red-500">
                    {errors.conversionFactor.message}
                  </p>
                )}
                {isFactorLocked && (
                  <p className="text-xs text-muted-foreground">
                    Factor de conversión de la unidad seleccionada.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="inventory-movement-total-units">
                  {totalFieldLabel}
                </Label>
                <Input
                  id="inventory-movement-total-units"
                  disabled
                  value={trimQuantity(baseQuantity)}
                  className="bg-muted/50 font-medium tabular-nums"
                />
                <p className="text-xs text-muted-foreground">
                  Cantidad × {factorFieldLabel.toLowerCase()}: es lo que se suma
                  o descuenta del stock.
                </p>
              </div>

              {/* Costo o precio según el tipo; el consumo solo mueve stock. */}
              {showsUnitPrice ? (
                <div className="space-y-2">
                  <Label htmlFor="inventory-movement-unit-price">
                    Precio de venta unitario (opcional)
                  </Label>
                  <Controller
                    control={control}
                    name="unitPrice"
                    render={({ field }) => (
                      <MoneyInput
                        id="inventory-movement-unit-price"
                        placeholder="0.00"
                        value={field.value ?? 0}
                        onValueChange={(value) =>
                          field.onChange(Number.isNaN(value) ? undefined : value)
                        }
                      />
                    )}
                  />
                  <p className="text-xs text-muted-foreground">
                    Precio por el que salió el producto. No toca el costo.
                  </p>
                  {errors.unitPrice && (
                    <p className="text-xs text-red-500">
                      {errors.unitPrice.message}
                    </p>
                  )}
                </div>
              ) : movementType === 'CONSUMPTION' ? (
                <div className="space-y-2">
                  <Label>Costo / precio</Label>
                  <div className="flex h-9 items-center rounded-md border bg-muted/50 px-3 text-sm text-muted-foreground">
                    No aplica al consumo
                  </div>
                  <p className="text-xs text-muted-foreground">
                    El consumo de preparación solo mueve stock.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="inventory-movement-total-cost">
                    Costo total del lote {isEntry ? '*' : '(opcional)'}
                  </Label>
                  <Controller
                    control={control}
                    name="totalCost"
                    render={({ field }) => (
                      <MoneyInput
                        id="inventory-movement-total-cost"
                        placeholder="0.00"
                        value={field.value ?? 0}
                        onValueChange={(value) =>
                          field.onChange(Number.isNaN(value) ? undefined : value)
                        }
                      />
                    )}
                  />
                  <p className="text-xs text-muted-foreground">
                    {derivedUnitCost !== undefined ? (
                      <>
                        Costo unitario:{' '}
                        <span className="font-medium text-foreground">
                          {formatCurrency(derivedUnitCost)}
                        </span>{' '}
                        (total ÷ total unidades)
                      </>
                    ) : isEntry ? (
                      'Lo que costó el lote completo. En una canasta de30 gaseosas a $30.000 va el total, no el unitario.'
                    ) : (
                      'Opcional: si lo dejas vacío, el conteo a favor mantiene el costo vigente del producto.'
                    )}
                  </p>
                  {errors.totalCost && (
                    <p className="text-xs text-red-500">
                      {errors.totalCost.message}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Stock resultante en unidades base: el motivo más común de un
                error de digitación es quedarse sin stock (o en negativo, que
                el backend rechaza). */}
            {resultingStock !== null && (
              <p
                className={cn(
                  'text-xs',
                  stockError ? 'text-red-500' : 'text-muted-foreground',
                )}
              >
                {stockError ??
                  (correction ? (
                    <>
                      Stock actual{' '}
                      <span className="font-medium text-foreground">
                        {formatStockValue(rawStock ?? 0)}
                      </span>
                      {' → al anular el #'}
                      {correction.movementId}:{' '}
                      <span className="font-medium text-foreground">
                        {formatStockValue(baseStock ?? 0)}
                      </span>
                      {' → quedará en '}
                      <span className="font-medium text-foreground">
                        {formatStockValue(trimQuantity(resultingStock))}
                      </span>
                    </>
                  ) : (
                    <>
                      Stock actual{' '}
                      <span className="font-medium text-foreground">
                        {formatStockValue(rawStock ?? 0)}
                      </span>
                      {' → '}
                      <span className="font-medium text-foreground">
                        {formatStockValue(trimQuantity(resultingStock))}
                      </span>
                    </>
                  ))}
              </p>
            )}

            {correction && (
              <p className="text-xs text-muted-foreground">
                Corrección del movimiento #{correction.movementId}: al
                confirmar se{' '}
                <span className="font-medium text-foreground">
                  anula ese movimiento
                </span>{' '}
                —queda en el historial con el motivo, pero deja de contar— y se
                registra{' '}
                <span className="font-medium text-foreground">
                  {INVENTORY_MOVEMENT_LABELS[correction.movementType]} nueva
                </span>{' '}
                como su reemplazo con los datos correctos. Por eso sirve
                también para arreglar el costo vigente de una entrada.
              </p>
            )}

            {/* Pago + referencia en una fila de 3 cuando aplica el pago;
                sin pago, referencia y motivo en fila de 2. */}
            {acceptsPayment(movementType) ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-2">
                  <Label>Método de pago</Label>
                  <Controller
                    control={control}
                    name="paymentMethod"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Sin método" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={NO_PAYMENT}>
                            Sin método
                          </SelectItem>
                          {(
                            Object.keys(
                              PAYMENT_LABELS,
                            ) as InventoryMovementPaymentMethod[]
                          ).map((value) => (
                            <SelectItem key={value} value={value}>
                              {PAYMENT_LABELS[value]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>

                {watchedPaymentMethod === 'Cash' && (
                  <div className="space-y-2">
                    <Label>Caja</Label>
                    <Controller
                      control={control}
                      name="cashRegisterId"
                      render={({ field }) => (
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Selecciona la caja" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NO_REGISTER}>
                              Sin caja
                            </SelectItem>
                            {registers.map((register) => (
                              <SelectItem
                                key={register.id}
                                value={String(register.id)}
                              >
                                {register.name} · {register.code}
                                {!register.isActive ? ' (inactiva)' : ''}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                    <p className="text-xs text-muted-foreground">
                      Caja de la que sale el efectivo.
                    </p>
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="inventory-movement-reference">
                    Referencia (opcional)
                  </Label>
                  <Input
                    id="inventory-movement-reference"
                    placeholder="OC-1024, factura, remisión..."
                    {...register('reference')}
                  />
                  {errors.reference && (
                    <p className="text-xs text-red-500">
                      {errors.reference.message}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="inventory-movement-reference">
                  Referencia (opcional)
                </Label>
                <Input
                  id="inventory-movement-reference"
                  placeholder="OC-1024, factura, remisión..."
                  {...register('reference')}
                />
                {errors.reference && (
                  <p className="text-xs text-red-500">
                    {errors.reference.message}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="inventory-movement-reason">Motivo (opcional)</Label>
              <Textarea
                id="inventory-movement-reason"
                placeholder={
                  isExit
                    ? 'Consumo de cocina, merma, deterioro...'
                    : 'Recepción de bodega, conteo a favor...'
                }
                rows={2}
                {...register('reason')}
              />
              {errors.reason && (
                <p className="text-xs text-red-500">{errors.reason.message}</p>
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
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Registrando...' : 'Revisar'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Nombre del producto bloqueado en modo corrección. */
function summaryItemName(items: ApiInventoryItem[], itemId: number): string {
  const item = items.find((candidate) => candidate.id === itemId);
  return item ? `${item.name}${item.code ? ` (${item.code})` : ''}` : `#${itemId}`;
}
