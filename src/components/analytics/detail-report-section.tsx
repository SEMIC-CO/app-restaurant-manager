import * as React from 'react';
import { Download, Printer, RefreshCw } from 'lucide-react';
import { AnalyticsFilters } from './analytics-filters';
import { Button, Card, Input, Label } from '@/components/ui';
import { toast } from '@/hooks';
import { downloadCsv, formatRangeLabel, toISODate } from '@/utils';
import type { ApiResponse } from '@/types';

type PeriodId = 'today' | 'week' | 'month' | 'custom';

const timeFilters = [
  { id: 'today', label: 'Hoy' },
  { id: 'week', label: 'Esta Semana' },
  { id: 'month', label: 'Este Mes' },
  { id: 'custom', label: '📅 Personalizado' },
];

/**
 * Rango de fechas del período activo (misma semántica que Reportes:
 * "Hoy" = día actual, "Esta Semana" = últimos 7 días, "Este Mes" = desde
 * el día 1; vacío = todo el histórico).
 */
function getPeriodRange(
  period: PeriodId,
  dateFrom: string,
  dateTo: string,
): { dateFrom?: string; dateTo?: string } {
  const now = new Date();
  switch (period) {
    case 'today': {
      const today = toISODate(now);
      return { dateFrom: today, dateTo: today };
    }
    case 'week': {
      const from = new Date(now);
      from.setDate(from.getDate() - 6);
      return { dateFrom: toISODate(from), dateTo: toISODate(now) };
    }
    case 'month': {
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      return { dateFrom: toISODate(from), dateTo: toISODate(now) };
    }
    default:
      return { dateFrom: dateFrom || undefined, dateTo: dateTo || undefined };
  }
}

function apiErrorMessage(resp: ApiResponse<unknown>, fallback: string): string {
  const data: unknown = resp.data;
  if (Array.isArray(data)) return data.join(', ');
  return resp.msg || fallback;
}

/** Columna de la tabla de un informe detallado. */
export interface DetailReportColumn<T> {
  header: string;
  align?: 'left' | 'right';
  /** Contenido de la celda para una fila. */
  cell: (row: T) => React.ReactNode;
}

/** Forma común de respuesta de los informes detallados. */
export interface DetailReportData<T, TTotals> {
  range: { dateFrom: string | null; dateTo: string | null };
  rows: T[];
  totals: TTotals;
}

interface DetailReportSectionProps<T, TTotals> {
  title: string;
  description: string;
  /** Nombre base del CSV descargado (sin extensión). */
  fileName: string;
  columns: Array<DetailReportColumn<T>>;
  /** Celdas de la fila de totales alineadas a `columns`; `null` = celda vacía. */
  totalsCells: (totals: TTotals) => Array<React.ReactNode | null>;
  /** Consulta del informe para el rango elegido. */
  fetchReport: (range: {
    dateFrom?: string;
    dateTo?: string;
  }) => Promise<ApiResponse<DetailReportData<T, TTotals>>>;
  /**
   * Filas del cuerpo del CSV (sin la línea de título, que añade el
   * componente). Debe terminar con la fila de totales.
   */
  buildCsv: (
    report: DetailReportData<T, TTotals>,
  ) => Array<Array<string | number>>;
  emptyText?: string;
}

/**
 * Sección genérica de informe detallado dentro de `/reportes`: filtros de
 * período (hoy/semana/mes/rango), tabla con fila de totales al final y
 * descarga en CSV. Cada informe concreto solo define columnas, totales y
 * cómo se arma su CSV; la carga es perezosa (solo al entrar en la pestaña).
 */
export function DetailReportSection<T, TTotals>({
  title,
  description,
  fileName,
  columns,
  totalsCells,
  fetchReport,
  buildCsv,
  emptyText = 'Sin datos en el período.',
}: DetailReportSectionProps<T, TTotals>) {
  const [activeFilter, setActiveFilter] = React.useState<PeriodId>('today');
  const [dateFrom, setDateFrom] = React.useState('');
  const [dateTo, setDateTo] = React.useState('');
  const [report, setReport] = React.useState<DetailReportData<T, TTotals> | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);

  const range = React.useMemo(
    () => getPeriodRange(activeFilter, dateFrom, dateTo),
    [activeFilter, dateFrom, dateTo],
  );

  /** Descarta respuestas obsoletas cuando el rango cambia a mitad de vuelo. */
  const requestSeq = React.useRef(0);

  const load = React.useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    try {
      const resp = await fetchReport(range);
      if (seq !== requestSeq.current) return; // respuesta obsoleta
      if (resp.code === 200 && resp.data) {
        setReport(resp.data);
      } else {
        toast({
          variant: 'warning',
          title: '❌ Error al cargar el reporte',
          description: apiErrorMessage(resp, 'No se pudieron cargar los datos.'),
        });
      }
    } catch {
      if (seq !== requestSeq.current) return;
      toast({
        variant: 'warning',
        title: '❌ Error al cargar el reporte',
        description: 'No se pudo conectar con el servidor.',
      });
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [fetchReport, range]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleExportCsv = () => {
    if (!report) return;

    const rows: Array<Array<string | number>> = [
      [title, formatRangeLabel(report.range)],
      [],
      ...buildCsv(report),
    ];

    downloadCsv(fileName, [title], rows);
    toast({
      title: '📥 Reporte exportado',
      description: 'Archivo CSV descargado.',
    });
  };

  const rows = report?.rows ?? [];
  const totals = report?.totals;
  const totalsRow = totals ? totalsCells(totals) : null;

  return (
    <div className="space-y-6">
      {/* Header de la sección */}
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="gap-2"
            onClick={() => void load()}
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </Button>
          <Button
            variant="outline"
            className="gap-2"
            onClick={handleExportCsv}
            disabled={!report}
          >
            <Download className="h-4 w-4" />
            Descargar CSV
          </Button>
          <Button
            variant="outline"
            className="gap-2"
            onClick={() => window.print()}
            disabled={!report}
          >
            <Printer className="h-4 w-4" />
            Imprimir / PDF
          </Button>
        </div>
      </div>

      {/* Filtros de período */}
      <div className="space-y-3 print:hidden">
        <AnalyticsFilters
          filters={timeFilters}
          activeFilter={activeFilter}
          onFilterChange={(filterId) => setActiveFilter(filterId as PeriodId)}
        />

        {activeFilter === 'custom' && (
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label
                htmlFor={`${fileName}-date-from`}
                className="text-xs text-muted-foreground"
              >
                Desde
              </Label>
              <Input
                id={`${fileName}-date-from`}
                type="date"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
                className="w-44"
              />
            </div>
            <div className="space-y-1">
              <Label
                htmlFor={`${fileName}-date-to`}
                className="text-xs text-muted-foreground"
              >
                Hasta
              </Label>
              <Input
                id={`${fileName}-date-to`}
                type="date"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
                className="w-44"
              />
            </div>
          </div>
        )}
      </div>

      {loading && !report ? (
        <p className="py-16 text-center text-sm text-muted-foreground">
          Cargando reporte…
        </p>
      ) : report ? (
        <Card className="report-print overflow-hidden">
          {/* Al imprimir, la tabla debe salir entera (sin recorte de scroll). */}
          <div className="max-h-[32rem] overflow-y-auto print:max-h-none print:overflow-visible">
            <table className="w-full">
              <thead className="sticky top-0 border-b bg-muted/50">
                <tr>
                  {columns.map((column) => (
                    <th
                      key={column.header}
                      className={`px-4 py-3 text-xs font-medium uppercase text-muted-foreground ${
                        column.align === 'right' ? 'text-right' : 'text-left'
                      }`}
                    >
                      {column.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.length === 0 && (
                  <tr>
                    <td
                      colSpan={columns.length}
                      className="px-4 py-10 text-center text-sm text-muted-foreground"
                    >
                      {emptyText}
                    </td>
                  </tr>
                )}
                {rows.map((row, index) => (
                  <tr key={index} className="hover:bg-muted/20">
                    {columns.map((column) => (
                      <td
                        key={column.header}
                        className={`px-4 py-3 text-sm ${
                          column.align === 'right' ? 'text-right' : 'text-left'
                        }`}
                      >
                        {column.cell(row)}
                      </td>
                    ))}
                  </tr>
                ))}
                {totalsRow && rows.length > 0 && (
                  <tr className="bg-muted/30 font-semibold">
                    {totalsRow.map((cell, index) => (
                      <td
                        key={index}
                        className={`px-4 py-3 text-sm ${
                          columns[index]?.align === 'right'
                            ? 'text-right'
                            : 'text-left'
                        }`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <p className="py-16 text-center text-sm text-muted-foreground">
          No hay datos para mostrar.
        </p>
      )}
    </div>
  );
}
