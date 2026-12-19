import * as React from 'react';
import { ConfigLayout } from '@/app/layout';
import { ConfigSidebar } from '@/components/common';
import {
  CashRegisterFormDialog,
  NO_CASHIER_USER,
  type CashRegisterFormData,
} from '@/components/cash-register';
import {
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@/components/ui';
import { toast } from '@/hooks';
import { cashRegisterService, headquarterService, profileService, userService } from '@/services';
import type {
  ApiResponse,
  ApiCashRegister,
  ApiProfile,
  ApiUser,
  Headquarters,
} from '@/types';
import { Banknote, ChevronLeft, ChevronRight, Pencil, Plus, Search } from 'lucide-react';

const REGISTERS_PAGE_SIZE = 10;

/** Perfil de caja (SYSTEM `CAJA`): de ahí salen los usuarios asignables. */
const CASHIER_PROFILE_NAME = 'CAJA';

const ALL_HEADQUARTERS = 'all';

function apiErrorMessage(resp: ApiResponse<unknown>, fallback: string): string {
  const data: unknown = resp.data;
  if (Array.isArray(data)) return data.join(', ');
  return resp.msg || fallback;
}

/**
 * Configuración → Cajas (`/configuracion/cajas`): cajas físicas de TODAS
 * las sedes de la empresa. Alta/edición por sede (nombre, código,
 * descripción), usuario asignado del perfil CAJA y activar/desactivar con
 * switch (una caja desactivada no admite abrir sesión en el cuadre).
 */
export function CashRegistersListPage() {
  const [registers, setRegisters] = React.useState<ApiCashRegister[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [headquarterFilter, setHeadquarterFilter] = React.useState(ALL_HEADQUARTERS);
  const [loading, setLoading] = React.useState(true);

  const [headquarters, setHeadquarters] = React.useState<Headquarters[]>([]);
  const [cashierUsers, setCashierUsers] = React.useState<ApiUser[]>([]);

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ApiCashRegister | null>(null);

  const isFirstLoad = React.useRef(true);

  const loadRegisters = React.useCallback(
    async (targetPage: number, targetSearch: string, hqFilter: string) => {
      setLoading(true);
      try {
        const resp = await cashRegisterService.list({
          page: targetPage,
          limit: REGISTERS_PAGE_SIZE,
          search: targetSearch || undefined,
          headquarterId:
            hqFilter === ALL_HEADQUARTERS ? undefined : Number(hqFilter),
        });
        if (resp.code === 200) {
          setRegisters(resp.data.items);
          setTotal(resp.data.total);
          setPage(resp.data.page);
          setTotalPages(resp.data.totalPages);
        } else {
          toast({
            variant: 'warning',
            title: '❌ Error al cargar cajas',
            description: apiErrorMessage(resp, 'No se pudieron cargar las cajas.'),
          });
        }
      } catch {
        toast({
          variant: 'warning',
          title: '❌ Error al cargar cajas',
          description: 'No se pudo conectar con el servidor.',
        });
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  /** Sedes de la empresa + usuarios con perfil CAJA (para los selectores). */
  const loadCatalogs = React.useCallback(async () => {
    try {
      const [hqResp, usersResp, profilesResp] = await Promise.all([
        headquarterService.list({ limit: 100 }),
        userService.list({ limit: 100 }),
        profileService.list(),
      ]);

      if (hqResp.code === 200) setHeadquarters(hqResp.data.items);

      const cajaProfileId =
        profilesResp.code === 200
          ? (profilesResp.data as ApiProfile[]).find(
              (profile) => profile.profile === CASHIER_PROFILE_NAME,
            )?.id
          : undefined;
      if (usersResp.code === 200) {
        setCashierUsers(
          cajaProfileId === undefined
            ? []
            : usersResp.data.items.filter(
                (user) => user.profileId === cajaProfileId,
              ),
        );
      }
    } catch {
      toast({
        variant: 'warning',
        title: '❌ Error al cargar catálogos',
        description: 'No se pudieron cargar sedes o usuarios.',
      });
    }
  }, []);

  React.useEffect(() => {
    void loadRegisters(1, '', ALL_HEADQUARTERS);
    void loadCatalogs();
  }, [loadRegisters, loadCatalogs]);

  // Búsqueda con debounce (patrón de TablesListPage).
  React.useEffect(() => {
    if (isFirstLoad.current) {
      isFirstLoad.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void loadRegisters(1, search, headquarterFilter);
    }, 400);
    return () => clearTimeout(timer);
  }, [search, headquarterFilter, loadRegisters]);

  const refresh = React.useCallback(
    async (targetPage: number) => {
      await loadRegisters(targetPage, search, headquarterFilter);
    },
    [loadRegisters, search, headquarterFilter],
  );

  const handleCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const handleEdit = (cashRegister: ApiCashRegister) => {
    setEditing(cashRegister);
    setDialogOpen(true);
  };

  const handleSubmitDialog = async (data: CashRegisterFormData) => {
    const isEdit = Boolean(editing);
    const payload = {
      name: data.name.trim(),
      code: data.code.trim().toUpperCase(),
      description: data.description.trim() || null,
      assignedUserId:
        data.assignedUserId === NO_CASHIER_USER
          ? null
          : Number(data.assignedUserId),
    };

    const resp = isEdit
      ? await cashRegisterService.update(editing!.id, payload)
      : await cashRegisterService.create({
          ...payload,
          headquarterId: data.headquarterId,
        });

    if (resp.code === 200 || resp.code === 201) {
      toast({
        variant: 'success',
        title: isEdit ? '✅ Caja actualizada' : '✅ Caja creada',
        description: isEdit
          ? 'La caja se ha actualizado correctamente.'
          : 'La caja se ha creado correctamente.',
      });
      await refresh(isEdit ? page : 1);
    } else {
      const message = apiErrorMessage(
        resp,
        'Ocurrió un error al guardar la caja.',
      );
      toast({
        variant: 'warning',
        title: isEdit ? '❌ Error al actualizar caja' : '❌ Error al crear caja',
        description: message,
      });
      throw new Error(message);
    }
  };

  const handleToggleStatus = async (cashRegister: ApiCashRegister, active: boolean) => {
    const resp = await cashRegisterService.update(cashRegister.id, {
      isActive: active,
    });
    if (resp.code === 200) {
      toast({
        variant: 'success',
        title: active ? '✅ Caja activada' : '✅ Caja desactivada',
        description: `La caja "${cashRegister.name}" ahora está ${active ? 'activa' : 'desactivada'}.`,
      });
      await refresh(page);
    } else {
      toast({
        variant: 'warning',
        title: '❌ Error al cambiar el estado',
        description: apiErrorMessage(resp, 'No se pudo cambiar el estado de la caja.'),
      });
    }
  };

  const headquarterName = (headquarterId: number) =>
    headquarters.find((hq) => hq.id === headquarterId)?.name ??
    `Sede #${headquarterId}`;

  const userName = (userId: number | null) => {
    if (userId === null) return null;
    const user = cashierUsers.find((candidate) => candidate.id === userId);
    return user ? user.name : `Usuario #${userId}`;
  };

  return (
    <ConfigLayout
      sidebar={<ConfigSidebar />}
      main={
        <div className="space-y-6">
          <div className="border-b bg-background px-6 py-4 rounded-lg">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <h1 className="text-2xl font-semibold tracking-tight">Cajas</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Administra las cajas físicas por sede: crear, asignar usuario
                  del perfil CAJA y activar o desactivar
                </p>
              </div>
              <Button className="shrink-0 gap-2" onClick={handleCreate}>
                <Plus className="h-4 w-4" />
                Nueva Caja
              </Button>
            </div>

            <div className="flex flex-wrap gap-3">
              <div className="relative min-w-[220px] flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Buscar caja por nombre o código..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="pl-10"
                />
              </div>
              <Select value={headquarterFilter} onValueChange={setHeadquarterFilter}>
                <SelectTrigger className="w-full sm:w-56" aria-label="Filtrar por sede">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_HEADQUARTERS}>Todas las sedes</SelectItem>
                  {headquarters.map((hq) => (
                    <SelectItem key={hq.id} value={String(hq.id)}>
                      {hq.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="border-b bg-muted/50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Caja
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Sede
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Usuario asignado
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Estado
                      </th>
                      <th className="px-6 py-3 text-center text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {loading && registers.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-8 text-center text-muted-foreground">
                          Cargando cajas...
                        </td>
                      </tr>
                    ) : registers.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-8 text-center text-muted-foreground">
                          {search || headquarterFilter !== ALL_HEADQUARTERS
                            ? 'No hay cajas que coincidan con el filtro'
                            : 'No hay cajas registradas'}
                        </td>
                      </tr>
                    ) : (
                      registers.map((cashRegister) => {
                        const assigned = userName(cashRegister.assignedUserId);
                        return (
                          <tr key={cashRegister.id} className="hover:bg-muted/50">
                            <td className="px-6 py-4">
                              <span className="flex items-center gap-2 font-medium">
                                <Banknote className="h-4 w-4 text-primary" />
                                {cashRegister.name}
                              </span>
                              <span className="ml-6 text-xs text-muted-foreground">
                                {cashRegister.code}
                                {cashRegister.description
                                  ? ` · ${cashRegister.description}`
                                  : ''}
                              </span>
                            </td>
                            <td className="px-6 py-4">
                              {headquarterName(cashRegister.headquarterId)}
                            </td>
                            <td className="px-6 py-4">
                              {assigned ? (
                                <Badge variant="secondary">{assigned}</Badge>
                              ) : (
                                <span className="text-sm text-muted-foreground">
                                  Sin asignar
                                </span>
                              )}
                            </td>
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-2">
                                <Switch
                                  checked={cashRegister.isActive}
                                  onCheckedChange={(checked: boolean) =>
                                    void handleToggleStatus(cashRegister, checked)
                                  }
                                  aria-label={
                                    cashRegister.isActive
                                      ? 'Desactivar caja'
                                      : 'Activar caja'
                                  }
                                />
                                <span
                                  className={
                                    cashRegister.isActive
                                      ? 'text-sm text-green-600 dark:text-green-400'
                                      : 'text-sm text-muted-foreground'
                                  }
                                >
                                  {cashRegister.isActive ? 'Activa' : 'Inactiva'}
                                </span>
                              </div>
                            </td>
                            <td className="px-6 py-4">
                              <div className="flex items-center justify-center">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleEdit(cashRegister)}
                                  className="h-8 w-8"
                                  title="Editar caja"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between border-t px-6 py-4">
                <p className="text-sm text-muted-foreground">
                  Mostrando {registers.length} de {total} cajas
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => void loadRegisters(page - 1, search, headquarterFilter)}
                    disabled={page <= 1 || loading}
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </Button>
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((target) => (
                    <Button
                      key={target}
                      variant={target === page ? 'default' : 'ghost'}
                      size="icon"
                      onClick={() => void loadRegisters(target, search, headquarterFilter)}
                      className="h-8 w-8"
                    >
                      {target}
                    </Button>
                  ))}
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => void loadRegisters(page + 1, search, headquarterFilter)}
                    disabled={page >= totalPages || loading}
                  >
                    <ChevronRight className="h-5 w-5" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <CashRegisterFormDialog
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            register={editing}
            headquarters={headquarters}
            cashierUsers={cashierUsers}
            onSubmit={handleSubmitDialog}
          />
        </div>
      }
    />
  );
}
