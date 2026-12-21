import { Clock, Calendar, CalendarDays, CalendarRange, Search, User } from 'lucide-react';
import { Input } from '@/components/ui';
import { useCurrentHeadquarter } from '@/hooks';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store';

interface PeriodFilter {
  id: string;
  label: string;
  icon: React.ReactNode;
}

interface BillingSidebarProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  activePeriod: string;
  onPeriodChange: (periodId: string) => void;
  /** Rango del filtro "Personalizado" (AAAA-MM-DD, vacío = sin límite). */
  dateFrom?: string;
  dateTo?: string;
  onDateFromChange?: (value: string) => void;
  onDateToChange?: (value: string) => void;
  /**
   * `inline` = panel de filtros DENTRO del contenido (móvil/tablet, donde el
   * aside lateral no se pinta): sin cabecera ni pie, períodos en 2 columnas.
   */
  variant?: 'sidebar' | 'inline';
}

const periodFilters: PeriodFilter[] = [
  { id: 'today', label: 'Hoy', icon: <Clock className="h-4 w-4" /> },
  { id: 'week', label: 'Esta Semana', icon: <Calendar className="h-4 w-4" /> },
  { id: 'month', label: 'Este Mes', icon: <CalendarDays className="h-4 w-4" /> },
  { id: 'custom', label: 'Personalizado', icon: <CalendarRange className="h-4 w-4" /> },
];

/**
 * Sidebar for billing page with search and period filters
 */
export function BillingSidebar({ 
  searchQuery, 
  onSearchChange, 
  activePeriod, 
  onPeriodChange,
  dateFrom = '',
  dateTo = '',
  onDateFromChange,
  onDateToChange,
  variant = 'sidebar',
}: BillingSidebarProps) {
  const inline = variant === 'inline';
  const headquarter = useCurrentHeadquarter();
  const user = useAuthStore((state) => state.user);
  const businessLabel = headquarter?.name ?? 'RestoBar Manager';
  const userLabel = user?.name ?? user?.email ?? 'Usuario';

  return (
    <div
      className={cn(
        'flex flex-col bg-primary text-primary-foreground',
        inline ? 'overflow-hidden rounded-xl' : 'h-full',
      )}
    >
      {/* Header */}
      <div className={cn('flex items-center gap-3 p-6', inline && 'hidden')}>
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
          <Clock className="h-5 w-5" />
        </div>
        <span className="text-lg font-semibold">Historial</span>
      </div>

      {/* Search */}
      <div className={cn('px-4 pb-4', inline && 'px-3 pb-2 pt-3')}>
        <p
          className={cn(
            'mb-2 text-xs font-medium uppercase opacity-80',
            inline && 'hidden',
          )}
        >
          Buscar Factura
        </p>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary-foreground/60 pointer-events-none z-10" />
          <Input
            type="search"
            placeholder="Nº de factura..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className={cn(
              'h-10 w-full bg-white/20 pl-10 pr-3 text-sm placeholder:text-primary-foreground/60 focus:bg-white/30 border-0 text-primary-foreground',
              inline && 'h-8 text-[13px]',
            )}
          />
        </div>
      </div>

      {/* Period filters */}
      <div className={cn('px-4', inline && 'px-3 pb-3', !inline && 'flex-1')}>
        <p
          className={cn(
            'mb-3 text-xs font-medium uppercase opacity-80',
            inline && 'mb-2 text-[11px]',
          )}
        >
          Período
        </p>
        <div
          className={cn(
            'space-y-2',
            inline && 'grid grid-cols-2 gap-1.5 space-y-0',
          )}
        >
          {periodFilters.map((filter) => (
            <button
              key={filter.id}
              onClick={() => onPeriodChange(filter.id)}
              className={cn(
                'flex w-full items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-colors',
                activePeriod === filter.id
                  ? 'bg-white text-primary'
                  : 'bg-white/10 hover:bg-white/20',
                inline &&
                  'h-8 justify-center gap-1.5 px-2 py-0 text-center text-[13px]',
              )}
            >
              {filter.icon}
              {filter.label}
            </button>
          ))}
        </div>

        {/* Rango de fechas del filtro "Personalizado" */}
        {activePeriod === 'custom' && (
          <div
            className={cn(
              'mt-4 space-y-2 rounded-lg bg-white/10 p-3',
              inline && 'mt-2 space-y-1.5 p-2.5',
            )}
          >
            <p
              className={cn(
                'text-xs font-medium uppercase opacity-80',
                inline && 'text-[11px]',
              )}
            >
              Rango de fechas
            </p>
            <label className="block text-xs opacity-80">
              Desde
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => onDateFromChange?.(e.target.value)}
                className={cn(
                  'mt-1 h-9 w-full border-0 bg-white/20 text-sm text-primary-foreground [color-scheme:dark] focus:bg-white/30',
                  inline && 'mt-0.5 h-8 text-[13px]',
                )}
              />
            </label>
            <label className="block text-xs opacity-80">
              Hasta
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => onDateToChange?.(e.target.value)}
                className={cn(
                  'mt-1 h-9 w-full border-0 bg-white/20 text-sm text-primary-foreground [color-scheme:dark] focus:bg-white/30',
                  inline && 'mt-0.5 h-8 text-[13px]',
                )}
              />
            </label>
          </div>
        )}
      </div>

      {/* User info at bottom */}
      <div
        className={cn(
          'mt-auto border-t border-white/20 p-4',
          inline && 'hidden',
        )}
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
            <User className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-medium" title={businessLabel}>
              {businessLabel}
            </p>
            <p className="truncate text-sm opacity-80" title={userLabel}>
              {userLabel}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
