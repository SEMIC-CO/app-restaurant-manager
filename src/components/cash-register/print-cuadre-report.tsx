import * as React from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui';
import { formatCurrency, formatOrderNumber } from '@/utils';
import type { ApiCashMovement, CashMovementType } from '@/types';
import type { PrintCuadreMode, MovementDetailsMap } from './print-cuadre-dialog';

/** Etiquetas en español de los tipos de movimiento. */
const MOVEMENT_LABELS: Record<CashMovementType, string> = {
  SALE: 'Venta',
  INCOME: 'Ingreso',
  EXPENSE: 'Gasto',
  REFUND: 'Devolución',
  CASH_WITHDRAWAL: 'Retiro',
  CASH_DEPOSIT: 'Depósito',
};

/** Tipos que ENTRAN al cajón (el resto salen). */
const INFLOW_TYPES: ReadonlySet<CashMovementType> = new Set([
  'SALE',
  'INCOME',
  'CASH_DEPOSIT',
]);

const MODE_LABELS: Record<PrintCuadreMode, string> = {
  normal: 'Normal',
  detailed: 'Detallado',
};

function fmtDateTime(value: string): string {
  return new Date(value).toLocaleString('es-ES', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function fmtDay(value: string): string {
  return new Date(value).toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** Fecha local `AAAA-MM-DD` del timestamp. */
function dayKey(value: string): string {
  const date = new Date(value);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export interface PrintCuadreReportData {
  mode: PrintCuadreMode;
  register: { id: number; name: string; code: string };
  session: {
    status: string;
    openedAt: string;
    closedAt: string | null;
    openingAmount: number;
    closingAmount: number | null;
    expectedAmount: number | null;
    differenceAmount: number | null;
  };
  summary: { expected: number } | null;
  movements: ApiCashMovement[];
  details: MovementDetailsMap;
  generatedAt: string;
}

interface PrintCuadreReportProps {
  data: PrintCuadreReportData;
  onPrint: () => void;
  onClose: () => void;
}

/**
 * Listado del cuadre en formato **rollo / ticket** (80 mm), listo para
 * impresora térmica o guardado como PDF.
 *
 * - **Normal**: movimientos como se guardaron en caja.
 * - **Detallado**: cada venta/devolución con los ítems y cantidades.
 *
 * En pantalla se previsualiza estrecho; al imprimir, `@page` fuerza 80 mm
 * y el resto de la UI queda oculta (`print:hidden` en el layout y aquí).
 */
export function PrintCuadreReport({
  data,
  onPrint,
  onClose,
}: PrintCuadreReportProps) {
  const { mode, register, session, summary, movements, details } = data;

  const byDay = React.useMemo(() => {
    const groups = new Map<string, ApiCashMovement[]>();
    for (const movement of movements) {
      const key = dayKey(movement.createdAt);
      const list = groups.get(key);
      if (list) list.push(movement);
      else groups.set(key, [movement]);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [movements]);

  const totals = React.useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    for (const movement of movements) {
      if (INFLOW_TYPES.has(movement.movementType)) inflow += movement.amount;
      else outflow += movement.amount;
    }
    return { inflow, outflow };
  }, [movements]);

  return (
    <div className="flex flex-col items-center gap-4">
      {/* Controles solo en pantalla */}
      <div className="flex w-full max-w-sm flex-wrap items-center justify-between gap-2 print:hidden">
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={onClose}
        >
          <ArrowLeft className="h-4 w-4" />
          Volver
        </Button>
        <Button size="sm" className="gap-1.5" onClick={onPrint}>
          <Printer className="h-4 w-4" />
          Imprimir
        </Button>
      </div>

      {/* Tira de rollo: ancho de ticket térmico */}
      <article className="cuadre-receipt w-full max-w-[80mm] rounded border border-dashed bg-white px-3 py-4 font-mono text-[11px] leading-snug text-black shadow-sm">
        {/* Cabecera ticket */}
        <header className="border-b border-dashed border-black/40 pb-2 text-center">
          <p className="text-[10px] uppercase tracking-widest">
            Cuadre de caja
          </p>
          <p className="text-sm font-bold uppercase">{register.name}</p>
          <p className="text-[10px]">{register.code}</p>
          <p className="mt-1 text-[10px]">
            Listado {MODE_LABELS[mode]} ·{' '}
            {session.status === 'OPEN' ? 'sesión abierta' : 'sesión cerrada'}
          </p>
          <p className="text-[10px]">
            Apertura {fmtDateTime(session.openedAt)}
          </p>
          {session.closedAt && (
            <p className="text-[10px]">Cierre {fmtDateTime(session.closedAt)}</p>
          )}
          <p className="text-[10px]">
            Impreso{' '}
            {new Date(data.generatedAt).toLocaleString('es-ES', {
              dateStyle: 'short',
              timeStyle: 'short',
            })}
          </p>
        </header>

        {/* Resumen compacto */}
        <section className="mt-2 space-y-0.5 border-b border-dashed border-black/40 pb-2">
          <div className="flex justify-between">
            <span>M. inicial</span>
            <span className="tabular-nums">
              {formatCurrency(session.openingAmount)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Entradas</span>
            <span className="tabular-nums">
              {formatCurrency(totals.inflow)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Salidas</span>
            <span className="tabular-nums">{formatCurrency(totals.outflow)}</span>
          </div>
          <div className="flex justify-between font-bold">
            <span>Esperado</span>
            <span className="tabular-nums">
              {formatCurrency(summary?.expected ?? session.expectedAmount ?? 0)}
            </span>
          </div>
        </section>

        {/* Movimientos por día */}
        {movements.length === 0 ? (
          <p className="py-6 text-center text-[11px]">
            Sin movimientos en esta sesión.
          </p>
        ) : (
          byDay.map(([day, dayMovements]) => (
            <section key={day} className="mt-2">
              <p className="mb-1 border-b border-black/30 pb-0.5 text-[10px] font-bold uppercase">
                {fmtDay(dayMovements[0]?.createdAt ?? day)}
              </p>
              <ul className="space-y-1.5">
                {dayMovements.map((movement) => {
                  const inflow = INFLOW_TYPES.has(movement.movementType);
                  const detail =
                    mode === 'detailed' ? details.get(movement.id) : undefined;
                  return (
                    <li key={movement.id} className="break-inside-avoid">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold uppercase">
                            {MOVEMENT_LABELS[movement.movementType]}
                          </p>
                          <p className="break-words">
                            {movement.description || 'Sin descripción'}
                          </p>
                          <p className="text-[10px]">
                            {movement.createdAt
                              ? fmtDateTime(movement.createdAt)
                              : ''}
                            {movement.referenceId
                              ? ` · ${movement.referenceId}`
                              : ''}
                          </p>
                          {detail?.orderNumber && (
                            <p className="text-[10px]">
                              Pedido {formatOrderNumber(detail.orderNumber)}
                            </p>
                          )}
                        </div>
                        <p className="shrink-0 font-bold tabular-nums">
                          {inflow ? '+' : '-'}
                          {formatCurrency(movement.amount)}
                        </p>
                      </div>

                      {/* Ítems del pedido (solo detallado) */}
                      {detail && detail.items.length > 0 && (
                        <ul className="mt-1 space-y-0.5 border-l border-black/30 pl-2">
                          {detail.items.map((item, index) => (
                            <li
                              key={`${movement.id}-${index}`}
                              className="flex justify-between gap-2 text-[10px]"
                            >
                              <span className="min-w-0 flex-1 break-words">
                                {item.quantity} x {item.name}
                              </span>
                              <span className="shrink-0 tabular-nums">
                                {formatCurrency(item.subtotal)}
                              </span>
                            </li>
                          ))}
                          <li className="flex justify-between gap-2 border-t border-dotted border-black/30 pt-0.5 text-[10px] font-bold">
                            <span>Subtotal ítems</span>
                            <span className="tabular-nums">
                              {formatCurrency(
                                detail.items.reduce(
                                  (sum, item) => sum + item.subtotal,
                                  0,
                                ),
                              )}
                            </span>
                          </li>
                        </ul>
                      )}

                      {mode === 'detailed' &&
                        (!detail || detail.items.length === 0) &&
                        (movement.movementType === 'SALE' ||
                          movement.movementType === 'REFUND') && (
                          <p className="mt-0.5 text-[10px]">
                            (sin ítems de pedido disponibles)
                          </p>
                        )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}

        {/* Pie */}
        <footer className="mt-3 border-t border-dashed border-black/40 pt-2">
          <p className="flex justify-between">
            <span>Movimientos</span>
            <span className="tabular-nums">{movements.length}</span>
          </p>
          <p className="flex justify-between font-bold">
            <span>Entradas / Salidas</span>
            <span className="tabular-nums">
              {formatCurrency(totals.inflow)} / {formatCurrency(totals.outflow)}
            </span>
          </p>
          {summary && (
            <>
              <p className="mt-1 flex justify-between font-bold">
                <span>Esperado</span>
                <span className="tabular-nums">
                  {formatCurrency(summary.expected)}
                </span>
              </p>
              {session.closingAmount !== null && (
                <p className="flex justify-between">
                  <span>Contado</span>
                  <span className="tabular-nums">
                    {formatCurrency(session.closingAmount)}
                  </span>
                </p>
              )}
              {session.differenceAmount !== null && (
                <p className="flex justify-between font-bold">
                  <span>
                    {Math.abs(session.differenceAmount) < 0.01
                      ? 'Cuadre exacto'
                      : session.differenceAmount > 0
                        ? 'Sobrante'
                        : 'Faltante'}
                  </span>
                  <span className="tabular-nums">
                    {formatCurrency(Math.abs(session.differenceAmount))}
                  </span>
                </p>
              )}
            </>
          )}
          <p className="mt-2 text-center text-[9px]">
            *** {MODE_LABELS[mode]} · fin del listado ***
          </p>
        </footer>
      </article>
    </div>
  );
}
