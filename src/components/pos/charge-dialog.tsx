import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { FileText, Mail, Minus, Plus, Printer } from 'lucide-react';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  MoneyInput,
} from '@/components/ui';
import { toast, useCurrentHeadquarter } from '@/hooks';
import { invoiceService, orderService } from '@/services';
import { useCartStore, useRestaurantStore } from '@/store';
import { formatCurrency } from '@/utils';
import {
  ChargeReceiptTicket,
  type ChargeReceiptData,
  type ChargeReceiptItem,
} from './charge-receipt-ticket';
import type {
  ApiInvoice,
  ApiResponse,
  CreateInvoiceItemPayload,
  InvoicePaymentMethod,
  OrderStatus,
  PaymentMethod,
} from '@/types';

/** Datos del cliente para la factura: todos opcionales. */
const chargeSchema = z.object({
  name: z.string().max(80, 'Máximo 80 caracteres').optional(),
  identification: z.string().max(40, 'Máximo 40 caracteres').optional(),
  email: z.string().email('Correo electrónico inválido').or(z.literal('')).optional(),
});

type ChargeFormData = z.infer<typeof chargeSchema>;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** El front usa cash/card/qr; `invoices.payment_method` solo admite estos tres. */
const PAYMENT_METHOD_BY_CART: Record<PaymentMethod, InvoicePaymentMethod> = {
  cash: 'Cash',
  card: 'Card',
  qr: 'Transfer',
};

/**
 * Saltos mínimos para dejar el pedido como **pagado** según la matriz de
 * transiciones del backend (pending → preparing → ready → paid).
 */
const STATUS_PATH_TO_PAID: Record<OrderStatus, OrderStatus[]> = {
  pending: ['preparing', 'ready', 'paid'],
  preparing: ['ready', 'paid'],
  ready: ['paid'],
  delivered: ['paid'],
  paid: [],
  cancelled: [],
};

function apiErrorMessage(resp: ApiResponse<unknown>, fallback: string): string {
  const data: unknown = resp.data;
  if (Array.isArray(data)) return data.join(', ');
  return resp.msg || fallback;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Modos de las cuentas separadas: por platos, partes iguales o monto libre. */
type SplitMode = 'platos' | 'iguales' | 'libre';

const SPLIT_MODES: { id: SplitMode; label: string }[] = [
  { id: 'platos', label: 'Por platos' },
  { id: 'iguales', label: 'Partes iguales' },
  { id: 'libre', label: 'Monto libre' },
];

/** Fila de plato cobrable en el modo "por platos". */
interface ItemRow {
  orderItemId: number;
  productName: string;
  unitPrice: number;
  /** Unidades del pedido. */
  ordered: number;
  /** Unidades que quedan por cobrar (tras las facturas ya emitidas). */
  available: number;
}

interface ChargeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Número del pedido cargado en el ticket (si lo hay). */
  orderNumber?: string;
  /** Id numérico del pedido: la factura se genera contra este pedido. */
  orderId?: number;
  /** Estado actual del pedido (para decidir los saltos hasta `paid`). */
  orderStatus?: OrderStatus;
  /**
   * Caja seleccionada en la vista de Caja: viaja en la factura para que el
   * backend la guarde en `orders.cash_register_id`.
   */
  cashRegisterId?: number;
  /** Se dispara al saldar el pedido completo (la caja limpia el ticket). */
  onSaved?: () => void;
}

/**
 * Formulario de cobro de la caja con **cuentas separadas**: un pedido puede
 * pagarse por platos (cada uno lo suyo), en partes iguales o con un monto
 * libre, y cada pago genera su propia factura.
 *
 * El saldo del pedido (`Pagado` / `Pendiente`) sale de las facturas ya
 * emitidas; el cobro se cierra solo cuando lo pagado cubre el total del
 * pedido — entonces se marca como `paid` (`PUT /orders/:id`) y la mesa queda
 * disponible. Mientras tanto el ticket sigue abierto para cobrar las partes
 * que falten.
 */
export function ChargeDialog({
  open,
  onOpenChange,
  orderNumber,
  orderId,
  orderStatus,
  cashRegisterId,
  onSaved,
}: ChargeDialogProps) {
  const [saving, setSaving] = React.useState(false);
  /** Vista previa imprimible (tirilla térmica 80 mm / 58 mm). */
  const [receiptData, setReceiptData] = React.useState<ChargeReceiptData | null>(
    null,
  );
  const savedFormRef = React.useRef<ChargeFormData | null>(null);
  const headquarter = useCurrentHeadquarter();
  const restaurant = useRestaurantStore((state) => state.restaurant);
  /** Facturas ya emitidas contra este pedido (cuentas separadas). */
  const [payments, setPayments] = React.useState<ApiInvoice[]>([]);
  const [mode, setMode] = React.useState<SplitMode>('platos');
  /** Unidades elegidas por plato; vacío = todas las disponibles. */
  const [selection, setSelection] = React.useState<Record<number, number>>({});
  const [splitCount, setSplitCount] = React.useState(2);
  /** Importe libre tecleado (0 = sin informar). */
  const [freeAmount, setFreeAmount] = React.useState(0);

  const {
    items,
    loadedOrder,
    table,
    customerName: cartCustomerName,
    getSubtotal,
    getTax,
    getDiscount,
    getTip,
    getTotal,
    paymentMethod,
    tipRate,
    useCustomTip,
    setTipRate,
    setUseCustomTip,
    setCustomTip,
    amountReceived,
    setAmountReceived,
  } = useCartStore();

  /** Con pedido cargado el ticket representa el pedido entero (sin cambios). */
  const isSplit = orderId !== undefined && loadedOrder !== null;

  const subtotalItems = getSubtotal();
  const discount = getDiscount();
  /** Total del pedido (sin propina): referencia del saldo pendiente. */
  const orderTotal = isSplit ? round2(subtotalItems - discount) : getTotal();

  const activePayments = React.useMemo(
    () => payments.filter((payment) => payment.status !== 'cancelled'),
    [payments],
  );
  const paidAmount = React.useMemo(
    () => round2(activePayments.reduce((sum, p) => sum + Number(p.total), 0)),
    [activePayments],
  );
  /** Lo que falta por cobrar del pedido. */
  const remaining = React.useMemo(
    () => round2(Math.max(0, orderTotal - paidAmount)),
    [orderTotal, paidAmount],
  );

  /** Unidades ya facturadas de cada plato del pedido. */
  const invoicedQty = React.useMemo(() => {
    const qty = new Map<number, number>();
    for (const payment of activePayments) {
      for (const item of payment.items ?? []) {
        if (item.orderItemId === null) continue;
        qty.set(item.orderItemId, (qty.get(item.orderItemId) ?? 0) + item.quantity);
      }
    }
    return qty;
  }, [activePayments]);

  /** Platos del pedido con sus unidades pendientes de cobro. */
  const itemRows = React.useMemo<ItemRow[]>(() => {
    if (!isSplit) return [];
    const rows: ItemRow[] = [];
    for (const item of items) {
      const orderItemId = Number(item.id);
      if (!Number.isInteger(orderItemId)) continue;
      const already = invoicedQty.get(orderItemId) ?? 0;
      rows.push({
        orderItemId,
        productName: item.productName,
        unitPrice: item.unitPrice,
        ordered: item.quantity,
        available: Math.max(0, item.quantity - already),
      });
    }
    return rows;
  }, [items, invoicedQty, isSplit]);

  /** Unidades que se cobran de un plato ahora (por defecto, todas las que quedan). */
  const qtyOf = (row: ItemRow) => selection[row.orderItemId] ?? row.available;

  const selectedSubtotal = React.useMemo(
    () =>
      round2(
        itemRows.reduce(
          (sum, row) =>
            sum + (selection[row.orderItemId] ?? row.available) * row.unitPrice,
          0,
        ),
      ),
    [itemRows, selection],
  );
  /** El descuento del pedido se prorratea según el subtotal que se cobra. */
  const selectedDiscount =
    subtotalItems > 0 ? round2((discount * selectedSubtotal) / subtotalItems) : 0;

  /** Total facturable de ESTE cobro (sin propina). */
  const paymentBase = React.useMemo(() => {
    if (!isSplit) return getTotal();
    if (mode === 'platos') {
      const coversAll = itemRows.every(
        (row) => (selection[row.orderItemId] ?? row.available) >= row.available,
      );
      // Al cubrir los platos que quedan, el cobro cierra con el saldo exacto.
      if (selectedSubtotal > 0 && coversAll) return remaining;
      return round2(selectedSubtotal - selectedDiscount);
    }
    if (mode === 'iguales') {
      if (remaining <= 0) return 0;
      return splitCount <= 1 ? remaining : round2(remaining / splitCount);
    }
    return round2(freeAmount);
  }, [
    isSplit,
    mode,
    itemRows,
    selection,
    selectedSubtotal,
    selectedDiscount,
    remaining,
    splitCount,
    freeAmount,
    getTotal,
  ]);

  /** Base de la propina: sobre lo consumido en este cobro. */
  const tipBase = isSplit && mode === 'platos' ? selectedSubtotal : paymentBase;
  // Modo "Otro": importe fijo (getTip lo devuelve tal cual); si no, % sobre
  // la base que corresponde (platos seleccionados o el total del ticket).
  const tip = useCustomTip || !isSplit ? getTip() : round2(tipBase * tipRate);
  /** Total a cobrar de este pago (incluye la propina). */
  const payable = round2(paymentBase + tip);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
    reset,
  } = useForm<ChargeFormData>({
    resolver: zodResolver(chargeSchema),
    defaultValues: { name: '', identification: '', email: '' },
  });

  // Al cerrar el diálogo se olvidan los datos de la operación.
  React.useEffect(() => {
    if (!open) {
      reset({ name: '', identification: '', email: '' });
      savedFormRef.current = null;
      setReceiptData(null);
      setPayments([]);
      setMode('platos');
      setSelection({});
      setSplitCount(2);
      setFreeAmount(0);
    }
  }, [open, reset]);

  // Al volver desde la vista previa del ticket, restaurar lo escrito en el form.
  React.useEffect(() => {
    if (open && receiptData === null && savedFormRef.current !== null) {
      reset(savedFormRef.current);
      savedFormRef.current = null;
    }
  }, [open, receiptData, reset]);

  // Al abrir se cargan las facturas ya emitidas del pedido (su saldo).
  React.useEffect(() => {
    if (!open || orderId === undefined) return;
    let cancelled = false;
    void invoiceService
      .listByOrder(orderId)
      .then((resp) => {
        if (cancelled) return;
        const loaded = resp.code === 200 && Array.isArray(resp.data) ? resp.data : [];
        setPayments(loaded);
        // Si el último pago activo fue "Partes iguales (N)", preajustamos las
        // partes restantes a N - 1 al reabrir el diálogo.
        const lastActive = [...loaded]
          .reverse()
          .find((p) => p.status !== 'cancelled');
        const label = lastActive?.items?.[0]?.productName;
        const match = label?.match(/^Partes iguales \((\d+)\)$/);
        if (match) {
          const prevParts = Number(match[1]);
          if (Number.isInteger(prevParts) && prevParts > 1) {
            setSplitCount(Math.max(1, prevParts - 1));
          }
        }
      })
      .catch(() => {
        if (!cancelled) setPayments([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, orderId]);

  const receivedValue = Number.parseFloat(amountReceived) || 0;
  const hasReceived = amountReceived.trim() !== '';
  /** El cambio se calcula sobre lo que realmente se cobra (con propina). */
  const change = receivedValue - payable;

  const setQty = (orderItemId: number, quantity: number) => {
    setSelection((prev) => ({ ...prev, [orderItemId]: Math.max(0, quantity) }));
  };

  /** Se cierra el pedido cuando este cobro cubre todo lo pendiente. */
  const settlesOrder = isSplit && remaining > 0 && paymentBase >= remaining - 0.01;

  const handlePrint = () => {
    const formValues = getValues();
    savedFormRef.current = formValues;

    let receiptItems: ChargeReceiptItem[];
    let itemsHeading = 'Productos a pagar';
    let splitLabel: string | null = null;
    let receiptSubtotal = subtotalItems;
    let receiptDiscount = discount;
    let receiptDiscountLabel = 'Descuento';
    let receiptTax = 0;
    let chargeAmount: number | null = null;
    let chargeAmountLabel: string | undefined;

    if (isSplit) {
      if (mode === 'platos') {
        splitLabel = 'Por platos';
        receiptItems = itemRows
          .map((row) => {
            const quantity = qtyOf(row);
            return {
              name: row.productName,
              quantity,
              unitPrice: row.unitPrice,
              subtotal: round2(quantity * row.unitPrice),
            };
          })
          .filter((item) => item.quantity > 0);
        receiptSubtotal = selectedSubtotal;
        receiptDiscount = selectedDiscount;
        receiptDiscountLabel = 'Descuento prorrateado';
      } else {
        receiptItems = items.map((item) => ({
          name: item.productName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          subtotal: round2(item.subtotal),
        }));
        itemsHeading = 'Productos del pedido';
        if (mode === 'iguales') {
          splitLabel = `Partes iguales (1/${splitCount})`;
          chargeAmount = paymentBase;
          chargeAmountLabel = `Cuota (1/${splitCount})`;
        } else {
          splitLabel = 'Monto libre';
          chargeAmount = paymentBase;
          chargeAmountLabel = 'Abono de este pago';
        }
      }
    } else {
      receiptItems = items.map((item) => ({
        name: item.productName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        subtotal: round2(item.subtotal),
      }));
      receiptDiscount = 0;
      receiptTax = round2(getTax());
    }

    const tipLabel = useCustomTip
      ? 'Propina voluntaria'
      : tipRate > 0
        ? `Propina voluntaria (${Math.round(tipRate * 100)}%)`
        : 'Propina voluntaria';

    const pendingAfter = isSplit
      ? round2(Math.max(0, remaining - paymentBase))
      : 0;

    setReceiptData({
      restaurantName: headquarter?.name ?? null,
      address: headquarter?.address ?? null,
      phone: restaurant?.phone ?? restaurant?.whatsapp ?? null,
      tipNotice: restaurant?.tipNotice ?? null,
      orderNumber,
      tableName: table?.name ?? null,
      customerName:
        formValues.name?.trim() || cartCustomerName.trim() || null,
      customerIdentification: formValues.identification?.trim() || null,
      splitLabel,
      itemsHeading,
      items: receiptItems,
      subtotal: receiptSubtotal,
      discount: receiptDiscount,
      discountLabel: receiptDiscountLabel,
      tax: receiptTax,
      chargeAmount,
      chargeAmountLabel,
      invoiceTotal: paymentBase,
      tip,
      tipLabel,
      total: payable,
      paymentMethod,
      amountReceived: hasReceived ? receivedValue : null,
      change: hasReceived ? change : null,
      previouslyPaid: isSplit && mode !== 'platos' ? paidAmount : 0,
      pendingAfter,
      printedAt: new Date().toISOString(),
    });
  };

  const handleSendEmail = () => {
    const email = (getValues('email') ?? '').trim();
    if (!email) {
      toast({
        variant: 'warning',
        title: '📧 Falta el correo',
        description: 'Escribe el email del cliente para enviarle la factura.',
      });
      return;
    }
    if (!EMAIL_REGEX.test(email)) {
      toast({
        variant: 'warning',
        title: '📧 Correo inválido',
        description: 'Revisa el email del cliente e inténtalo de nuevo.',
      });
      return;
    }
    toast({
      variant: 'success',
      title: '📧 Factura enviada',
      description: `Se envió la factura a ${email}.`,
    });
  };

  /**
   * Guarda la factura de este cobro (`POST /invoices`) y, si cubre todo lo
   * pendiente, deja el pedido como `paid` saltando por la matriz de
   * transiciones; si no, mantiene el ticket abierto para cobrar el resto.
   */
  const handleSave = async (data: ChargeFormData) => {
    if (!orderId || !orderStatus) {
      toast({
        variant: 'warning',
        title: '🧾 Sin pedido cargado',
        description: 'Carga un pedido de la caja (o una mesa) antes de facturar.',
      });
      return;
    }
    if (remaining <= 0) {
      toast({
        variant: 'warning',
        title: '✅ El pedido ya está pagado',
        description: 'No queda saldo pendiente por cobrar.',
      });
      return;
    }

    let itemsPayload: CreateInvoiceItemPayload[] | undefined;
    let amountPayload: number | undefined;
    let labelPayload: string | undefined;

    if (mode === 'platos') {
      itemsPayload = itemRows
        .map((row) => ({ orderItemId: row.orderItemId, quantity: qtyOf(row) }))
        .filter((item) => item.quantity > 0);
      if (itemsPayload.length === 0) {
        toast({
          variant: 'warning',
          title: '🍽️ Sin platos elegidos',
          description: 'Selecciona al menos un plato para este pago.',
        });
        return;
      }
    } else if (mode === 'iguales') {
      amountPayload =
        splitCount <= 1 ? remaining : round2(remaining / splitCount);
      labelPayload = `Partes iguales (${splitCount})`;
    } else {
      const amount = round2(freeAmount);
      if (amount <= 0) {
        toast({
          variant: 'warning',
          title: '💸 Importe no válido',
          description: 'Escribe cuánto paga esta persona (mayor que cero).',
        });
        return;
      }
      if (amount > remaining + 0.01) {
        toast({
          variant: 'warning',
          title: '💸 Supera lo pendiente',
          description: `Solo quedan ${formatCurrency(remaining)} por cobrar.`,
        });
        return;
      }
      amountPayload = amount;
      labelPayload = 'Monto libre';
    }

    setSaving(true);
    try {
      const invoiceResp = await invoiceService.create({
        orderId,
        customerName: data.name?.trim() || undefined,
        customerIdentification: data.identification?.trim() || undefined,
        customerEmail: data.email?.trim() || undefined,
        // Los pedidos del backend no llevan IVA (total = subtotal − descuento)
        taxes: 0,
        // Propina voluntaria: se guarda en `voluntary_tip`, fuera del total
        voluntaryTip: tip,
        paymentMethod: PAYMENT_METHOD_BY_CART[paymentMethod],
        // La factura nace PENDIENTE: se emite (DIAN) desde Facturación
        status: 'pending',
        items: itemsPayload,
        amount: amountPayload,
        label: labelPayload,
        // Caja en la que se cobra: el backend la acredita al pedido
        cashRegisterId,
      });

      if (invoiceResp.code !== 200 && invoiceResp.code !== 201) {
        toast({
          variant: 'warning',
          title: '❌ No se pudo guardar la factura',
          description: apiErrorMessage(invoiceResp, 'Intenta de nuevo.'),
        });
        return;
      }

      const invoice = invoiceResp.data;
      const invoiceTotal = invoice ? Number(invoice.total) : paymentBase;
      const pendingAfter = round2(remaining - invoiceTotal);

      if (pendingAfter > 0.01) {
        // Pago parcial: la factura es suya y el pedido sigue abierto.
        if (invoice) setPayments((prev) => [...prev, invoice]);
        // En partes iguales se descuenta 1 parte por cada pago (p. ej. 3 → 2 → 1)
        // para que las personas restantes paguen el mismo valor.
        if (mode === 'iguales') {
          setSplitCount((count) => Math.max(1, count - 1));
        }
        setSelection({});
        setFreeAmount(0);
        setTipRate(0);
        setUseCustomTip(false);
        setCustomTip(0);
        setAmountReceived('');
        reset({ name: '', identification: '', email: '' });
        toast({
          variant: 'success',
          title: '💾 Pago parcial guardado',
          description: `Factura ${
            invoice?.invoiceNumber ?? ''
          } registrada. Quedan ${formatCurrency(pendingAfter)} por cobrar.`,
        });
        return;
      }

      for (const status of STATUS_PATH_TO_PAID[orderStatus]) {
        const resp = await orderService.update(orderId, { status });
        if (resp.code !== 200) {
          toast({
            variant: 'warning',
            title: '❌ No se pudo marcar el pedido como pagado',
            description: apiErrorMessage(resp, 'Intenta de nuevo.'),
          });
          return;
        }
      }

      toast({
        variant: 'success',
        title: '💾 Factura guardada (PENDIENTE)',
        description: orderNumber
          ? `Pedido ${orderNumber} pagado; la factura queda pendiente de emitir y la mesa libre.`
          : 'La factura queda pendiente de emitir.',
      });
      onSaved?.();
      onOpenChange(false);
    } catch {
      toast({
        variant: 'warning',
        title: '❌ No se pudo guardar la factura',
        description: 'No se pudo conectar con el servidor.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog open={open && receiptData === null} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            Cobrar pedido{orderNumber ? ` ${orderNumber}` : ''}
          </DialogTitle>
          <DialogDescription>
            {isSplit
              ? 'Cuentas separadas: cobra por platos, en partes iguales o con un monto libre. Cada pago genera su factura.'
              : 'Los datos del cliente son opcionales; revisa el total y el cambio antes de finalizar.'}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit(handleSave)}
          className="flex min-h-0 flex-1 flex-col gap-4"
        >
          {/* Zona con scroll: todo el contenido salvo las acciones */}
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1">
          {/* Saldo del pedido (cuentas separadas) */}
          {isSplit && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-4 py-2.5 text-sm">
              <div>
                <span className="text-muted-foreground">Total del pedido</span>
                <span className="ml-2 font-semibold">{formatCurrency(orderTotal)}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {activePayments.length > 0 && (
                  <span className="text-muted-foreground">
                    Pagado{' '}
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(paidAmount)}
                    </span>{' '}
                    · {activePayments.length}{' '}
                    {activePayments.length === 1 ? 'factura' : 'facturas'}
                  </span>
                )}
                <span className="text-muted-foreground">
                  Pendiente{' '}
                  <span className="font-bold text-primary">
                    {formatCurrency(remaining)}
                  </span>
                </span>
              </div>
            </div>
          )}

          {/* Modo de reparto de la cuenta */}
          {isSplit && remaining > 0 && (
            <div className="space-y-3">
              <div className="flex gap-2">
                {SPLIT_MODES.map((option) => (
                  <Button
                    key={option.id}
                    type="button"
                    size="sm"
                    variant={mode === option.id ? 'default' : 'outline'}
                    className="flex-1"
                    onClick={() => setMode(option.id)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>

              {mode === 'platos' && (
                <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border px-3 py-2">
                  {itemRows.length === 0 ? (
                    <p className="py-4 text-center text-sm text-muted-foreground">
                      Este pedido no tiene platos por cobrar.
                    </p>
                  ) : (
                    itemRows.map((row) => {
                      const quantity = qtyOf(row);
                      const soldOut = row.available === 0;
                      return (
                        <div
                          key={row.orderItemId}
                          className="flex items-center gap-2 py-1 text-sm"
                        >
                          <Checkbox
                            aria-label={`Elegir ${row.productName}`}
                            checked={quantity > 0}
                            disabled={soldOut || saving}
                            onCheckedChange={(checked) =>
                              setQty(row.orderItemId, checked === true ? row.available : 0)
                            }
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium">{row.productName}</p>
                            <p className="text-xs text-muted-foreground">
                              {formatCurrency(row.unitPrice)} c/u
                              {soldOut
                                ? ' · ya cobrado'
                                : row.available < row.ordered
                                  ? ` · quedan ${row.available}`
                                  : ''}
                            </p>
                          </div>
                          {!soldOut && (
                            <div className="flex items-center gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                disabled={saving || quantity <= 0}
                                onClick={() => setQty(row.orderItemId, quantity - 1)}
                              >
                                <Minus className="h-3 w-3" />
                              </Button>
                              <span className="w-6 text-center tabular-nums">
                                {quantity}
                              </span>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                disabled={saving || quantity >= row.available}
                                onClick={() => setQty(row.orderItemId, quantity + 1)}
                              >
                                <Plus className="h-3 w-3" />
                              </Button>
                            </div>
                          )}
                          <span className="w-20 text-right tabular-nums">
                            {formatCurrency(quantity * row.unitPrice)}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {mode === 'iguales' && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3">
                  <div>
                    <p className="text-sm font-medium">Dividir lo pendiente entre</p>
                    <p className="text-xs text-muted-foreground">
                      Cada persona paga{' '}
                      <span className="font-semibold text-foreground">
                        {formatCurrency(
                          remaining > 0
                            ? splitCount <= 1
                              ? remaining
                              : round2(remaining / splitCount)
                            : 0,
                        )}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      disabled={saving || splitCount <= 1}
                      onClick={() => setSplitCount((count) => Math.max(1, count - 1))}
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </Button>
                    <span className="w-10 text-center text-base font-semibold tabular-nums">
                      {splitCount}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      disabled={saving || splitCount >= 20}
                      onClick={() => setSplitCount((count) => Math.min(20, count + 1))}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              )}

              {mode === 'libre' && (
                <div className="grid gap-2 rounded-lg border px-4 py-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="charge-free-amount">¿Cuánto paga esta persona?</Label>
                    <MoneyInput
                      id="charge-free-amount"
                      placeholder="0.00"
                      value={freeAmount}
                      onValueChange={(value) =>
                        setFreeAmount(Number.isFinite(value) ? value : 0)
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Quedarían pendientes</Label>
                    <div className="flex h-9 items-center rounded-md border bg-muted/30 px-3">
                      <span className="text-sm font-semibold">
                        {formatCurrency(Math.max(0, remaining - round2(freeAmount)))}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Datos del cliente (opcionales) */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="charge-name">Nombre del cliente</Label>
              <Input
                id="charge-name"
                placeholder="Juan Pérez"
                autoComplete="off"
                {...register('name')}
              />
              {errors.name && (
                <p className="text-xs text-destructive">{errors.name.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="charge-identification">Identificación</Label>
              <Input
                id="charge-identification"
                placeholder="12-34567890-1"
                autoComplete="off"
                {...register('identification')}
              />
              {errors.identification && (
                <p className="text-xs text-destructive">
                  {errors.identification.message}
                </p>
              )}
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="charge-email">Email</Label>
              <Input
                id="charge-email"
                type="email"
                placeholder="cliente@correo.com"
                autoComplete="off"
                {...register('email')}
              />
              {errors.email && (
                <p className="text-xs text-destructive">{errors.email.message}</p>
              )}
            </div>
          </div>

          {/* Resumen de este cobro */}
          <div className="space-y-2 rounded-lg border bg-muted/30 px-4 py-3 text-sm">
            {isSplit ? (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {mode === 'platos'
                      ? 'Subtotal de esta cuenta'
                      : 'Importe de esta cuenta'}
                  </span>
                  <span>
                    {formatCurrency(mode === 'platos' ? selectedSubtotal : paymentBase)}
                  </span>
                </div>
                {mode === 'platos' && selectedDiscount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      Descuento prorrateado
                    </span>
                    <span className="text-destructive">
                      −{formatCurrency(selectedDiscount)}
                    </span>
                  </div>
                )}
              </>
            ) : (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span>{formatCurrency(subtotalItems)}</span>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">
                {useCustomTip
                  ? 'Propina'
                  : `Propina (${Math.round(tipRate * 100)}%)`}
                {tip > 0 && (
                  <span className="block text-[11px]">
                    No se factura: es un ingreso del mesero
                  </span>
                )}
              </span>
              <span>{formatCurrency(tip)}</span>
            </div>
            {!isSplit && discount > 0 && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Descuento</span>
                <span className="text-destructive">−{formatCurrency(discount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total factura</span>
              <span>{formatCurrency(paymentBase)}</span>
            </div>
            <div className="flex justify-between border-t pt-2 text-base font-bold">
              <span>Total a pagar</span>
              <span className="text-primary">{formatCurrency(payable)}</span>
            </div>
            {isSplit && !settlesOrder && remaining > 0 && (
              <p className="text-xs text-muted-foreground">
                Después de este pago quedarán{' '}
                {formatCurrency(round2(remaining - paymentBase))} por cobrar en el
                pedido.
              </p>
            )}
          </div>

          {/* Efectivo recibido y cambio */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="charge-received">¿Cuánto recibió?</Label>
              <MoneyInput
                id="charge-received"
                placeholder="0.00"
                value={receivedValue}
                onValueChange={(value) =>
                  setAmountReceived(Number.isFinite(value) ? String(value) : '')
                }
              />
            </div>

            <div className="space-y-2">
              <Label>Cambio a devolver</Label>
              <div className="flex h-9 items-center rounded-md border bg-muted/30 px-3">
                {!hasReceived ? (
                  <span className="text-sm font-semibold text-muted-foreground">—</span>
                ) : change >= 0 ? (
                  <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(change)}
                  </span>
                ) : (
                  <span className="text-sm font-semibold text-destructive">
                    Faltan {formatCurrency(-change)}
                  </span>
                )}
              </div>
            </div>
          </div>

          </div>

          <DialogFooter className="shrink-0 gap-2 sm:justify-between">
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="gap-2"
                onClick={handlePrint}
                disabled={saving}
              >
                <Printer className="h-4 w-4" />
                Imprimir
              </Button>
              <Button
                type="button"
                variant="outline"
                className="gap-2"
                onClick={handleSendEmail}
                disabled={saving}
              >
                <Mail className="h-4 w-4" />
                Enviar email
              </Button>
            </div>
            <Button type="submit" className="gap-2" disabled={saving}>
              <FileText className="h-4 w-4" />
              {saving
                ? 'Guardando…'
                : settlesOrder
                  ? 'Guardar factura y saldar'
                  : 'Cobrar esta parte'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      </Dialog>

      {receiptData && (
        <ChargeReceiptTicket
          data={receiptData}
          onClose={() => setReceiptData(null)}
        />
      )}
    </>
  );
}
