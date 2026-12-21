import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCurrency } from '@/utils';
import type {
  ApiInvoice,
  CashSessionSummary,
  InvoicePaymentMethod,
  Order,
} from '@/types';

interface CashierFooterProps {
  /** Pedidos aún por cobrar (pendiente → entregado) de la sede. */
  pendingOrders: Order[];
  /** Resumen de la sesión abierta (ventas, gastos, esperado… por sesión). */
  summary: CashSessionSummary | null;
  /** Facturas cobradas en la sesión abierta (para desglose por método de pago). */
  sessionInvoices: ApiInvoice[];
}

/** Etiquetas en español de `invoices.payment_method` (mismo mapeo del cobro). */
const METHOD_LABELS: Record<InvoicePaymentMethod, string> = {
  Cash: 'Efectivo',
  Card: 'Tarjeta',
  Transfer: 'QR',
};

/**
 * Footer de Caja: lo que falta por cobrar, lo cobrado en la sesión abierta
 * y el total en caja.
 *
 * Todos los montos son de la **sesión actual** (`GET /cash-registers/current`),
 * no del día calendario: si se cierra y vuelve a abrir la caja, el contador
 * arranca desde cero. El total en caja usa el `expected` del backend
 * (apertura + entradas − salidas), así que retiros y gastos sí se reflejan.
 * Los pedidos por cobrar salen del listado activo de la página.
 *
 * En móvil la info completa no cabe sin tapar la lista: barra compacta con
 * "Por cobrar" + "Total en caja" y un botón que despliega el desglose. En
 * escritorio el desglose siempre está visible.
 */
export function CashierFooter({
  pendingOrders,
  summary,
  sessionInvoices,
}: CashierFooterProps) {
  const [open, setOpen] = useState(false);

  const pendingTotal = pendingOrders.reduce((sum, order) => sum + order.total, 0);
  const totalInCaja = summary?.expected ?? 0;

  /** Facturas no canceladas de la sesión. */
  const active = sessionInvoices.filter(
    (invoice) => invoice.status !== 'cancelled',
  );

  let paidTotal = 0;
  let tips = 0;
  let tipsCount = 0;
  const byMethod: Record<InvoicePaymentMethod, { count: number; total: number }> = {
    Cash: { count: 0, total: 0 },
    Card: { count: 0, total: 0 },
    Transfer: { count: 0, total: 0 },
  };

  for (const invoice of active) {
    const total = Number(invoice.total);
    const tip = Number(invoice.voluntaryTip ?? 0);
    paidTotal += total;
    tips += tip;
    if (tip > 0) tipsCount += 1;
    const method = invoice.paymentMethod as InvoicePaymentMethod | null;
    if (method && method in byMethod) {
      const slot = byMethod[method];
      slot.count += 1;
      slot.total += total;
    }
  }

  return (
    <div className="border-t bg-card py-2.5 pr-24 pl-4 lg:py-4 lg:pr-6 lg:pl-6">
      {/* Barra compacta (solo < lg): lo esencial + botón del desglose */}
      <div className="flex items-center justify-between gap-3 lg:hidden">
        <div className="flex min-w-0 gap-5">
          <div className="min-w-0">
            <p className="text-[10px] font-medium uppercase text-muted-foreground">
              Por Cobrar
            </p>
            <p className="truncate text-sm font-bold tabular-nums">
              {formatCurrency(pendingTotal)}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-medium uppercase text-muted-foreground">
              Total en Caja
            </p>
            <p className="truncate text-base font-bold text-primary tabular-nums">
              {formatCurrency(totalInCaja)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex shrink-0 items-center gap-1 rounded-md border bg-background px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          {open ? 'Ocultar' : 'Desglose'}
          <ChevronDown
            className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')}
          />
        </button>
      </div>

      {/* Desglose: siempre visible en escritorio; en móvil solo abierto */}
      <div
        className={cn(
          'flex-wrap gap-x-5 gap-y-2 pt-3 lg:flex lg:items-center lg:justify-between lg:gap-x-8 lg:gap-y-4 lg:pt-0',
          open ? 'flex' : 'hidden',
        )}
      >
        <div className="flex flex-wrap gap-x-5 gap-y-2 lg:gap-x-6 lg:gap-y-3">
          {/* Lo que aún falta de cobrar (en móvil ya está en la barra) */}
          <div className="hidden lg:block">
            <p className="text-[11px] font-medium uppercase text-muted-foreground">
              Por Cobrar
            </p>
            <p className="text-xs text-muted-foreground">
              {pendingOrders.length} pedido{pendingOrders.length === 1 ? '' : 's'}
            </p>
            <p className="text-base font-bold tabular-nums">
              {formatCurrency(pendingTotal)}
            </p>
          </div>

          {/* Facturado en la sesión */}
          <div>
            <p className="text-[10px] font-medium uppercase text-muted-foreground lg:text-[11px]">
              Cobrado Hoy
            </p>
            <p className="text-[10px] text-muted-foreground lg:text-xs">
              {active.length} factura{active.length === 1 ? '' : 's'}
            </p>
            <p className="text-sm font-bold tabular-nums lg:text-base">
              {formatCurrency(paidTotal)}
            </p>
          </div>

          {/* Desglose por método de pago */}
          {(Object.keys(METHOD_LABELS) as InvoicePaymentMethod[]).map((method) => (
            <div key={method}>
              <p className="text-[10px] font-medium uppercase text-muted-foreground lg:text-[11px]">
                {METHOD_LABELS[method]}
              </p>
              <p className="text-[10px] text-muted-foreground lg:text-xs">
                {byMethod[method].count} cobro{byMethod[method].count === 1 ? '' : 's'}
              </p>
              <p className="text-sm font-bold tabular-nums lg:text-base">
                {formatCurrency(byMethod[method].total)}
              </p>
            </div>
          ))}

          {/* Propinas voluntarias */}
          <div>
            <p className="text-[10px] font-medium uppercase text-muted-foreground lg:text-[11px]">
              Propinas
            </p>
            <p className="text-[10px] text-muted-foreground lg:text-xs">
              {tipsCount} factura{tipsCount === 1 ? '' : 's'}
            </p>
            <p className="text-sm font-bold tabular-nums lg:text-base">
              {formatCurrency(tips)}
            </p>
          </div>
        </div>

        {/* Total en caja: escritorio a la derecha; en móvil en la barra.
            `ml-auto` lo mantiene a la derecha aunque se envuelva. */}
        <div className="ml-auto hidden text-right lg:block">
          <p className="text-[11px] font-medium uppercase text-muted-foreground">
            Total en Caja
          </p>
          <p className="text-xs text-muted-foreground">
            Sesión {summary ? 'abierta' : 'cerrada'}
          </p>
          <p className="text-xl font-bold text-primary tabular-nums">
            {formatCurrency(totalInCaja)}
          </p>
        </div>
      </div>
    </div>
  );
}
