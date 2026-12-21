import {
  DetailReportSection,
  type DetailReportColumn,
} from './detail-report-section';
import { formatDateTime } from './detail-report-format';
import { reportService } from '@/services';
import { formatCurrency } from '@/utils';
import type { ConsumedItemRow, ConsumedItemsReport } from '@/types';

const columns: Array<DetailReportColumn<ConsumedItemRow>> = [
  { header: 'Fecha y hora', cell: (row) => formatDateTime(row.orderDatetime) },
  {
    header: 'Pedido',
    cell: (row) => <span className="font-mono">{row.orderNumber}</span>,
  },
  { header: 'Mesa', cell: (row) => row.tableName ?? '—' },
  { header: 'Plato', cell: (row) => row.productName },
  {
    header: 'Categoría',
    cell: (row) => row.categoryName ?? 'Sin categoría',
  },
  { header: 'Cantidad', align: 'right', cell: (row) => row.quantity },
  {
    header: 'Precio',
    align: 'right',
    cell: (row) => formatCurrency(row.unitPrice),
  },
  {
    header: 'Importe',
    align: 'right',
    cell: (row) => formatCurrency(row.subtotal),
  },
];

/**
 * Informe de platos consumidos: una fila por renglón (pedido no cancelado),
 * con fecha/hora, pedido, mesa, plato, cantidad, precio unitario e importe.
 */
export function ConsumedItemsReportSection() {
  return (
    <DetailReportSection<ConsumedItemRow, ConsumedItemsReport['totals']>
      title="Platos Consumidos"
      description="Cada plato consumido con su fecha, pedido, mesa e importe (pedidos no cancelados)"
      fileName="reporte-platos-consumidos"
      columns={columns}
      totalsCells={(totals) => [
        null,
        null,
        null,
        'Total del período',
        null,
        totals.units,
        null,
        formatCurrency(totals.amount),
      ]}
      fetchReport={(range) => reportService.getConsumedItemsReport(range)}
      buildCsv={(report) => [
        [
          'Fecha y hora',
          'Pedido',
          'Mesa',
          'Plato',
          'Categoría',
          'Cantidad',
          'Precio unitario',
          'Importe',
        ],
        ...report.rows.map((row) => [
          formatDateTime(row.orderDatetime),
          row.orderNumber,
          row.tableName ?? '—',
          row.productName,
          row.categoryName ?? 'Sin categoría',
          row.quantity,
          row.unitPrice,
          row.subtotal,
        ]),
        [],
        [
          'Total',
          '',
          '',
          '',
          '',
          report.totals.units,
          '',
          report.totals.amount,
        ],
      ]}
      emptyText="Sin consumo en el período."
    />
  );
}
