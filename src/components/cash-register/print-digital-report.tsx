import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui';
import { formatCurrency, formatOrderNumber } from '@/utils';
import type { PrintCuadreMode } from './print-cuadre-dialog';

export interface PrintDigitalItem {
  name: string;
  quantity: number;
  subtotal: number;
}

export interface PrintDigitalEntry {
  id: number;
  invoiceNumber: string;
  customerName: string | null;
  paymentMethod: 'Card' | 'Transfer';
  paymentMode?: string;
  orderNumber?: string;
  isCancelled: boolean;
  total: number;
  invoiceDatetime: string;
  items: PrintDigitalItem[];
}

export interface PrintDigitalReportData {
  mode: PrintCuadreMode;
  register: { id: number; name: string; code: string };
  session: {
    status: string;
    openedAt: string;
    closedAt: string | null;
  };
  cardTotal: number;
  qrTotal: number;
  activeCount: number;
  entries: PrintDigitalEntry[];
  generatedAt: string;
}

interface PrintDigitalReportProps {
  data: PrintDigitalReportData;
  onPrint: () => void;
  onClose: () => void;
}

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

/**
 * Listado de Ingresos Digitales (Tarjeta / QR) en formato **rollo / ticket**
 * (80 mm), idéntico a `PrintCuadreReport` para impresora térmica.
 */
export function PrintDigitalReport({
  data,
  onPrint,
  onClose,
}: PrintDigitalReportProps) {
  const { mode, register, session, cardTotal, qrTotal, activeCount, entries } =
    data;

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

      {/* Tira de rollo: ancho de ticket térmico 80 mm */}
      <article className="cuadre-receipt w-full max-w-[80mm] rounded border border-dashed bg-white px-3 py-4 font-mono text-[11px] leading-snug text-black shadow-sm">
        <header className="border-b border-dashed border-black/40 pb-2 text-center">
          <p className="text-[10px] uppercase tracking-widest">
            Ingresos digitales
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
          <p className="text-[10px]">Impreso {fmtDateTime(data.generatedAt)}</p>
        </header>

        {/* Resumen compacto */}
        <section className="mt-2 space-y-0.5 border-b border-dashed border-black/40 pb-2">
          <div className="flex justify-between">
            <span>Tarjeta</span>
            <span className="tabular-nums">{formatCurrency(cardTotal)}</span>
          </div>
          <div className="flex justify-between">
            <span>QR</span>
            <span className="tabular-nums">{formatCurrency(qrTotal)}</span>
          </div>
          <div className="flex justify-between">
            <span>Cobros vigentes</span>
            <span className="tabular-nums">{activeCount}</span>
          </div>
          <div className="flex justify-between font-bold">
            <span>Total digital</span>
            <span className="tabular-nums">
              {formatCurrency(cardTotal + qrTotal)}
            </span>
          </div>
        </section>

        {/* Listado de cobros digitales */}
        {entries.length === 0 ? (
          <p className="py-6 text-center text-[11px]">
            Sin ingresos digitales en esta sesión.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {entries.map((entry) => (
              <li key={entry.id} className="break-inside-avoid">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold uppercase">
                      {entry.paymentMethod === 'Card' ? 'TARJETA' : 'QR'}
                      {entry.isCancelled ? ' · ANULADA' : ''}
                      {entry.paymentMode ? ` · ${entry.paymentMode}` : ''}
                    </p>
                    <p
                      className={`break-words ${
                        entry.isCancelled ? 'line-through' : ''
                      }`}
                    >
                      Factura {entry.invoiceNumber}
                      {entry.customerName ? ` · ${entry.customerName}` : ''}
                    </p>
                    <p className="text-[10px]">
                      {entry.invoiceDatetime
                        ? fmtDateTime(entry.invoiceDatetime)
                        : ''}{' '}
                      · Ref. #{entry.id}
                    </p>
                    {entry.orderNumber && (
                      <p className="text-[10px]">
                        Pedido {formatOrderNumber(entry.orderNumber)}
                      </p>
                    )}
                  </div>
                  <p
                    className={`shrink-0 font-bold tabular-nums ${
                      entry.isCancelled ? 'line-through' : ''
                    }`}
                  >
                    {entry.isCancelled ? '-' : '+'}
                    {formatCurrency(entry.total)}
                  </p>
                </div>

                {mode === 'detailed' && entry.items.length > 0 && (
                  <ul className="mt-1 space-y-0.5 border-l border-black/30 pl-2">
                    {entry.items.map((item, index) => (
                      <li
                        key={`${entry.id}-${index}`}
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
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}

        <footer className="mt-3 border-t border-dashed border-black/40 pt-2 text-center text-[10px]">
          <p>Informativo: no afecta el cuadre de efectivo.</p>
        </footer>
      </article>
    </div>
  );
}
