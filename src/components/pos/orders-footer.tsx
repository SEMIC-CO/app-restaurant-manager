import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCurrency } from '@/utils';
import type { Order, OrderType } from '@/types';
import { ORDER_TYPE_LABELS, ORDER_TYPE_OPTIONS } from './order-labels';

interface OrdersFooterProps {
  /** Pedidos del día: la página ya los trae cargados de la API. */
  orders: Order[];
}

/**
 * Footer de Pedidos: sumatoria por tipo de pedido (Mesa / Para Llevar /
 * Domicilio) más el total vendido del día.
 *
 * Los pedidos cancelados no cuentan ni suman (no son venta), igual que en
 * Reportes. El desglose se calcula sobre TODOS los pedidos del día, no sobre
 * la lista filtrada, para que el resumen no cambie al buscar o filtrar.
 *
 * En móvil la info completa no cabe sin tapar la lista: se muestra una barra
 * compacta con el total y un botón que despliega/oculta el desglose. En
 * escritorio el desglose siempre está visible.
 */
export function OrdersFooter({ orders }: OrdersFooterProps) {
  const [open, setOpen] = useState(false);

  const active = orders.filter((order) => order.status !== 'cancelled');

  const byType: Record<OrderType, { count: number; total: number }> = {
    mesa: { count: 0, total: 0 },
    'para-llevar': { count: 0, total: 0 },
    domicilio: { count: 0, total: 0 },
  };

  let totalCount = 0;
  let grandTotal = 0;
  for (const order of active) {
    const slot = byType[order.type];
    slot.count += 1;
    slot.total += order.total;
    totalCount += 1;
    grandTotal += order.total;
  }

  return (
    <div className="border-t bg-card px-4 py-2.5 lg:px-6 lg:py-4">
      {/* Barra compacta (solo < lg): total a la vista + botón del desglose */}
      <div className="flex items-center justify-between gap-3 lg:hidden">
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase text-muted-foreground">
            Total Vendido
          </p>
          <p className="truncate text-base font-bold text-primary tabular-nums">
            {formatCurrency(grandTotal)}
            <span className="ml-2 text-[10px] font-normal text-muted-foreground">
              {totalCount} pedido{totalCount === 1 ? '' : 's'}
            </span>
          </p>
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

      {/* Desglose por tipo: siempre visible en escritorio; en móvil solo
          cuando se pulsa el botón. */}
      <div
        className={cn(
          'flex-wrap gap-x-5 gap-y-2 pt-3 lg:flex lg:items-center lg:justify-between lg:gap-x-8 lg:gap-y-4 lg:pt-0',
          open ? 'flex' : 'hidden',
        )}
      >
        <div className="flex flex-wrap gap-x-5 gap-y-2 lg:gap-x-8 lg:gap-y-3">
          {ORDER_TYPE_OPTIONS.map((type) => (
            <div key={type}>
              <p className="text-[10px] font-medium uppercase text-muted-foreground lg:text-[11px]">
                {ORDER_TYPE_LABELS[type]}
              </p>
              <p className="text-[10px] text-muted-foreground lg:text-xs">
                {byType[type].count} pedido{byType[type].count === 1 ? '' : 's'}
              </p>
              <p className="text-sm font-bold tabular-nums lg:text-base">
                {formatCurrency(byType[type].total)}
              </p>
            </div>
          ))}
        </div>

        {/* Total: en escritorio como columna final; en móvil ya vive en la
            barra compacta de arriba. `ml-auto` evita que baje pegado a la
            izquierda cuando las métricas se envuelven. */}
        <div className="ml-auto hidden text-right lg:block">
          <p className="text-[11px] font-medium uppercase text-muted-foreground">
            Total Vendido
          </p>
          <p className="text-xs text-muted-foreground">
            {totalCount} pedido{totalCount === 1 ? '' : 's'}
          </p>
          <p className="text-xl font-bold text-primary tabular-nums">
            {formatCurrency(grandTotal)}
          </p>
        </div>
      </div>
    </div>
  );
}
