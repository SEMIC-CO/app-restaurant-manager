import {
  DetailReportSection,
  type DetailReportColumn,
} from './detail-report-section';
import { formatDay } from './detail-report-format';
import { reportService } from '@/services';
import { formatCurrency } from '@/utils';
import type { ProductDailyRow, ProductsDailyReport } from '@/types';

const columns: Array<DetailReportColumn<ProductDailyRow>> = [
  { header: 'Fecha', cell: (row) => formatDay(row.day) },
  { header: 'Producto', cell: (row) => row.name },
  {
    header: 'Categoría',
    cell: (row) => row.categoryName ?? 'Sin categoría',
  },
  { header: 'Unidades', align: 'right', cell: (row) => row.units },
  {
    header: 'Ingresos',
    align: 'right',
    cell: (row) => formatCurrency(row.revenue),
  },
];

/**
 * Informe detallado de productos consumidos día a día: una fila por producto
 * y día del rango, con fila de totales y descarga en CSV.
 */
export function ProductsDailyReportSection() {
  return (
    <DetailReportSection<ProductDailyRow, ProductsDailyReport['totals']>
      title="Productos Consumidos por Día"
      description="Detalle día a día de lo que se consumió (pedidos no cancelados)"
      fileName="productos-consumidos-por-dia"
      columns={columns}
      totalsCells={(totals) => [
        null,
        null,
        'Total del período',
        totals.units,
        formatCurrency(totals.revenue),
      ]}
      fetchReport={(range) => reportService.getProductsDailyReport(range)}
      buildCsv={(report) => [
        ['Fecha', 'Producto', 'Categoría', 'Unidades', 'Ingresos'],
        ...report.rows.map((row) => [
          formatDay(row.day),
          row.name,
          row.categoryName ?? 'Sin categoría',
          row.units,
          row.revenue,
        ]),
        [],
        ['Total', '', '', report.totals.units, report.totals.revenue],
      ]}
      emptyText="Sin consumo en el período."
    />
  );
}
