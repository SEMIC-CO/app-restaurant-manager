/**
 * Formatos compartidos de los informes detallados: columnas de fecha/hora
 * y etiquetas de métodos de pago. Viven en su propio módulo para no mezclar
 * exportaciones de utilidades con el componente (fast refresh).
 */

/** `AAAA-MM-DD` → `DD/MM/AAAA` (columna de fecha de los informes). */
export function formatDay(day: string): string {
  const [year, month, date] = day.split('-');
  return `${date}/${month}/${year}`;
}

/** Fecha y hora locales de un ISO (columnas de fecha/hora de los informes). */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  const day = date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const time = date.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${day} · ${time}`;
}

/** Etiquetas en español de `invoices.payment_method` / `orders.payment_method`. */
export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  Cash: 'Efectivo',
  Card: 'Tarjeta',
  Transfer: 'Transferencia',
};

/** `['Cash', 'Transfer']` → `Efectivo, Transferencia`. */
export function paymentMethodsLabel(methods: string[]): string {
  return methods
    .map((method) => PAYMENT_METHOD_LABELS[method] ?? method)
    .join(', ');
}
