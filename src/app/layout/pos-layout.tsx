import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface POSLayoutProps {
  main: ReactNode;
  sidebar: ReactNode;
  /**
   * Barra inferior fija bajo el área principal (junto al scroll, no dentro):
   * resúmenes tipo "total vendido" al estilo de Facturación.
   */
  footer?: ReactNode;
  /**
   * Banner derecho un poco más ancho (420px): Pedidos (listado y
   * creación) y Caja — así las opciones de propina del ticket caben en
   * una sola línea. El resto usa el estándar de 380px.
   */
  wide?: boolean;
}

/**
 * POS-specific layout (Punto de venta / Caja / Mesas).
 * Solo contiene el contenido interno (NO trae header).
 * El header (AppHeader) lo pone el wrapper superior (TablesPage / POSPage)
 * para evitar duplicados cuando la página ya trae sidebar izq.
 */
export function POSLayout({ main, sidebar, footer, wide = false }: POSLayoutProps) {
  return (
    <div className="flex flex-1 overflow-hidden min-h-0 relative">
      {/* Columna izquierda: main scrolleable + footer (si la página lo trae) */}
      <div
        className={cn(
          'flex min-h-0 min-w-0 flex-1 flex-col',
          wide ? 'lg:mr-[420px]' : 'lg:mr-[380px]',
        )}
      >
        <main className="min-w-0 flex-1 overflow-auto p-6">{main}</main>
        {footer ? <footer className="flex-shrink-0">{footer}</footer> : null}
      </div>

      {/* Order ticket sidebar - fixed on desktop right side, below AppHeader (60px) */}
      <aside
        className={cn(
          'fixed bottom-0 right-0 top-[60px] hidden border-l bg-card lg:block z-40',
          wide ? 'w-[420px]' : 'w-[380px]',
        )}
      >
        {sidebar}
      </aside>
    </div>
  );
}
