import { apiFetch } from './useFetch';
import { buildQuery } from './query-utils';
import type {
  ApiResponse,
  ConsumedItemsReport,
  DashboardReport,
  FinancialReport,
  OrdersReport,
  ProductsDailyReport,
  SalesReport,
} from '@/types';

interface SalesReportParams {
  /** Fecha inicial `AAAA-MM-DD` (inclusive). */
  dateFrom?: string;
  /** Fecha final `AAAA-MM-DD` (inclusive). */
  dateTo?: string;
}

type DetailReportParams = SalesReportParams;

/**
 * Servicio de reportes — espejo de ReportsController (`GET /reports/sales`
 * y `GET /reports/dashboard`).
 */
class ReportService {
  async getSalesReport(
    params: SalesReportParams = {},
  ): Promise<ApiResponse<SalesReport>> {
    return apiFetch<ApiResponse<SalesReport>>(
      `reports/sales${buildQuery({
        dateFrom: params.dateFrom,
        dateTo: params.dateTo,
      })}`,
      { method: 'GET' },
    );
  }

  /**
   * Reporte financiero del rango: ingresos (facturas cobradas: `pending` +
   * `emitted`, por método de pago), egresos (nómina + compras + gastos
   * operativos) y ganancia neta.
   */
  async getFinancialReport(
    params: SalesReportParams = {},
  ): Promise<ApiResponse<FinancialReport>> {
    return apiFetch<ApiResponse<FinancialReport>>(
      `reports/financial${buildQuery({
        dateFrom: params.dateFrom,
        dateTo: params.dateTo,
      })}`,
      { method: 'GET' },
    );
  }

  /**
   * Dashboard del día: KPIs con comparativa al día anterior, pedidos
   * activos, salón, alertas y últimos pedidos.
   *
   * `date` es la fecha **local** del cliente (`AAAA-MM-DD`); si no se envía,
   * el backend usa la del servidor.
   */
  async getDashboard(date?: string): Promise<ApiResponse<DashboardReport>> {
    return apiFetch<ApiResponse<DashboardReport>>(
      `reports/dashboard${buildQuery({ date })}`,
      { method: 'GET' },
    );
  }

  /**
   * Productos consumidos día a día: una fila por producto y día del rango
   * (pedidos no cancelados), con totales del período.
   */
  async getProductsDailyReport(
    params: DetailReportParams = {},
  ): Promise<ApiResponse<ProductsDailyReport>> {
    return apiFetch<ApiResponse<ProductsDailyReport>>(
      `reports/products-daily${buildQuery({
        dateFrom: params.dateFrom,
        dateTo: params.dateTo,
      })}`,
      { method: 'GET' },
    );
  }

  /**
   * Pedidos del rango (incluidos cancelados): pedido, fecha/hora, mesa,
   * cliente, valor, factura(s) generada(s) y caja.
   */
  async getOrdersReport(
    params: DetailReportParams = {},
  ): Promise<ApiResponse<OrdersReport>> {
    return apiFetch<ApiResponse<OrdersReport>>(
      `reports/orders${buildQuery({
        dateFrom: params.dateFrom,
        dateTo: params.dateTo,
      })}`,
      { method: 'GET' },
    );
  }

  /**
   * Platos consumidos del rango (pedidos no cancelados): una fila por
   * renglón con fecha/hora, pedido, mesa, plato, cantidad, precio e importe.
   */
  async getConsumedItemsReport(
    params: DetailReportParams = {},
  ): Promise<ApiResponse<ConsumedItemsReport>> {
    return apiFetch<ApiResponse<ConsumedItemsReport>>(
      `reports/items${buildQuery({
        dateFrom: params.dateFrom,
        dateTo: params.dateTo,
      })}`,
      { method: 'GET' },
    );
  }
}

export const reportService = new ReportService();
