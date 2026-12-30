import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Eye, RefreshCw } from 'lucide-react';
import {
  Badge,
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui';
import { toast } from '@/hooks';
import { cashRegisterService } from '@/services';
import { downloadCsv, formatCurrency, toISODate } from '@/utils';
import type { ApiCashRegister, ApiCashSession } from '@/types';

interface SessionRow extends ApiCashSession {
  registerName: string;
}

function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Sección de Reportes → "Sesiones por Caja".
 *
 * Lista el historial de aperturas y cierres de las cajas de la sede con
 * filtro por caja y rango de fechas, con la misma presentación que el
 * historial del Cuadre de caja y un botón "Ver cuadre" para abrir la vista
 * de Cuadre de caja cargada con esa sesión específica.
 */
export function CashSessionsReportSection() {
  const navigate = useNavigate();
  const [registers, setRegisters] = useState<ApiCashRegister[]>([]);
  const [selectedRegister, setSelectedRegister] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const mineResp = await cashRegisterService.listMine();
      if (mineResp.code !== 200) {
        toast({
          variant: 'warning',
          title: '❌ Error al cargar cajas',
          description: mineResp.msg || 'No se pudieron consultar las cajas.',
        });
        return;
      }

      const list = mineResp.data;
      setRegisters(list);

      if (list.length === 0) {
        setSessions([]);
        return;
      }

      const targetRegisters =
        selectedRegister === 'all'
          ? list
          : list.filter((reg) => String(reg.id) === selectedRegister);

      const responses = await Promise.all(
        targetRegisters.map(async (reg) => {
          const resp = await cashRegisterService.listSessions(reg.id, {
            page: 1,
            limit: 50,
          });
          if (resp.code !== 200) return [] as SessionRow[];
          return resp.data.items.map((session) => ({
            ...session,
            registerName: reg.name,
          }));
        }),
      );

      const merged = responses
        .flat()
        .sort(
          (a, b) =>
            new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime(),
        );
      setSessions(merged);
    } catch {
      toast({
        variant: 'warning',
        title: '❌ Error al cargar sesiones',
        description: 'No se pudo conectar con el servidor.',
      });
    } finally {
      setLoading(false);
    }
  }, [selectedRegister]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredSessions = useMemo(() => {
    return sessions.filter((session) => {
      const openedDate = toISODate(new Date(session.openedAt));
      if (dateFrom && openedDate < dateFrom) return false;
      if (dateTo && openedDate > dateTo) return false;
      return true;
    });
  }, [sessions, dateFrom, dateTo]);

  const handleViewCuadre = (session: SessionRow) => {
    const reg = registers.find((r) => r.id === session.cashRegisterId) ?? null;
    navigate(
      `/caja/cuadre?registerId=${session.cashRegisterId}&sessionId=${session.id}`,
      {
        state: {
          session,
          register: reg,
          from: '/reportes',
        },
      },
    );
  };

  const handleExportCsv = () => {
    if (filteredSessions.length === 0) {
      toast({
        variant: 'warning',
        title: 'Sin sesiones para exportar',
        description: 'No hay sesiones en el filtro actual.',
      });
      return;
    }
    downloadCsv(
      `sesiones-caja-${toISODate(new Date())}`,
      [
        'Sesión',
        'Caja',
        'Estado',
        'Apertura',
        'Cierre',
        'Inicial',
        'Esperado',
        'Contado',
        'Diferencia',
      ],
      filteredSessions.map((s) => [
        s.id,
        s.registerName,
        s.status === 'OPEN' ? 'Abierta' : 'Cerrada',
        fmtDateTime(s.openedAt),
        s.closedAt ? fmtDateTime(s.closedAt) : '',
        s.openingAmount,
        s.expectedAmount ?? '',
        s.closingAmount ?? '',
        s.differenceAmount ?? '',
      ]),
    );
  };

  return (
    <div className="space-y-4">
      {/* Filtros: Caja + fechas + acciones */}
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border bg-card p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="report-cash-register" className="text-xs text-muted-foreground">
              Caja
            </Label>
            <Select value={selectedRegister} onValueChange={setSelectedRegister}>
              <SelectTrigger id="report-cash-register" className="w-52">
                <SelectValue placeholder="Todas las cajas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las cajas</SelectItem>
                {registers.map((reg) => (
                  <SelectItem key={reg.id} value={String(reg.id)}>
                    {reg.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="sessions-date-from" className="text-xs text-muted-foreground">
              Desde
            </Label>
            <Input
              id="sessions-date-from"
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              className="w-40"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="sessions-date-to" className="text-xs text-muted-foreground">
              Hasta
            </Label>
            <Input
              id="sessions-date-to"
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
              className="w-40"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => void load()}
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={handleExportCsv}
            disabled={loading || filteredSessions.length === 0}
          >
            <Download className="h-4 w-4" />
            Exportar CSV
          </Button>
        </div>
      </div>

      {/* Historial de sesiones (mismo estilo que Cuadre de caja) */}
      <div className="rounded-lg border bg-card">
        <div className="border-b px-4 py-3">
          <h2 className="font-semibold">Historial de sesiones</h2>
          <p className="text-xs text-muted-foreground">
            Aperturas y cierres de caja. Haz clic en &ldquo;Ver cuadre&rdquo; para
            consultar los movimientos e ingresos digitales de esa sesión.
          </p>
        </div>

        {loading ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            Cargando sesiones de caja…
          </p>
        ) : filteredSessions.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            No se encontraron sesiones con los filtros seleccionados.
          </p>
        ) : (
          <ul className="divide-y">
            {filteredSessions.map((session) => {
              const diff = session.differenceAmount;
              return (
                <li
                  key={`${session.cashRegisterId}-${session.id}`}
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
                      <Badge variant="secondary" className="text-[11px]">
                        {session.registerName}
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
                            · Esperado {formatCurrency(session.expectedAmount)}{' '}
                            · Contado {formatCurrency(session.closingAmount)}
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
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => handleViewCuadre(session)}
                    >
                      <Eye className="h-4 w-4" />
                      Ver cuadre
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
