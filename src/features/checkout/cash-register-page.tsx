import * as React from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Banknote, ArrowLeft, Eye, LockOpen, Lock, Printer, CreditCard, Receipt } from 'lucide-react';
import { ConfigLayout } from '@/app/layout';
import { ConfigSidebar } from '@/components/common';
import {
  CloseSessionDialog,
  MovementFormDialog,
  PrintCuadreReport,
  PrintDigitalReport,
  loadMovementDetails,
  type CloseSessionFormData,
  type MovementDetailsMap,
  type MovementFormData,
  type PrintCuadreMode,
  type PrintCuadreReportData,
  type PrintDigitalReportData,
} from '@/components/cash-register';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import {
  cashRegisterService,
  invoiceService,
  orderService,
  productService,
} from '@/services';
import { useCashRegisterUiStore } from '@/store';
import { formatCurrency, formatOrderNumber } from '@/utils';
import type {
  ApiCashMovement,
  ApiCashRegister,
  ApiCashSession,
  ApiInvoice,
  ApiResponse,
  CashMovementType,
  CashRegisterCurrentState,
  CashSessionSummary,
} from '@/types';

function buildSummaryFromMovements(
  openingAmount: number,
  items: ApiCashMovement[],
): CashSessionSummary {
  let sales = 0;
  let income = 0;
  let deposits = 0;
  let refunds = 0;
  let expenses = 0;
  let withdrawals = 0;
  for (const m of items) {
    const amount = Number(m.amount);
    switch (m.movementType) {
      case 'SALE':
        sales += amount;
        break;
      case 'INCOME':
        income += amount;
        break;
      case 'CASH_DEPOSIT':
        deposits += amount;
        break;
      case 'REFUND':
        refunds += amount;
        break;
      case 'EXPENSE':
        expenses += amount;
        break;
      case 'CASH_WITHDRAWAL':
        withdrawals += amount;
        break;
    }
  }
  const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
  const expected = round2(
    openingAmount + sales + income + deposits - refunds - expenses - withdrawals,
  );
  return {
    sales: round2(sales),
    income: round2(income),
    deposits: round2(deposits),
    refunds: round2(refunds),
    expenses: round2(expenses),
    withdrawals: round2(withdrawals),
    expected,
  };
}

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
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const navState = location.state as {
    session?: ApiCashSession;
    from?: string;
  } | null;
  const queryRegisterId = Number(searchParams.get('registerId')) || null;
  const querySessionId = Number(searchParams.get('sessionId')) || null;
  const returnPath = navState?.from === '/reportes' ? '/reportes' : '/caja';

  const [state, setState] = React.useState<CashRegisterCurrentState | null>(
    null,
  );
  /** Cajas de la sede: alimenta el selector (solo se pinta si hay > 1). */
  const [mine, setMine] = React.useState<ApiCashRegister[]>([]);
  const [movements, setMovements] = React.useState<ApiCashMovement[]>([]);
  const [history, setHistory] = React.useState<ApiCashSession[]>([]);
  /** Facturas activas de la sesión abierta (alimentan digitales y tipo de pago). */
  const [sessionInvoices, setSessionInvoices] = React.useState<ApiInvoice[]>([]);
  /** Vista del listado de pagos digitales: normal o detallado. */
  const [digitalListMode, setDigitalListMode] = React.useState<'normal' | 'detailed'>('normal');
  /** Ítems reales del pedido para facturas digitales de Partes iguales / Monto libre. */
  const [digitalOrderDetails, setDigitalOrderDetails] = React.useState<
    Map<number, { orderNumber: string; items: Array<{ name: string; quantity: number; subtotal: number }> }>
  >(new Map());
  const [digitalDetailsLoading, setDigitalDetailsLoading] = React.useState(false);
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
  const [printDigitalData, setPrintDigitalData] =
    React.useState<PrintDigitalReportData | null>(null);
  const [printDialogTarget, setPrintDialogTarget] = React.useState<
    'movements' | 'digital' | null
  >(null);
  const [printFormat, setPrintFormat] = React.useState<'ticket' | 'normal'>(
    'ticket',
  );

  const openPrintDialog = (target: 'movements' | 'digital') => {
    setPrintFormat('ticket');
    setPrintDialogTarget(target);
  };

  const register = state?.register ?? null;
  const activeSession = state?.activeSession ?? null;
  const summary = state?.summary ?? null;
  const isViewingClosedSession =
    querySessionId !== null && activeSession?.status === 'CLOSED';

  /** Pagos digitales (Tarjeta / QR) de la sesión: solo informativo. */
  const digitalPayments = React.useMemo(
    () =>
      sessionInvoices.filter(
        (invoice) =>
          invoice.paymentMethod === 'Card' ||
          invoice.paymentMethod === 'Transfer',
      ),
    [sessionInvoices],
  );

  /** Modo de cobro (Partes iguales / Monto libre / Por platos) por número de factura. */
  const paymentModeByInvoiceNumber = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const invoice of sessionInvoices) {
      const items = invoice.items ?? [];
      if (items.length === 0) continue;
      const customItem = items.find((item) => item.orderItemId === null);
      if (customItem) {
        const label = customItem.productName.trim();
        if (/^partes iguales/i.test(label)) {
          map.set(invoice.invoiceNumber, label);
          continue;
        }
        if (/^monto libre/i.test(label)) {
          map.set(invoice.invoiceNumber, 'Monto libre');
          continue;
        }
      }
      if (items.some((item) => item.orderItemId !== null)) {
        map.set(invoice.invoiceNumber, 'Por platos');
      }
    }
    return map;
  }, [sessionInvoices]);

  /** Totales informativos de pagos digitales vigentes (excluye anuladas). */
  const activeDigitalPayments = React.useMemo(
    () => digitalPayments.filter((invoice) => invoice.status !== 'cancelled'),
    [digitalPayments],
  );
  const cardTotal = React.useMemo(
    () =>
      activeDigitalPayments
        .filter((invoice) => invoice.paymentMethod === 'Card')
        .reduce((sum, invoice) => sum + Number(invoice.total), 0),
    [activeDigitalPayments],
  );
  const qrTotal = React.useMemo(
    () =>
      activeDigitalPayments
        .filter((invoice) => invoice.paymentMethod === 'Transfer')
        .reduce((sum, invoice) => sum + Number(invoice.total), 0),
    [activeDigitalPayments],
  );

  /** Solo las sesiones de los últimos 7 días en el historial rápido del cuadre. */
  const recentHistory = React.useMemo(() => {
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return history.filter((session) => {
      const openedMs = new Date(session.openedAt).getTime();
      return Number.isFinite(openedMs) && openedMs >= cutoff;
    });
  }, [history]);

  /** Facturas activas de la sesión: alimentan Ingresos Digitales y tipo de cobro. */
  React.useEffect(() => {
    let active = true;
    void (async () => {
      if (!activeSession || !register) {
        setSessionInvoices([]);
        return;
      }
      try {
        const openedAt = new Date(activeSession.openedAt);
        const closedAt = activeSession.closedAt
          ? new Date(activeSession.closedAt)
          : null;
        const endDate = closedAt ?? new Date();
        // La API filtra `dateFrom`/`dateTo` como `CAST(:date AS date)` en UTC.
        // Se amplía ±1 día para evitar desfases horarios (p. ej. después de las
        // 19:00 en UTC-5) y luego se acota al rango exacto [openedAt, closedAt].
        const DAY_MS = 24 * 60 * 60 * 1000;
        const dateFrom = new Date(openedAt.getTime() - DAY_MS)
          .toISOString()
          .slice(0, 10);
        const dateTo = new Date(endDate.getTime() + DAY_MS)
          .toISOString()
          .slice(0, 10);

        const collected: ApiInvoice[] = [];
        for (let page = 1; page <= 10; page += 1) {
          const resp = await invoiceService.list({
            dateFrom,
            dateTo,
            page,
            limit: 100,
          });
          if (!active) return;
          if (resp.code !== 200) break;
          collected.push(...resp.data.items);
          if (page >= resp.data.totalPages) break;
        }

        const registerId = register.id;
        const openedMs = openedAt.getTime();
        const closedMs = closedAt ? closedAt.getTime() : null;
        setSessionInvoices(
          collected.filter((invoice) => {
            if ((invoice.cashRegisterId ?? 0) !== registerId) return false;
            const invoiceMs = new Date(invoice.invoiceDatetime).getTime();
            if (Number.isFinite(invoiceMs)) {
              if (invoiceMs < openedMs) return false;
              if (closedMs !== null && invoiceMs > closedMs) return false;
            }
            return true;
          }),
        );
      } catch {
        // Sin red se conserva el último estado.
      }
    })();
    return () => {
      active = false;
    };
  }, [activeSession, register]);

  /** Carga los productos reales del pedido para facturas digitales sin desglose por plato. */
  React.useEffect(() => {
    if (digitalListMode !== 'detailed' || digitalPayments.length === 0) return;

    const missingOrderIds = [
      ...new Set(
        digitalPayments
          .filter((inv) => {
            const items = inv.items ?? [];
            return (
              items.length === 0 ||
              items.every((item) => item.orderItemId === null)
            );
          })
          .map((inv) => inv.orderId)
          .filter((orderId) => !digitalOrderDetails.has(orderId)),
      ),
    ];
    if (missingOrderIds.length === 0) return;

    let active = true;
    setDigitalDetailsLoading(true);
    void (async () => {
      try {
        const responses = await Promise.all(
          missingOrderIds.map((orderId) => orderService.getById(orderId)),
        );
        if (!active) return;

        const needsProductMap = responses.some(
          (resp) =>
            resp.code === 200 &&
            resp.data.items.some((item) => !item.productName),
        );
        let nameByProduct: Map<number, string> | undefined;
        if (needsProductMap) {
          const products = await productService.listAll();
          if (!active) return;
          nameByProduct = new Map(products.map((p) => [p.id, p.name]));
        }

        setDigitalOrderDetails((prev) => {
          const next = new Map(prev);
          for (const resp of responses) {
            if (resp.code !== 200) continue;
            const order = resp.data;
            next.set(order.id, {
              orderNumber: order.orderNumber,
              items: order.items.map((item) => ({
                name:
                  item.productName ??
                  nameByProduct?.get(item.productId) ??
                  `Producto #${item.productId}`,
                quantity: item.quantity,
                subtotal: Number(item.subtotal),
              })),
            });
          }
          return next;
        });
      } catch {
        // Si falla la red, se conserva el detalle actual.
      } finally {
        if (active) setDigitalDetailsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [digitalListMode, digitalPayments, digitalOrderDetails]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const targetRegisterId = queryRegisterId ?? selectedRegisterId ?? undefined;
      const [mineResp, currentResp] = await Promise.all([
        cashRegisterService.listMine(),
        cashRegisterService.getCurrent(targetRegisterId),
      ]);
      if (mineResp.code === 200) setMine(mineResp.data);
      // Selección obsoleta (caja eliminada): se limpia y el efecto vuelve
      // a cargar con la caja por defecto de la sede.
      if (currentResp.code === 404 && !queryRegisterId && selectedRegisterId !== null) {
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
      const registerId = current.register.id;
      const sessionsResp = await cashRegisterService.listSessions(registerId, {
        limit: querySessionId ? 50 : 10,
      });
      const sessionsList =
        sessionsResp.code === 200 ? sessionsResp.data.items : [];
      setHistory(sessionsList);

      // Si viene `?sessionId=...` (p. ej. desde Reportes → Sesiones por Caja),
      // cargamos esa sesión concreta (abierta o cerrada) en lugar de la actual.
      let displaySession = current.activeSession;
      if (querySessionId !== null) {
        const matched =
          (current.activeSession?.id === querySessionId
            ? current.activeSession
            : null) ??
          sessionsList.find((s) => s.id === querySessionId) ??
          (navState?.session?.id === querySessionId ? navState.session : null);
        if (matched) {
          displaySession = matched;
        }
      }

      const movementsResp = displaySession
        ? await cashRegisterService.listMovements(registerId, displaySession.id, {
            limit: 100,
          })
        : null;
      const loadedMovements =
        movementsResp && movementsResp.code === 200
          ? movementsResp.data.items
          : [];
      setMovements(loadedMovements);

      const isCurrentActive =
        displaySession !== null &&
        current.activeSession?.id === displaySession.id &&
        current.summary !== null;
      const displaySummary = displaySession
        ? isCurrentActive
          ? current.summary
          : buildSummaryFromMovements(
              displaySession.openingAmount,
              loadedMovements,
            )
        : null;

      setState({
        ...current,
        activeSession: displaySession,
        summary: displaySummary,
      });

      // Al recargar la caja se vuelve al filtro por defecto.
      setDetails(new Map());
      setDigitalOrderDetails(new Map());
      setListMode('normal');
      setPrintData(null);
      setPrintDigitalData(null);
    } catch {
      toast({
        variant: 'warning',
        title: '❌ Error al cargar la caja',
        description: 'No se pudo conectar con el servidor.',
      });
    } finally {
      setLoading(false);
    }
  }, [queryRegisterId, querySessionId, selectedRegisterId, setSelectedRegisterId, navState?.session]);

  React.useEffect(() => {
    void load();
  }, [load]);

  /** Cambia la caja del selector: limpia cualquier sesión histórica y recarga. */
  const handleSelectRegister = (value: string) => {
    setSelectedRegisterId(Number(value));
    if (querySessionId !== null || queryRegisterId !== null) {
      navigate('/caja/cuadre', { replace: true });
    }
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

  /** Abre la vista de impresión (tira rollo 80 mm) con el modo actual. */
  const handleOpenPrint = () => {
    if (!register || !activeSession) return;
    setPrintDigitalData(null);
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

  /** Imprime Movimientos de la sesión en formato Normal (tabla hoja completa / PDF). */
  const handlePrintMovementsNormal = () => {
    if (!register || !activeSession) return;
    const mode = listMode;
    let totalInflow = 0;
    let totalOutflow = 0;
    const rowsHtml = movements
      .map((movement) => {
        const inflow = INFLOW_TYPES.has(movement.movementType);
        if (inflow) totalInflow += Number(movement.amount);
        else totalOutflow += Number(movement.amount);

        const detail = mode === 'detailed' ? details.get(movement.id) : undefined;
        const invoiceNumber =
          movement.movementType === 'SALE' || movement.movementType === 'REFUND'
            ? (movement.description ?? '')
                .replace(/^(Venta|Devolución)\s+/i, '')
                .trim()
            : '';
        const paymentMode = invoiceNumber
          ? paymentModeByInvoiceNumber.get(invoiceNumber)
          : undefined;
        const detailRows =
          detail && detail.items.length > 0
            ? `<ul class="items">
                ${detail.items
                  .map(
                    (item) => `<li>
                      ${item.quantity} × ${escapeHtml(item.name)} – ${formatCurrency(item.subtotal)}
                    </li>`,
                  )
                  .join('')}
              </ul>`
            : '';

        return `<tr>
          <td>
            <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;font-size:11px;margin-bottom:2px;">
              <span class="badge ${inflow ? 'badge-in' : 'badge-out'}">${escapeHtml(MOVEMENT_LABELS[movement.movementType])}</span>
              ${paymentMode ? `<span class="badge-mode">${escapeHtml(paymentMode)}</span>` : ''}
              <span style="color:#111827;font-size:13px;">${escapeHtml(movement.description || 'Sin descripción')}</span>
            </div>
            ${detailRows}
          </td>
          <td style="font-size:11px;color:#6b7280;vertical-align:top;">
            ${movement.createdAt ? new Date(movement.createdAt).toLocaleString('es-ES') : ''}
            ${movement.referenceId ? ` · Ref. ${escapeHtml(movement.referenceId)}` : ''}
            ${detail?.orderNumber ? ` · Pedido ${escapeHtml(formatOrderNumber(detail.orderNumber))}` : ''}
          </td>
          <td style="font-size:13px;font-weight:700;color:${inflow ? '#047857' : '#b91c1c'};text-align:right;vertical-align:top;white-space:nowrap;">
            ${inflow ? '+' : '−'} ${formatCurrency(Number(movement.amount))}
          </td>
        </tr>`;
      })
      .join('');

    const expected = summary?.expected ?? activeSession.expectedAmount ?? 0;
    const html = `<!doctype html>
      <html lang="es">
        <head>
          <meta charset="UTF-8" />
          <title>Movimientos de la sesión - ${escapeHtml(register.name)}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; padding: 20px; color: #111827; }
            h2 { font-size: 16px; margin: 0 0 4px 0; }
            p.sub { font-size: 12px; color: #6b7280; margin: 0 0 12px 0; }
            .summary { display: flex; flex-wrap: wrap; gap: 16px; font-size: 12px; margin-bottom: 14px; padding: 10px 12px; border: 1px solid #e5e7eb; border-radius: 6px; background: #f9fafb; }
            table { width: 100%; border-collapse: collapse; font-size: 13px; }
            th { text-align: left; font-size: 11px; text-transform: uppercase; color: #6b7280; padding: 8px; border-bottom: 1px solid #e5e7eb; }
            td { padding: 8px; border-bottom: 1px solid #e5e7eb; }
            .total-row { font-weight: 700; color: #111827; }
            .badge { border-radius: 3px; padding: 1px 6px; font-size: 10px; font-weight: 700; text-transform: uppercase; }
            .badge-in { border: 1px solid #a7f3d0; background: #ecfdf5; color: #047857; }
            .badge-out { border: 1px solid #fecaca; background: #fef2f2; color: #b91c1c; }
            .badge-mode { border: 1px solid #e5e7eb; background: #f3f4f6; color: #374151; border-radius: 3px; padding: 1px 6px; font-size: 10px; font-weight: 600; }
            .items { margin: 4px 0 0 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 6px; }
            .items li { font-size: 11px; border: 1px solid #e5e7eb; border-radius: 4px; padding: 2px 6px; background: #fff; }
            .no-data { text-align: center; color: #6b7280; padding: 20px; }
            .print-btn { margin-top: 16px; padding: 6px 12px; cursor: pointer; }
            @media print { .print-btn { display: none; } }
          </style>
        </head>
        <body>
          <h2>Movimientos de la sesión · ${escapeHtml(register.name)} (${escapeHtml(register.code)})</h2>
          <p class="sub">
            Listado ${mode === 'detailed' ? 'Detallado' : 'Normal'} · Apertura ${escapeHtml(fmtDateTime(activeSession.openedAt))}${
              activeSession.closedAt ? ` · Cierre ${escapeHtml(fmtDateTime(activeSession.closedAt))}` : ' · Sesión abierta'
            }
          </p>
          <div class="summary">
            <span><strong>Inicial:</strong> ${formatCurrency(activeSession.openingAmount)}</span>
            <span><strong>Entradas:</strong> + ${formatCurrency(totalInflow)}</span>
            <span><strong>Salidas:</strong> − ${formatCurrency(totalOutflow)}</span>
            <span><strong>Esperado en caja:</strong> ${formatCurrency(expected)}</span>
          </div>
          <table>
            <thead>
              <tr>
                <th style="width:52%;">Movimiento / Descripción</th>
                <th style="width:28%;">Fecha · Ref.</th>
                <th style="text-align:right;">Monto</th>
              </tr>
            </thead>
            <tbody>
              ${movements.length === 0 ? `<tr><td colspan="3" class="no-data">Aún no hay movimientos en esta sesión.</td></tr>` : rowsHtml}
              <tr class="total-row">
                <td>Esperado en caja</td>
                <td></td>
                <td style="text-align:right;">${formatCurrency(expected)}</td>
              </tr>
            </tbody>
          </table>
          <button class="print-btn" onclick="window.print()">Imprimir</button>
          <script>window.addEventListener('load', function () { window.print(); });</script>
        </body>
      </html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const printWindow = window.open(url, '_blank');
    if (!printWindow) {
      URL.revokeObjectURL(url);
      return;
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  /** Abre la vista previa en formato rollo 80 mm (ticketera) para Ingresos Digitales. */
  const handleOpenPrintDigitalTicket = () => {
    if (!register || !activeSession) return;
    setPrintData(null);
    setPrintDigitalData({
      mode: digitalListMode,
      register: {
        id: register.id,
        name: register.name,
        code: register.code,
      },
      session: {
        status: activeSession.status,
        openedAt: activeSession.openedAt,
        closedAt: activeSession.closedAt,
      },
      cardTotal,
      qrTotal,
      activeCount: activeDigitalPayments.length,
      entries: digitalPayments.map((invoice) => {
        const hasRealInvoiceItems = (invoice.items ?? []).some(
          (item) => item.orderItemId !== null,
        );
        const orderDetail = !hasRealInvoiceItems
          ? digitalOrderDetails.get(invoice.orderId)
          : undefined;
        const resolvedItems = hasRealInvoiceItems
          ? (invoice.items ?? []).map((item) => ({
              name: item.productName,
              quantity: item.quantity,
              subtotal: Number(item.subtotal),
            }))
          : (orderDetail?.items ?? []);
        return {
          id: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          customerName: invoice.customerName ?? null,
          paymentMethod: invoice.paymentMethod === 'Card' ? 'Card' : 'Transfer',
          paymentMode: paymentModeByInvoiceNumber.get(invoice.invoiceNumber),
          orderNumber: orderDetail?.orderNumber,
          isCancelled: invoice.status === 'cancelled',
          total: Number(invoice.total),
          invoiceDatetime: invoice.invoiceDatetime,
          items: digitalListMode === 'detailed' ? resolvedItems : [],
        };
      }),
      generatedAt: new Date().toISOString(),
    });
  };

  /** Imprime solo la sección de Ingresos Digitales. */
  const handlePrintDigital = () => {
    const mode = digitalListMode;
    const rowsHtml = digitalPayments
      .map((invoice) => {
        const isCard = invoice.paymentMethod === 'Card';
        const isCancelled = invoice.status === 'cancelled';
        const paymentMode = paymentModeByInvoiceNumber.get(
          invoice.invoiceNumber,
        );
        const hasRealInvoiceItems = (invoice.items ?? []).some(
          (item) => item.orderItemId !== null,
        );
        const orderDetail = !hasRealInvoiceItems
          ? digitalOrderDetails.get(invoice.orderId)
          : undefined;
        const resolvedItems = hasRealInvoiceItems
          ? (invoice.items ?? []).map((item) => ({
              name: item.productName,
              quantity: item.quantity,
              subtotal: Number(item.subtotal),
            }))
          : (orderDetail?.items ?? []);
        const detailRows =
          mode === 'detailed' && resolvedItems.length > 0
            ? `<ul class="items">
                ${resolvedItems
                  .map(
                    (item) => `<li>
                      ${item.quantity} × ${escapeHtml(item.name)} – ${formatCurrency(item.subtotal)}
                    </li>`
                  )
                  .join('')}
              </ul>`
            : '';
        return `<tr>
          <td>
            <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;font-size:11px;text-transform:uppercase;color:#6b7280;margin-bottom:2px;">
              <span class="badge">${isCard ? 'Tarjeta' : 'QR'}</span>
              ${isCancelled ? `<span style="border:1px solid #fecaca;background:#fef2f2;color:#b91c1c;border-radius:3px;padding:1px 6px;font-size:10px;font-weight:700;">Anulada</span>` : ''}
              ${paymentMode ? `<span style="border:1px solid #e5e7eb;background:#f3f4f6;color:#374151;border-radius:3px;padding:1px 6px;font-size:10px;font-weight:600;text-transform:none;">${escapeHtml(paymentMode)}</span>` : ''}
              <span style="${isCancelled ? 'text-decoration:line-through;' : ''}">Factura ${escapeHtml(invoice.invoiceNumber ?? '')}${
                invoice.customerName ? ` · ${escapeHtml(invoice.customerName)}` : ''
              }</span>
            </div>
            ${detailRows}
          </td>
          <td style="font-size:11px;color:#6b7280;vertical-align:top;">
            ${invoice.invoiceDatetime ? new Date(invoice.invoiceDatetime).toLocaleString('es-ES') : ''}
            · Ref. #${invoice.id}
          </td>
          <td style="font-size:13px;font-weight:700;color:${isCancelled ? '#b91c1c' : '#047857'};text-align:right;vertical-align:top;white-space:nowrap;${isCancelled ? 'text-decoration:line-through;' : ''}">
            ${isCancelled ? '−' : '+'} ${formatCurrency(Number(invoice.total))}
          </td>
        </tr>`;
      })
      .join('');

    const html = `<!doctype html>
      <html lang="es">
        <head>
          <meta charset="UTF-8" />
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
            .items { margin: 4px 0 0 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 6px; }
            .items li { font-size: 11px; border: 1px solid #e5e7eb; border-radius: 4px; padding: 2px 6px; background: #fff; }
            .no-data { text-align: center; color: #6b7280; padding: 20px; }
            .print-btn { margin-top: 16px; padding: 6px 12px; cursor: pointer; }
            @media print { .print-btn { display: none; } }
          </style>
        </head>
        <body>
          <h2>Ingresos Digitales</h2>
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
              ${digitalPayments.length === 0 ? `<tr><td colspan="3" class="no-data">Aún no hay pagos digitales en esta sesión.</td></tr>` : rowsHtml}
              <tr class="total-row">
                <td>Total digital</td>
                <td></td>
                <td style="text-align:right;">+ ${formatCurrency(cardTotal + qrTotal)}</td>
              </tr>
            </tbody>
          </table>
          <button class="print-btn" onclick="window.print()">Imprimir</button>
          <script>window.addEventListener('load', function () { window.print(); });</script>
        </body>
      </html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const printWindow = window.open(url, '_blank');
    if (!printWindow) {
      URL.revokeObjectURL(url);
      return;
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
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
              activeSession && activeSession.status === 'OPEN'
                ? 'border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-400'
                : 'bg-muted text-muted-foreground'
            }
          >
            {activeSession && activeSession.status === 'OPEN' ? (
              <span className="flex items-center gap-1">
                <LockOpen className="h-3 w-3" /> Caja abierta
              </span>
            ) : (
              <span className="flex items-center gap-1">
                <Lock className="h-3 w-3" />{' '}
                {isViewingClosedSession ? 'Sesión cerrada' : 'Caja cerrada'}
              </span>
            )}
          </Badge>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => navigate(returnPath)}
          >
            <ArrowLeft className="h-4 w-4" />
            {returnPath === '/reportes' ? 'Volver a Reportes' : 'Volver a Caja'}
          </Button>
          {register && activeSession && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => openPrintDialog('movements')}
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
      ) : printDigitalData ? (
        <PrintDigitalReport
          data={printDigitalData}
          onPrint={() => window.print()}
          onClose={() => setPrintDigitalData(null)}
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
                      {isViewingClosedSession ? (
                        <>
                          Sesión histórica #{activeSession.id} ·{' '}
                          {fmtDateTime(activeSession.openedAt)}
                          {activeSession.closedAt
                            ? ` → ${fmtDateTime(activeSession.closedAt)}`
                            : ''}
                        </>
                      ) : (
                        <>
                          Sesión abierta desde{' '}
                          {fmtDateTime(activeSession.openedAt)}
                        </>
                      )}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Monto inicial{' '}
                      <span className="font-medium text-foreground">
                        {formatCurrency(activeSession.openingAmount)}
                      </span>
                      {isViewingClosedSession &&
                        activeSession.closingAmount !== null && (
                          <>
                            {' '}
                            · Contado al cierre{' '}
                            <span className="font-medium text-foreground">
                              {formatCurrency(activeSession.closingAmount)}
                            </span>
                          </>
                        )}
                      {isViewingClosedSession &&
                        activeSession.differenceAmount !== null && (
                          <>
                            {' '}
                            ·{' '}
                            <span
                              className={
                                Math.abs(activeSession.differenceAmount) < 0.01
                                  ? 'font-medium text-muted-foreground'
                                  : activeSession.differenceAmount > 0
                                    ? 'font-medium text-green-600'
                                    : 'font-medium text-red-600'
                              }
                            >
                              {Math.abs(activeSession.differenceAmount) < 0.01
                                ? 'Cuadre exacto'
                                : `${
                                    activeSession.differenceAmount > 0
                                      ? 'Sobrante'
                                      : 'Faltante'
                                  } ${formatCurrency(
                                    Math.abs(activeSession.differenceAmount),
                                  )}`}
                            </span>
                          </>
                        )}
                      {activeSession.openingNotes
                        ? ` · ${activeSession.openingNotes}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {isViewingClosedSession ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate('/caja/cuadre', { replace: true })}
                      >
                        Ver sesión actual
                      </Button>
                    ) : (
                      <>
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
                      </>
                    )}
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
                      {activeDigitalPayments.length} cobro{
                        activeDigitalPayments.length === 1 ? '' : 's'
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
                      onClick={() => openPrintDialog('movements')}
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
                      const invoiceNumber =
                        movement.movementType === 'SALE' ||
                        movement.movementType === 'REFUND'
                          ? (movement.description ?? '')
                              .replace(/^(Venta|Devolución)\s+/i, '')
                              .trim()
                          : '';
                      const paymentMode = invoiceNumber
                        ? paymentModeByInvoiceNumber.get(invoiceNumber)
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
                                {paymentMode && (
                                  <Badge
                                    variant="secondary"
                                    className="px-2 py-0.5 text-[10px]"
                                  >
                                    {paymentMode}
                                  </Badge>
                                )}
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
                      onClick={() => openPrintDialog('digital')}
                      disabled={digitalDetailsLoading}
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
                      const isCancelled = invoice.status === 'cancelled';
                      const paymentMode = paymentModeByInvoiceNumber.get(
                        invoice.invoiceNumber,
                      );
                      const hasRealInvoiceItems = (invoice.items ?? []).some(
                        (item) => item.orderItemId !== null,
                      );
                      const orderDetail = !hasRealInvoiceItems
                        ? digitalOrderDetails.get(invoice.orderId)
                        : undefined;
                      const detailItems = hasRealInvoiceItems
                        ? (invoice.items ?? []).map((item) => ({
                            name: item.productName,
                            quantity: item.quantity,
                            subtotal: Number(item.subtotal),
                          }))
                        : (orderDetail?.items ?? []);
                      return (
                        <li
                          key={invoice.id}
                          className={`px-4 py-3 ${isCancelled ? 'opacity-75' : ''}`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge
                                  variant="outline"
                                  className="px-2 py-0.5 text-[10px] uppercase border-blue-500/30 bg-blue-50/10 text-blue-700 dark:text-blue-400"
                                >
                                  {isCard ? 'Tarjeta' : 'QR'}
                                </Badge>
                                {isCancelled && (
                                  <Badge
                                    variant="outline"
                                    className="px-2 py-0.5 text-[10px] uppercase border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400"
                                  >
                                    Anulada
                                  </Badge>
                                )}
                                {paymentMode && (
                                  <Badge
                                    variant="secondary"
                                    className="px-2 py-0.5 text-[10px]"
                                  >
                                    {paymentMode}
                                  </Badge>
                                )}
                                <span
                                  className={`truncate text-sm ${
                                    isCancelled ? 'line-through text-muted-foreground' : ''
                                  }`}
                                >
                                  Factura {invoice.invoiceNumber}{invoice.customerName ? ` · ${invoice.customerName}` : ''}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {invoice.invoiceDatetime
                                  ? fmtDateTime(invoice.invoiceDatetime)
                                  : ''}{' '}
                                · Ref. #{invoice.id}
                                {orderDetail?.orderNumber
                                  ? ` · Pedido ${formatOrderNumber(orderDetail.orderNumber)}`
                                  : ''}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 font-semibold tabular-nums ${
                                isCancelled
                                  ? 'line-through text-red-600'
                                  : 'text-green-600'
                              }`}
                            >
                              {isCancelled ? '−' : '+'} {formatCurrency(Number(invoice.total))}
                            </span>
                          </div>

                          {/* Detalle: ítems reales del pedido bajo cada ingreso digital */}
                          {digitalListMode === 'detailed' && (
                            <div className="mt-2 ml-1 border-l-2 border-muted pl-3">
                              {detailItems.length > 0 ? (
                                <ul className="space-y-1">
                                  {detailItems.map((item, index) => (
                                    <li
                                      key={`${invoice.id}-${index}`}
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
                              ) : (
                                <p className="text-xs text-muted-foreground">
                                  {digitalDetailsLoading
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

          {/* ── Historial de sesiones (últimos 7 días) ── */}
          <div className="rounded-lg border bg-card">
            <div className="border-b px-4 py-3">
              <h2 className="font-semibold">Historial de sesiones</h2>
              <p className="text-xs text-muted-foreground">
                Aperturas y cierres de los últimos 7 días.
              </p>
            </div>
            {recentHistory.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                No hay sesiones registradas en los últimos 7 días.
              </p>
            ) : (
              <ul className="divide-y">
                {recentHistory.map((session) => {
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
                      <div className="flex flex-wrap items-center gap-3">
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
                        {register && (
                          <Button
                            variant={
                              activeSession?.id === session.id
                                ? 'secondary'
                                : 'outline'
                            }
                            size="sm"
                            className="gap-1.5"
                            onClick={() =>
                              navigate(
                                `/caja/cuadre?registerId=${register.id}&sessionId=${session.id}`,
                                { state: { session, from: navState?.from } },
                              )
                            }
                          >
                            <Eye className="h-4 w-4" />
                            {activeSession?.id === session.id
                              ? 'Viendo'
                              : 'Ver cuadre'}
                          </Button>
                        )}
                      </div>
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

      {/* Selector de formato para imprimir Movimientos de la sesión o Ingresos Digitales */}
      <Dialog
        open={printDialogTarget !== null}
        onOpenChange={(open) => {
          if (!open) setPrintDialogTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {printDialogTarget === 'digital'
                ? 'Imprimir ingresos digitales'
                : 'Imprimir movimientos de la sesión'}
            </DialogTitle>
            <DialogDescription>
              Elige el formato de impresión para el reporte (
              {(printDialogTarget === 'digital' ? digitalListMode : listMode) ===
              'detailed'
                ? 'Detallado'
                : 'Normal'}
              ).
            </DialogDescription>
          </DialogHeader>

          <div
            className="grid gap-3 py-2"
            role="radiogroup"
            aria-label="Formato de impresión"
          >
            <button
              type="button"
              role="radio"
              aria-checked={printFormat === 'ticket'}
              onClick={() => setPrintFormat('ticket')}
              className={`flex items-start gap-3 rounded-lg border p-3 text-left transition ${
                printFormat === 'ticket'
                  ? 'border-primary bg-primary/5 ring-1 ring-primary'
                  : 'hover:bg-muted/50'
              }`}
            >
              <Receipt className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="text-sm font-medium">Imprimir por ticketera</p>
                <p className="text-xs text-muted-foreground">
                  Formato rollo térmico (80 mm) para impresora POS.
                </p>
              </div>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={printFormat === 'normal'}
              onClick={() => setPrintFormat('normal')}
              className={`flex items-start gap-3 rounded-lg border p-3 text-left transition ${
                printFormat === 'normal'
                  ? 'border-primary bg-primary/5 ring-1 ring-primary'
                  : 'hover:bg-muted/50'
              }`}
            >
              <Printer className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <p className="text-sm font-medium">Normal</p>
                <p className="text-xs text-muted-foreground">
                  Formato tabla en hoja completa / PDF en una nueva pestaña.
                </p>
              </div>
            </button>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPrintDialogTarget(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              className="gap-1.5"
              onClick={() => {
                const target = printDialogTarget;
                setPrintDialogTarget(null);
                if (target === 'digital') {
                  if (printFormat === 'ticket') {
                    handleOpenPrintDigitalTicket();
                  } else {
                    handlePrintDigital();
                  }
                } else if (target === 'movements') {
                  if (printFormat === 'ticket') {
                    handleOpenPrint();
                  } else {
                    handlePrintMovementsNormal();
                  }
                }
              }}
            >
              <Printer className="h-4 w-4" />
              Imprimir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );

  return <ConfigLayout sidebar={<ConfigSidebar />} main={main} />;
}
