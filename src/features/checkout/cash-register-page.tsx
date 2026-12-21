import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Banknote, ArrowLeft, LockOpen, Lock, Printer, CreditCard } from 'lucide-react';
import { ConfigLayout } from '@/app/layout';
import { ConfigSidebar } from '@/components/common';
import {
  CloseSessionDialog,
  MovementFormDialog,
  PrintCuadreReport,
  loadMovementDetails,
  type CloseSessionFormData,
  type MovementDetailsMap,
  type MovementFormData,
  type PrintCuadreMode,
  type PrintCuadreReportData,
} from '@/components/cash-register';
import {
  Badge,
  Button,
  Input,
  Label,
  MoneyInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui';
import { toast } from '@/hooks';
import { cashRegisterService, invoiceService } from '@/services';
import { useCashRegisterUiStore } from '@/store';
import { formatCurrency, formatOrderNumber, toISODate } from '@/utils';
import type {
  ApiCashMovement,
  ApiCashRegister,
  ApiCashSession,
  ApiInvoice,
  ApiResponse,
  CashMovementType,
  CashRegisterCurrentState,
} from '@/types';

function apiErrorMessage(resp: ApiResponse<unknown>, fallback: string): string {
  const data: unknown = resp.data;
  if (Array.isArray(data)) return data.join(', ');
  return resp.msg || fallback;
}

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

function fmtDateTime(value: string): string {
  return new Date(value).toLocaleString('es-ES', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

interface SummaryTileProps {
  label: string;
  amount: number;
  highlight?: boolean;
  negative?: boolean;
}

/** Dato del resumen de la sesión (ventas, gastos, esperado…). */
function SummaryTile({ label, amount, highlight, negative }: SummaryTileProps) {
  return (
    <div
      className={`rounded-lg border px-4 py-3 ${
        highlight ? 'border-primary/40 bg-primary/5' : 'bg-card'
      }`}
    >
      <p className="text-xs font-medium uppercase text-muted-foreground">
        {label}
      </p>
      <p
        className={`mt-0.5 truncate font-bold tabular-nums ${
          highlight ? 'text-lg text-primary' : 'text-base'
        } ${negative ? 'text-red-600' : ''}`}
      >
        {formatCurrency(amount)}
      </p>
    </div>
  );
}

/**
 * Cuadre de caja (`/caja/cuadre`): abrir caja con el monto inicial,
 * ver los movimientos del día (ventas cobradas en efectivo + manuales),
 * registrar ingresos/gastos/retiros y cerrar con el cuadre (esperado vs.
 * contado). Responde al módulo `/caja` del sidebar (botón en Caja).
 *
 * El listado de movimientos alterna **Normal** / **Detallado** (con ítems
 * del pedido) y se puede imprimir en formato rollo de ticket (80 mm).
 */
export function CashRegisterPage() {
  const navigate = useNavigate();

  const [state, setState] = React.useState<CashRegisterCurrentState | null>(
    null,
  );
  /** Cajas de la sede: alimenta el selector (solo se pinta si hay > 1). */
  const [mine, setMine] = React.useState<ApiCashRegister[]>([]);
  const [movements, setMovements] = React.useState<ApiCashMovement[]>([]);
  const [history, setHistory] = React.useState<ApiCashSession[]>([]);
  /** Pagos digitales (Tarjeta / QR) de la sesión abierta: solo informativo. */
  const [digitalPayments, setDigitalPayments] = React.useState<ApiInvoice[]>([]);
  /** Vista del listado de pagos digitales: normal o detallado. */
  const [digitalListMode, setDigitalListMode] = React.useState<'normal' | 'detailed'>('normal');
  const [loading, setLoading] = React.useState(true);

  /** Selección compartida con la vista de Caja (header). */
  const selectedRegisterId = useCashRegisterUiStore(
    (state) => state.selectedRegisterId,
  );
  const setSelectedRegisterId = useCashRegisterUiStore(
    (state) => state.setSelectedRegisterId,
  );

  /** Apertura inline (solo cuando no hay sesión abierta). */
  const [openingAmount, setOpeningAmount] = React.useState(0);
  const [openingNotes, setOpeningNotes] = React.useState('');
  const [opening, setOpening] = React.useState(false);

  const [closeOpen, setCloseOpen] = React.useState(false);
  const [movementOpen, setMovementOpen] = React.useState(false);

  /**
   * Filtro del listado de movimientos: `normal` por defecto;
   * `detallado` desglosa cada venta con los ítems del pedido.
   */
  const [listMode, setListMode] = React.useState<PrintCuadreMode>('normal');
  const [details, setDetails] = React.useState<MovementDetailsMap>(
    new Map(),
  );
  const [detailsLoading, setDetailsLoading] = React.useState(false);
  /** Vista de impresión (tira rollo); `null` = listado en pantalla. */
  const [printData, setPrintData] =
    React.useState<PrintCuadreReportData | null>(null);

  const register = state?.register ?? null;
  const activeSession = state?.activeSession ?? null;
  const summary = state?.summary ?? null;

  /** Totales informativos de pagos digitales de la sesión. */
  const cardTotal = React.useMemo(
    () =>
      digitalPayments
        .filter((invoice) => invoice.paymentMethod === 'Card')
        .reduce((sum, invoice) => sum + Number(invoice.total), 0),
    [digitalPayments],
  );
  const qrTotal = React.useMemo(
    () =>
      digitalPayments
        .filter((invoice) => invoice.paymentMethod === 'Transfer')
        .reduce((sum, invoice) => sum + Number(invoice.total), 0),
    [digitalPayments],
  );

  /** Pagos digitales (Tarjeta / QR) de la sesión: solo informativo, no afecta el cuadre. */
  React.useEffect(() => {
    let active = true;
    void (async () => {
      if (!activeSession || !register) {
        setDigitalPayments([]);
        return;
      }
      try {
        const openedAt = new Date(activeSession.openedAt);
        const dateFrom = openedAt.toISOString().slice(0, 10);
        const dateTo = activeSession.closedAt
          ? new Date(activeSession.closedAt).toISOString().slice(0, 10)
          : toISODate();
        const resp = await invoiceService.list({
          dateFrom,
          dateTo,
          limit: 100,
        });
        if (!active) return;
        if (resp.code === 200) {
          const registerId = register.id;
          setDigitalPayments(
            resp.data.items.filter(
              (invoice) =>
                (invoice.cashRegisterId ?? 0) === registerId &&
                invoice.status !== 'cancelled' &&
                (invoice.paymentMethod === 'Card' ||
                  invoice.paymentMethod === 'Transfer'),
            ),
          );
        }
      } catch {
        // Sin red se conserva el último estado.
      }
    })();
    return () => {
      active = false;
    };
  }, [activeSession, register]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [mineResp, currentResp] = await Promise.all([
        cashRegisterService.listMine(),
        cashRegisterService.getCurrent(selectedRegisterId ?? undefined),
      ]);
      if (mineResp.code === 200) setMine(mineResp.data);
      // Selección obsoleta (caja eliminada): se limpia y el efecto vuelve
      // a cargar con la caja por defecto de la sede.
      if (currentResp.code === 404 && selectedRegisterId !== null) {
        setSelectedRegisterId(null);
        return;
      }
      if (currentResp.code !== 200) {
        toast({
          variant: 'warning',
          title: '❌ Error al cargar la caja',
          description: apiErrorMessage(
            currentResp,
            'No se pudo cargar el estado de la caja.',
          ),
        });
        return;
      }
      const current: CashRegisterCurrentState = currentResp.data;
      setState(current);

      const registerId = current.register.id;
      const [sessionsResp, movementsResp] = await Promise.all([
        cashRegisterService.listSessions(registerId, { limit: 10 }),
        current.activeSession
          ? cashRegisterService.listMovements(registerId, current.activeSession.id, {
              limit: 100,
            })
          : Promise.resolve(null),
      ]);
      if (sessionsResp.code === 200) setHistory(sessionsResp.data.items);
      if (movementsResp && movementsResp.code === 200) {
        setMovements(movementsResp.data.items);
      } else {
        setMovements([]);
      }
      // Al recargar la caja se vuelve al filtro por defecto.
      setDetails(new Map());
      setListMode('normal');
      setPrintData(null);
    } catch {
      toast({
        variant: 'warning',
        title: '❌ Error al cargar la caja',
        description: 'No se pudo conectar con el servidor.',
      });
    } finally {
      setLoading(false);
    }
  }, [selectedRegisterId, setSelectedRegisterId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  /** Cambia la caja del selector: el store dispara la recarga vía `load`. */
  const handleSelectRegister = (value: string) => {
    setSelectedRegisterId(Number(value));
  };

  /**
   * Normal / Detallado en el listado. Al pasar a detallado se cargan los
   * ítems del pedido (una sola vez por sesión; después se reutiliza).
   */
  const handleListModeChange = async (mode: PrintCuadreMode) => {
    setListMode(mode);
    if (mode !== 'detailed' || !activeSession) return;
    if (details.size > 0) return;
    setDetailsLoading(true);
    try {
      const map = await loadMovementDetails(movements, activeSession);
      setDetails(map);
    } catch {
      toast({
        variant: 'warning',
        title: '❌ No se pudo cargar el detalle',
        description: 'No se pudieron obtener los ítems de los pedidos.',
      });
    } finally {
      setDetailsLoading(false);
    }
  };

  /** Abre la vista de impresión (tira rollo) con el modo actual. */
  const handleOpenPrint = () => {
    if (!register || !activeSession) return;
    setPrintData({
      mode: listMode,
      register: {
        id: register.id,
        name: register.name,
        code: register.code,
      },
      session: {
        status: activeSession.status,
        openedAt: activeSession.openedAt,
        closedAt: activeSession.closedAt,
        openingAmount: activeSession.openingAmount,
        closingAmount: activeSession.closingAmount,
        expectedAmount: activeSession.expectedAmount,
        differenceAmount: activeSession.differenceAmount,
      },
      summary: summary ? { expected: summary.expected } : null,
      movements,
      details: listMode === 'detailed' ? details : new Map(),
      generatedAt: new Date().toISOString(),
    });
  };

  /** Imprime solo la sección de Ingresos Digitales. */
  const handlePrintDigital = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    const mode = digitalListMode;
    const itemsHtml = digitalPayments
      .map((invoice) => {
        const isCard = invoice.paymentMethod === 'Card';
        const detailRows =
          mode === 'detailed' && invoice.items && invoice.items.length > 0
            ? `<ul style="margin:4px 0 0 18px;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:8px;">
                ${invoice.items
                  .map(
                    (item) => `<li style="font-size:12px;border:1px solid #e5e7eb;border-radius:4px;padding:4px 8px;background:#fff;">
                      ${item.quantity} × ${escapeHtml(item.productName)} – ${formatCurrency(item.subtotal)}
                    </li>`
                  )
                  .join('')}
              </ul>`
            : '';
        return `<li style="padding:8px 0;border-bottom:1px solid #e5e7eb;display:flex;justify-content:between;align-items:center;font-size:13px;">
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;gap:6px;font-size:11px;text-transform:uppercase;color:#6b7280;margin-bottom:2px;">
              <span style="border:1px solid #bfdbfe;background:#eff6ff;color:#1d4ed8;border-radius:3px;padding:1px 6px;font-size:10px;font-weight:700;">
                ${isCard ? 'Tarjeta' : 'QR'}
              </span>
              Factura ${escapeHtml(invoice.invoiceNumber ?? '')}${
          invoice.customerName ? ` · ${escapeHtml(invoice.customerName)}` : ''
        }
            </div>
            <div style="font-size:11px;color:#6b7280;">
              ${invoice.invoiceDatetime ? new Date(invoice.invoiceDatetime).toLocaleString('es-ES') : ''}
              · Ref. #${invoice.id}
            </div>
            ${detailRows}
          </div>
          <div style="font-size:13px;font-weight:700;color:#047857;min-width:90px;text-align:right;">
            + ${formatCurrency(Number(invoice.total))}
          </div>
        </li>`;
      })
      .join('');
    printWindow.document.write(`
      <html>
        <head>
          <title>Ingresos Digitales - Cuadre de Caja</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; padding: 20px; color: #111827; }
            h2 { font-size: 16px; margin: 0 0 4px 0; display:flex;align-items:center;gap:8px; }
            p.sub { font-size: 12px; color: #6b7280; margin: 0 0 12px 0; }
            table { width: 100%; border-collapse: collapse; font-size: 13px; }
            th { text-align: left; font-size: 11px; text-transform: uppercase; color: #6b7280; padding: 8px; border-bottom: 1px solid #e5e7eb; }
            td { padding: 8px; border-bottom: 1px solid #e5e7eb; }
            .total-row { font-weight: 700; color: #047857; }
            .badge { border: 1px solid #bfdbfe; background: #eff6ff; color: #1d4ed8; border-radius: 3px; padding: 1px 6px; font-size: 10px; font-weight: 700; text-transform: uppercase; }
            .items { margin: 4px 0 0 20px; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 6px; }
            .items li { font-size: 11px; border: 1px solid #e5e7eb; border-radius: 4px; padding: 2px 6px; background: #fff; }
            .no-data { text-align: center; color: #6b7280; padding: 20px; }
            @media print { button { display: none; } }
          </style>
        </head>
        <body>
          <h2>💳 Ingresos Digitales</h2>
          <p class="sub">Pagos por Tarjeta y QR de la sesión. Informativo: no afecta el cuadre de caja.</p>
          <table>
            <thead>
              <tr>
                <th style="width:50%;">Método / Factura</th>
                <th style="width:25%;">Fecha · Ref.</th>
                <th style="text-align:right;">Monto</th>
              </tr>
            </thead>
            <tbody>
              ${digitalPayments.length === 0 ? `<tr><td colspan="3" class="no-data">Aún no hay pagos digitales en esta sesión.</td></tr>` : itemsHtml}
              <tr class="total-row">
                <td>Total digital</td>
                <td></td>
                <td style="text-align:right;">+ ${formatCurrency(cardTotal + qrTotal)}</td>
              </tr>
            </tbody>
          </table>
          <button onclick="window.print()">Imprimir</button>
          <script>window.print(); setTimeout(() => window.close(), 1000);</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  const escapeHtml = (text: string) => {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  };

  /** Abrir caja con el monto inicial tecleado. */
  const handleOpenSession = async () => {
    if (!register || opening) return;
    if (!Number.isFinite(openingAmount) || openingAmount < 0) {
      toast({
        variant: 'warning',
        title: '❌ Monto inválido',
        description: 'Ingresa un monto inicial válido (puede ser 0).',
      });
      return;
    }
    setOpening(true);
    try {
      const resp = await cashRegisterService.openSession(register.id, {
        openingAmount,
        openingNotes: openingNotes.trim() || undefined,
      });
      if (resp.code === 201 || resp.code === 200) {
        toast({
          variant: 'success',
          title: '✅ Caja abierta',
          description: `Monto inicial: ${formatCurrency(openingAmount)}.`,
        });
        setOpeningAmount(0);
        setOpeningNotes('');
        await load();
      } else {
        toast({
          variant: 'warning',
          title: '❌ No se pudo abrir la caja',
          description: apiErrorMessage(resp, 'Intenta de nuevo.'),
        });
      }
    } catch {
      toast({
        variant: 'warning',
        title: '❌ No se pudo abrir la caja',
        description: 'No se pudo conectar con el servidor.',
      });
    } finally {
      setOpening(false);
    }
  };

  /** Cerrar caja (cuadre): la API calcula esperado y diferencia. */
  const handleCloseSession = async (values: CloseSessionFormData) => {
    if (!register || !activeSession) return;
    try {
      const resp = await cashRegisterService.closeSession(
        register.id,
        activeSession.id,
        {
          closingAmount: values.closingAmount,
          closingNotes: values.closingNotes.trim() || undefined,
        },
      );
      if (resp.code === 200) {
        const closed = resp.data;
        const diff = closed.differenceAmount ?? 0;
        toast({
          variant: 'success',
          title: '✅ Caja cerrada',
          description:
            Math.abs(diff) < 0.01
              ? 'Cuadre exacto: sin sobrante ni faltante.'
              : `${diff > 0 ? 'Sobrante' : 'Faltante'}: ${formatCurrency(Math.abs(diff))}.`,
        });
        setCloseOpen(false);
        await load();
      } else {
        toast({
          variant: 'warning',
          title: '❌ No se pudo cerrar la caja',
          description: apiErrorMessage(resp, 'Intenta de nuevo.'),
        });
      }
    } catch {
      toast({
        variant: 'warning',
        title: '❌ No se pudo cerrar la caja',
        description: 'No se pudo conectar con el servidor.',
      });
    }
  };

  /** Movimiento manual en la sesión abierta. */
  const handleCreateMovement = async (values: MovementFormData) => {
    if (!register || !activeSession) return;
    try {
      const resp = await cashRegisterService.createMovement(
        register.id,
        activeSession.id,
        {
          movementType: values.movementType,
          amount: values.amount,
          description: values.description.trim() || undefined,
          referenceId: values.referenceId.trim() || undefined,
        },
      );
      if (resp.code === 201 || resp.code === 200) {
        toast({
          variant: 'success',
          title: '✅ Movimiento registrado',
          description: `${MOVEMENT_LABELS[values.movementType]}: ${formatCurrency(values.amount)}.`,
        });
        setMovementOpen(false);
        await load();
      } else {
        toast({
          variant: 'warning',
          title: '❌ No se pudo registrar',
          description: apiErrorMessage(resp, 'Intenta de nuevo.'),
        });
      }
    } catch {
      toast({
        variant: 'warning',
        title: '❌ No se pudo registrar',
        description: 'No se pudo conectar con el servidor.',
      });
    }
  };

  /** Botón segmentado Normal | Detallado del listado. */
  const listModeToggle = (
    <div
      className="flex items-center gap-1 rounded-lg border bg-muted/40 p-0.5 print:hidden"
      role="group"
      aria-label="Tipo de listado de movimientos"
    >
      <button
        type="button"
        onClick={() => void handleListModeChange('normal')}
        aria-pressed={listMode === 'normal'}
        className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
          listMode === 'normal'
            ? 'bg-background text-foreground shadow-sm'
            : 'text-muted-foreground hover:text-foreground'
        }`}
      >
        Normal
      </button>
      <button
        type="button"
        onClick={() => void handleListModeChange('detailed')}
        aria-pressed={listMode === 'detailed'}
        disabled={detailsLoading}
        className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
          listMode === 'detailed'
            ? 'bg-background text-foreground shadow-sm'
            : 'text-muted-foreground hover:text-foreground'
        }`}
      >
        {detailsLoading ? 'Cargando…' : 'Detallado'}
      </button>
    </div>
  );

  const main = (
    <div className="space-y-6">
      {/* Encabezado + estado de la caja (no se imprime) */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between print:hidden">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Cuadre de caja
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {register
              ? `${register.name} · ${register.code}`
              : 'Abre, controla y cierra la caja de la sede.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Selector de caja (solo si la sede tiene más de una) */}
          {mine.length > 1 && (
            <Select
              value={register ? String(register.id) : ''}
              onValueChange={handleSelectRegister}
            >
              <SelectTrigger
                className="w-52"
                aria-label="Seleccionar caja"
                disabled={loading}
              >
                <SelectValue placeholder="Selecciona la caja" />
              </SelectTrigger>
              <SelectContent>
                {mine.map((cashRegister) => (
                  <SelectItem key={cashRegister.id} value={String(cashRegister.id)}>
                    {cashRegister.name} · {cashRegister.code}
                    {!cashRegister.isActive ? ' (inactiva)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Badge
            variant="outline"
            className={
              activeSession
                ? 'border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-400'
                : 'bg-muted text-muted-foreground'
            }
          >
            {activeSession ? (
              <span className="flex items-center gap-1">
                <LockOpen className="h-3 w-3" /> Caja abierta
              </span>
            ) : (
              <span className="flex items-center gap-1">
                <Lock className="h-3 w-3" /> Caja cerrada
              </span>
            )}
          </Badge>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => navigate('/caja')}
          >
            <ArrowLeft className="h-4 w-4" />
            Volver a Caja
          </Button>
          {register && activeSession && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={handleOpenPrint}
              disabled={loading}
            >
              <Printer className="h-4 w-4" />
              Imprimir cuadre
            </Button>
          )}
        </div>
      </div>

      {/* Vista de impresión (tira rollo): reemplaza el resto de la vista */}
      {printData ? (
        <PrintCuadreReport
          data={printData}
          onPrint={() => window.print()}
          onClose={() => setPrintData(null)}
        />
      ) : loading ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-card py-16 text-center">
          <span className="text-4xl">⏳</span>
          <p className="mt-4 font-medium">Cargando caja…</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Consultando el estado de la caja
          </p>
        </div>
      ) : (
        <>
          {/* ── Sesión ABIERTA: resumen + acciones + movimientos ── */}
          {activeSession && summary ? (
            <>
              <div className="rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">
                      Sesión abierta desde{' '}
                      {fmtDateTime(activeSession.openedAt)}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Monto inicial{' '}
                      <span className="font-medium text-foreground">
                        {formatCurrency(activeSession.openingAmount)}
                      </span>
                      {activeSession.openingNotes
                        ? ` · ${activeSession.openingNotes}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => setMovementOpen(true)}
                    >
                      <Banknote className="h-4 w-4" />
                      Registrar movimiento
                    </Button>
                    <Button size="sm" onClick={() => setCloseOpen(true)}>
                      Cerrar caja
                    </Button>
                  </div>
                </div>
              </div>

              {/* Resumen por tipo + esperado */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                <SummaryTile label="Ventas (efectivo)" amount={summary.sales} />
                <SummaryTile label="Ingresos" amount={summary.income} />
                <SummaryTile label="Depósitos" amount={summary.deposits} />
                <SummaryTile
                  label="Devoluciones"
                  amount={summary.refunds}
                  negative={summary.refunds > 0}
                />
                <SummaryTile
                  label="Gastos"
                  amount={summary.expenses}
                  negative={summary.expenses > 0}
                />
                <SummaryTile
                  label="Retiros"
                  amount={summary.withdrawals}
                  negative={summary.withdrawals > 0}
                />
                <SummaryTile
                  label="Monto inicial"
                  amount={activeSession.openingAmount}
                />
                <SummaryTile
                  label="Esperado en caja"
                  amount={summary.expected}
                  highlight
                />
              </div>

              {/* ── Pagos digitales (informativo, no afecta el cuadre) ── */}
              <div className="rounded-lg border bg-card p-4 mt-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 mb-3">
                  <div>
                    <h2 className="font-semibold flex items-center gap-1.5">
                      <CreditCard className="h-4 w-4" /> Pagos Digitales
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Informativo: tarjeta y QR de la sesión. No afecta el
                      cuadre de caja (solo efectivo).
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <SummaryTile label="Tarjeta" amount={cardTotal} />
                  <SummaryTile label="QR" amount={qrTotal} />
                  <SummaryTile
                    label="Total digital"
                    amount={cardTotal + qrTotal}
                    highlight
                  />
                  <div>
                    <p className="text-xs font-medium uppercase text-muted-foreground">
                      Cobros digitales
                    </p>
                    <p className="text-sm font-bold tabular-nums text-foreground">
                      {digitalPayments.length} cobro{
                        digitalPayments.length === 1 ? '' : 's'
                      }
                    </p>
                  </div>
                </div>
              </div>

              {/* Movimientos de la sesión + filtro Normal/Detallado */}
              <div className="rounded-lg border bg-card">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
                  <div className="min-w-0">
                    <h2 className="font-semibold">Movimientos de la sesión</h2>
                    <p className="text-xs text-muted-foreground">
                      {listMode === 'detailed'
                        ? 'Detallado: cada venta muestra los ítems del pedido y cantidades.'
                        : 'Se registran automáticamente las ventas, gastos y compras de inventario en efectivo.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 print:hidden">
                    {listModeToggle}
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={handleOpenPrint}
                    >
                      <Printer className="h-4 w-4" />
                      Imprimir
                    </Button>
                  </div>
                </div>
                {movements.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                    Aún no hay movimientos en esta sesión.
                  </p>
                ) : (
                  <ul className="divide-y">
                    {movements.map((movement) => {
                      const inflow = INFLOW_TYPES.has(movement.movementType);
                      const detail =
                        listMode === 'detailed'
                          ? details.get(movement.id)
                          : undefined;
                      return (
                        <li key={movement.id} className="px-4 py-3">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge
                                  variant="outline"
                                  className={`px-2 py-0.5 text-[10px] uppercase ${
                                    inflow
                                      ? 'border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-400'
                                      : 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400'
                                  }`}
                                >
                                  {MOVEMENT_LABELS[movement.movementType]}
                                </Badge>
                                <span className="truncate text-sm">
                                  {movement.description || 'Sin descripción'}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {movement.createdAt
                                  ? fmtDateTime(movement.createdAt)
                                  : ''}{' '}
                                · Ref. {movement.referenceId}
                                {detail?.orderNumber
                                  ? ` · Pedido ${formatOrderNumber(detail.orderNumber)}`
                                  : ''}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 font-semibold tabular-nums ${
                                inflow ? 'text-green-600' : 'text-red-600'
                              }`}
                            >
                              {inflow ? '+' : '−'}
                              {formatCurrency(movement.amount)}
                            </span>
                          </div>

                          {/* Detalle: ítems del pedido bajo cada movimiento */}
                          {listMode === 'detailed' && (
                            <div className="mt-2 ml-1 border-l-2 border-muted pl-3">
                              {detail && detail.items.length > 0 ? (
                                <ul className="space-y-1">
                                  {detail.items.map((item, index) => (
                                    <li
                                      key={`${movement.id}-${index}`}
                                      className="flex items-center justify-between gap-3 text-xs"
                                    >
                                      <span className="min-w-0 truncate text-muted-foreground">
                                        {item.quantity} × {item.name}
                                      </span>
                                      <span className="shrink-0 tabular-nums text-foreground">
                                        {formatCurrency(item.subtotal)}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              ) : (movement.movementType === 'SALE' ||
                                  movement.movementType === 'REFUND') && (
                                <p className="text-xs text-muted-foreground">
                                  {detailsLoading
                                    ? 'Cargando ítems del pedido…'
                                    : 'Sin ítems de pedido disponibles.'}
                                </p>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* ── Ingresos Digitales: pagos por Tarjeta / QR de la sesión ── */}
              <div className="rounded-lg border bg-card mt-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
                  <div className="min-w-0">
                    <h2 className="font-semibold">Ingresos Digitales</h2>
                    <p className="text-xs text-muted-foreground">
                      Pagos por Tarjeta y QR registrados en esta sesión.
                      Informativo: no afecta el cuadre de caja.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 print:hidden">
                    <button
                      type="button"
                      onClick={() => setDigitalListMode('normal')}
                      aria-pressed={digitalListMode === 'normal'}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                        digitalListMode === 'normal'
                          ? 'bg-background text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Normal
                    </button>
                    <button
                      type="button"
                      onClick={() => setDigitalListMode('detailed')}
                      aria-pressed={digitalListMode === 'detailed'}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                        digitalListMode === 'detailed'
                          ? 'bg-background text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Detallado
                    </button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={handlePrintDigital}
                    >
                      <Printer className="h-4 w-4" />
                      Imprimir
                    </Button>
                  </div>
                </div>
                {digitalPayments.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                    Aún no hay pagos digitales en esta sesión.
                  </p>
                ) : (
                  <ul className="divide-y">
                    {digitalPayments.map((invoice) => {
                      const isCard = invoice.paymentMethod === 'Card';
                      return (
                        <li key={invoice.id} className="px-4 py-3">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge
                                  variant="outline"
                                  className="px-2 py-0.5 text-[10px] uppercase border-blue-500/30 bg-blue-50/10 text-blue-700 dark:text-blue-400"
                                >
                                  {isCard ? 'Tarjeta' : 'QR'}
                                </Badge>
                                <span className="truncate text-sm">
                                  Factura {invoice.invoiceNumber}{invoice.customerName ? ` · ${invoice.customerName}` : ''}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {invoice.invoiceDatetime
                                  ? fmtDateTime(invoice.invoiceDatetime)
                                  : ''}
                                · Ref. #{invoice.id}
                              </p>
                              {digitalListMode === 'detailed' && invoice.items && invoice.items.length > 0 && (
                                <div className="mt-2 ml-1 border-l-2 border-muted pl-3 space-y-1">
                                  {invoice.items.map((item, index) => (
                                    <div
                                      key={index}
                                      className="flex items-center justify-between gap-3 text-xs"
                                    >
                                      <span className="min-w-0 truncate text-muted-foreground">
                                        {item.quantity} × {item.productName}
                                      </span>
                                      <span className="shrink-0 tabular-nums text-foreground">
                                        {formatCurrency(item.subtotal)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                            <span
                              className="shrink-0 font-semibold tabular-nums text-green-600"
                            >
                              + {formatCurrency(Number(invoice.total))}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          ) : (
            /* ── Sin sesión abierta: apertura ── */
            <div className="mx-auto max-w-md rounded-lg border bg-card p-6">
              <div className="flex flex-col items-center text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                  <Banknote className="h-6 w-6 text-primary" />
                </span>
                <h2 className="mt-3 text-lg font-semibold">Abrir caja</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Registra el efectivo con el que inicia la caja. Los cobros
                  en efectivo del día se acumularán aquí.
                </p>
              </div>

              <div className="mt-5 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="opening-amount">Monto inicial *</Label>
                  <MoneyInput
                    id="opening-amount"
                    placeholder="0.00"
                    value={openingAmount}
                    onValueChange={setOpeningAmount}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="opening-notes">Notas</Label>
                  <Input
                    id="opening-notes"
                    placeholder="Observaciones de la apertura (opcional)"
                    value={openingNotes}
                    onChange={(event) => setOpeningNotes(event.target.value)}
                  />
                </div>
                <Button
                  className="w-full"
                  onClick={() => void handleOpenSession()}
                  disabled={opening}
                >
                  {opening ? 'Abriendo…' : 'Abrir caja'}
                </Button>
              </div>
            </div>
          )}

          {/* ── Historial de sesiones ── */}
          <div className="rounded-lg border bg-card">
            <div className="border-b px-4 py-3">
              <h2 className="font-semibold">Historial de sesiones</h2>
              <p className="text-xs text-muted-foreground">
                Últimas aperturas y cierres de la caja.
              </p>
            </div>
            {history.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                Todavía no hay sesiones registradas.
              </p>
            ) : (
              <ul className="divide-y">
                {history.map((session) => {
                  const diff = session.differenceAmount;
                  return (
                    <li
                      key={session.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant="outline"
                            className={
                              session.status === 'OPEN'
                                ? 'border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-400'
                                : 'bg-muted text-muted-foreground'
                            }
                          >
                            {session.status === 'OPEN' ? 'Abierta' : 'Cerrada'}
                          </Badge>
                          <span className="text-sm font-medium">
                            {fmtDateTime(session.openedAt)}
                            {session.closedAt
                              ? ` → ${fmtDateTime(session.closedAt)}`
                              : ''}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Inicial {formatCurrency(session.openingAmount)}
                          {session.status === 'CLOSED' &&
                            session.expectedAmount !== null &&
                            session.closingAmount !== null && (
                              <>
                                {' '}
                                · Esperado{' '}
                                {formatCurrency(session.expectedAmount)} ·
                                Contado {formatCurrency(session.closingAmount)}
                              </>
                            )}
                        </p>
                      </div>
                      {session.status === 'CLOSED' && diff !== null && (
                        <span
                          className={`shrink-0 text-sm font-semibold tabular-nums ${
                            Math.abs(diff) < 0.01
                              ? 'text-muted-foreground'
                              : diff > 0
                                ? 'text-green-600'
                                : 'text-red-600'
                          }`}
                        >
                          {Math.abs(diff) < 0.01
                            ? 'Cuadre exacto'
                            : `${diff > 0 ? 'Sobrante' : 'Faltante'} ${formatCurrency(Math.abs(diff))}`}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}

      {/* Diálogos de cuadre */}
      {activeSession && summary && (
        <CloseSessionDialog
          open={closeOpen}
          onOpenChange={setCloseOpen}
          expectedAmount={summary.expected}
          onSubmit={handleCloseSession}
        />
      )}
      <MovementFormDialog
        open={movementOpen}
        onOpenChange={setMovementOpen}
        onSubmit={handleCreateMovement}
      />
    </div>
  );

  return <ConfigLayout sidebar={<ConfigSidebar />} main={main} />;
}
