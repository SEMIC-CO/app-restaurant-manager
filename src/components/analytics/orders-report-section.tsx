import {
  DetailReportSection,
  type DetailReportColumn,
} from './detail-report-section';
import { formatDateTime, paymentMethodsLabel } from './detail-report-format';
import { ORDER_STATUS_BADGE_CLASSES, ORDER_STATUS_LABELS } from '@/components/pos';
import { cn } from '@/lib/utils';
import { reportService } from '@/services';
import { formatCurrency } from '@/utils';
import type { OrderReportRow, OrderStatus, OrdersReport } from '@/types';

function statusLabel(status: string): string {
  return ORDER_STATUS_LABELS[status as OrderStatus] ?? status;
}

const columns: Array<DetailReportColumn<OrderReportRow>> = [
  {
    header: 'Pedido',
    cell: (row) => <span className="font-mono">{row.orderNumber}</span>,
  },
  { header: 'Fecha y hora', cell: (row) => formatDateTime(row.orderDatetime) },
  { header: 'Mesa', cell: (row) => row.tableName ?? '—' },
  { header: 'Cliente', cell: (row) => row.customerName ?? '—' },
  { header: 'Platos', align: 'right', cell: (row) => row.itemCount },
  {
    header: 'Estado',
    cell: (row) => (
      <span
        className={cn(
          'inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium',
          ORDER_STATUS_BADGE_CLASSES[row.status as OrderStatus] ?? '',
        )}
      >
        {statusLabel(row.status)}
      </span>
    ),
  },
  {
    header: 'Factura(s)',
    cell: (row) =>
      row.invoices.length > 0 ? (
        <span className="font-mono">{row.invoices.join(', ')}</span>
      ) : (
        '—'
      ),
  },
  {
    header: 'Pago',
    cell: (row) => paymentMethodsLabel(row.paymentMethods) || '—',
  },
  { header: 'Caja', cell: (row) => row.cashRegisterName ?? '—' },
  {
    header: 'Total',
    align: 'right',
    cell: (row) => formatCurrency(row.total),
  },
];

/**
 * Informe de pedidos del período: pedido, fecha/hora, mesa, cliente, valor,
 * factura(s) generada(s) y caja. Los cancelados se muestran marcados y no
 * suman en los totales.
 */
export function OrdersReportSection() {
  return (
    <DetailReportSection<OrderReportRow, OrdersReport['totals']>
      title="Pedidos"
      description="Cada pedido con su mesa, hora, valor, factura generada y caja"
      fileName="reporte-pedidos"
      columns={columns}
      totalsCells={(totals) => [
        `Total: ${totals.orders} ${totals.orders === 1 ? 'pedido' : 'pedidos'}${
          totals.cancelled > 0
            ? ` · ${totals.cancelled} ${
                totals.cancelled === 1 ? 'cancelado' : 'cancelados'
              }`
            : ''
        }`,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        formatCurrency(totals.total),
      ]}
      fetchReport={(range) => reportService.getOrdersReport(range)}
      buildCsv={(report) => [
        [
          'Pedido',
          'Fecha y hora',
          'Mesa',
          'Cliente',
          'Estado',
          'Platos',
          'Factura(s)',
          'Método(s) de pago',
          'Caja',
          'Subtotal',
          'Descuento',
          'Total',
        ],
        ...report.rows.map((row) => [
          row.orderNumber,
          formatDateTime(row.orderDatetime),
          row.tableName ?? '—',
          row.customerName ?? '—',
          statusLabel(row.status),
          row.itemCount,
          row.invoices.join(', ') || '—',
          paymentMethodsLabel(row.paymentMethods) || '—',
          row.cashRegisterName ?? '—',
          row.subtotal,
          row.discount,
          row.total,
        ]),
        [],
        [
          'Total',
          '',
          '',
          '',
          '',
          report.totals.orders,
          '',
          '',
          '',
          '',
          '',
          report.totals.total,
        ],
      ]}
      emptyText="Sin pedidos en el período."
    />
  );
}
