import * as React from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import { formatCurrency } from '@/utils';
import type { PaymentMethod } from '@/types';

export type ReceiptPaperWidth = '80' | '58';

export interface ChargeReceiptItem {
  name: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface ChargeReceiptData {
  restaurantName?: string | null;
  address?: string | null;
  phone?: string | null;
  tipNotice?: string | null;
  orderNumber?: string;
  tableName?: string | null;
  customerName?: string | null;
  customerIdentification?: string | null;
  /** Etiqueta de cuenta separada (ej. "Por platos", "Partes iguales (1/2)"). */
  splitLabel?: string | null;
  /** Título de la lista de ítems (ej. "Productos a pagar"). */
  itemsHeading?: string;
  items: ChargeReceiptItem[];
  subtotal: number;
  discount?: number;
  discountLabel?: string;
  tax?: number;
  /** Cuando es cuota/abono parcial, el importe base que se cobra ahora. */
  chargeAmount?: number | null;
  chargeAmountLabel?: string;
  /** Total del consumo/factura de este cobro (sin propina). */
  invoiceTotal: number;
  tip: number;
  tipLabel: string;
  /** Total final a pagar (factura + propina). */
  total: number;
  /** Opcional: se omite en la pre-cuenta impresa desde la cabecera del ticket. */
  paymentMethod?: PaymentMethod | null;
  amountReceived?: number | null;
  change?: number | null;
  previouslyPaid?: number;
  pendingAfter?: number;
  printedAt: string;
}

interface ChargeReceiptTicketProps {
  data: ChargeReceiptData;
  onClose: () => void;
}

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  qr: 'Transferencia / QR',
};

function fmtDateTime(value: string): string {
  return new Date(value).toLocaleString('es-CO', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

/**
 * Vista previa + impresión en **ticket térmico continuo** (80 mm / 58 mm)
 * para el botón "Imprimir" del cobro en Caja.
 *
 * Se renderiza en un portal sobre `document.body` y marca el `body` con
 * `printing-charge-receipt` para que `@media print` oculte el resto de la
 * app y saque únicamente la tirilla vertical para impresora ticketera.
 */
export function ChargeReceiptTicket({
  data,
  onClose,
}: ChargeReceiptTicketProps) {
  const [paperWidth, setPaperWidth] = React.useState<ReceiptPaperWidth>('80');

  React.useEffect(() => {
    document.body.classList.add('printing-charge-receipt');
    return () => {
      document.body.classList.remove('printing-charge-receipt');
    };
  }, []);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handlePrint = () => {
    window.print();
  };

  const hasDiscount = (data.discount ?? 0) > 0;
  const hasTax = (data.tax ?? 0) > 0;
  const hasPreviouslyPaid = (data.previouslyPaid ?? 0) > 0;
  const hasPendingAfter = (data.pendingAfter ?? 0) > 0.01;
  const hasReceived =
    data.amountReceived !== null && data.amountReceived !== undefined;
  const hasPaymentMethod = Boolean(data.paymentMethod);
  const showPaymentSection = hasPaymentMethod || hasReceived || hasPendingAfter;
  const change = data.change ?? 0;

  return createPortal(
    <div
      className="charge-receipt-overlay fixed inset-0 z-50 flex flex-col items-center overflow-y-auto bg-black/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Vista previa de ticket de cobro"
    >
      {/* Controles solo en pantalla */}
      <div className="mb-4 flex w-full max-w-sm flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-2.5 shadow-md print:hidden">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={onClose}
        >
          <ArrowLeft className="h-4 w-4" />
          Volver
        </Button>

        <div className="flex items-center gap-1 rounded-md border p-0.5">
          {(['80', '58'] as const).map((width) => (
            <button
              key={width}
              type="button"
              onClick={() => setPaperWidth(width)}
              className={cn(
                'rounded px-2 py-1 text-xs font-medium transition-colors',
                paperWidth === width
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {width} mm
            </button>
          ))}
        </div>

        <Button
          type="button"
          size="sm"
          className="gap-1.5"
          onClick={handlePrint}
        >
          <Printer className="h-4 w-4" />
          Imprimir
        </Button>
      </div>

      {/* Tirilla de ticket térmico */}
      <article
        data-width={paperWidth}
        className={cn(
          'charge-receipt w-full rounded border border-dashed border-black/30 bg-white font-mono leading-snug text-black shadow-lg',
          paperWidth === '58'
            ? 'max-w-[58mm] px-2.5 py-3 text-[10px]'
            : 'max-w-[80mm] px-3.5 py-4 text-[11px]',
        )}
      >
        {/* Encabezado del negocio */}
        <header className="border-b border-dashed border-black/50 pb-2 text-center">
          <p className="text-sm font-bold uppercase tracking-wide">
            {data.restaurantName || 'RestoBar Manager'}
          </p>
          {data.address && (
            <p className="mt-0.5 text-[10px]">{data.address}</p>
          )}
          {data.phone && (
            <p className="text-[10px]">Tel: {data.phone}</p>
          )}
          <p className="mt-1.5 text-[10px] font-bold uppercase tracking-wider">
            Comprobante de cobro
          </p>
        </header>

        {/* Datos del pedido y cliente */}
        <section className="space-y-0.5 border-b border-dashed border-black/50 py-2 text-[10px]">
          {data.orderNumber && (
            <p className="flex justify-between gap-2">
              <span>Pedido</span>
              <span className="font-bold">{data.orderNumber}</span>
            </p>
          )}
          {data.tableName && (
            <p className="flex justify-between gap-2">
              <span>Mesa</span>
              <span className="font-bold">{data.tableName}</span>
            </p>
          )}
          <p className="flex justify-between gap-2">
            <span>Fecha</span>
            <span className="tabular-nums">{fmtDateTime(data.printedAt)}</span>
          </p>
          {data.customerName && (
            <p className="flex justify-between gap-2">
              <span>Cliente</span>
              <span className="truncate text-right font-medium">
                {data.customerName}
              </span>
            </p>
          )}
          {data.customerIdentification && (
            <p className="flex justify-between gap-2">
              <span>ID</span>
              <span className="tabular-nums">{data.customerIdentification}</span>
            </p>
          )}
          {data.splitLabel && (
            <p className="flex justify-between gap-2">
              <span>Cuenta</span>
              <span className="text-right font-medium">{data.splitLabel}</span>
            </p>
          )}
        </section>

        {/* Listado de productos */}
        <section className="border-b border-dashed border-black/50 py-2">
          <p className="mb-1 text-[10px] font-bold uppercase">
            {data.itemsHeading ?? 'Productos a pagar'}
          </p>
          <div className="mb-1 flex justify-between gap-1 border-b border-dotted border-black/40 pb-0.5 text-[9px] font-bold uppercase">
            <span className="w-7 shrink-0">Cant</span>
            <span className="flex-1">Descripción</span>
            <span className="shrink-0 text-right">Valor</span>
          </div>

          {data.items.length === 0 ? (
            <p className="py-1 text-center text-[10px]">
              Sin productos seleccionados
            </p>
          ) : (
            <ul className="space-y-1.5">
              {data.items.map((item, index) => (
                <li key={`${item.name}-${index}`}>
                  <div className="flex items-start justify-between gap-1">
                    <span className="w-7 shrink-0 font-bold tabular-nums">
                      {item.quantity}x
                    </span>
                    <span className="min-w-0 flex-1 break-words">
                      {item.name}
                    </span>
                    <span className="shrink-0 text-right font-medium tabular-nums">
                      {formatCurrency(item.subtotal)}
                    </span>
                  </div>
                  {item.quantity > 1 && (
                    <p className="pl-7 text-[9px] tabular-nums opacity-80">
                      ({formatCurrency(item.unitPrice)} c/u)
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Desglose y totales */}
        <section className="space-y-1 border-b border-dashed border-black/50 py-2">
          <p className="flex justify-between gap-2">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatCurrency(data.subtotal)}</span>
          </p>

          {hasDiscount && (
            <p className="flex justify-between gap-2">
              <span>{data.discountLabel ?? 'Descuento'}</span>
              <span className="tabular-nums">
                -{formatCurrency(data.discount ?? 0)}
              </span>
            </p>
          )}

          {hasTax && (
            <p className="flex justify-between gap-2">
              <span>Impuestos</span>
              <span className="tabular-nums">{formatCurrency(data.tax ?? 0)}</span>
            </p>
          )}

          {hasPreviouslyPaid && (
            <p className="flex justify-between gap-2 text-[10px]">
              <span>Pagado anteriormente</span>
              <span className="tabular-nums">
                -{formatCurrency(data.previouslyPaid ?? 0)}
              </span>
            </p>
          )}

          {data.chargeAmount !== null && data.chargeAmount !== undefined && (
            <p className="flex justify-between gap-2 font-medium">
              <span>{data.chargeAmountLabel ?? 'Valor de este pago'}</span>
              <span className="tabular-nums">
                {formatCurrency(data.chargeAmount)}
              </span>
            </p>
          )}

          <p className="flex justify-between gap-2 border-t border-dotted border-black/40 pt-1">
            <span>Total consumo</span>
            <span className="tabular-nums">
              {formatCurrency(data.invoiceTotal)}
            </span>
          </p>

          <p className="flex justify-between gap-2">
            <span>{data.tipLabel}</span>
            <span className="tabular-nums">{formatCurrency(data.tip)}</span>
          </p>

          <div className="mt-1.5 flex items-baseline justify-between gap-2 border-t-2 border-black pt-1.5 text-sm font-bold">
            <span>TOTAL</span>
            <span className="tabular-nums">{formatCurrency(data.total)}</span>
          </div>
        </section>

        {/* Pago, recibido y cambio */}
        {showPaymentSection && (
          <section className="space-y-0.5 border-b border-dashed border-black/50 py-2 text-[10px]">
            {data.paymentMethod && (
              <p className="flex justify-between gap-2">
                <span>Método de pago</span>
                <span className="font-medium">
                  {PAYMENT_METHOD_LABELS[data.paymentMethod]}
                </span>
              </p>
            )}

            {hasReceived && (
              <>
                <p className="flex justify-between gap-2">
                  <span>Recibido</span>
                  <span className="tabular-nums">
                    {formatCurrency(data.amountReceived ?? 0)}
                  </span>
                </p>
                <p className="flex justify-between gap-2 font-bold">
                  <span>{change >= 0 ? 'Cambio' : 'Faltante'}</span>
                  <span className="tabular-nums">
                    {formatCurrency(Math.abs(change))}
                  </span>
                </p>
              </>
            )}

            {hasPendingAfter && (
              <p
                className={cn(
                  'flex justify-between gap-2 font-bold',
                  (hasPaymentMethod || hasReceived) &&
                    'mt-1 border-t border-dotted border-black/40 pt-1',
                )}
              >
                <span>Saldo pendiente</span>
                <span className="tabular-nums">
                  {formatCurrency(data.pendingAfter ?? 0)}
                </span>
              </p>
            )}
          </section>
        )}

        {/* Pie del ticket */}
        <footer className="space-y-1 pt-2 text-center text-[9px]">
          {data.tip > 0 && (
            <p className="leading-tight">
              {data.tipNotice ||
                'La propina es voluntaria y no hace parte de la factura.'}
            </p>
          )}
          <p className="font-bold uppercase">¡Gracias por su visita!</p>
          <p className="opacity-75">
            Documento de control interno · no válido como factura electrónica
          </p>
        </footer>
      </article>
    </div>,
    document.body,
  );
}
