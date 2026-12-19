import * as React from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@/components/ui';
import type { ApiCashRegister, ApiUser, Headquarters } from '@/types';

/** Sentinel para "sin usuario asignado" (Radix Select no admite value vacío). */
export const NO_CASHIER_USER = 'none';

const cashRegisterSchema = z.object({
  headquarterId: z
    .number({ message: 'Selecciona la sede' })
    .int('Selecciona la sede')
    .min(1, 'Selecciona la sede'),
  name: z
    .string()
    .min(2, 'El nombre debe tener al menos 2 caracteres')
    .max(100, 'Máximo 100 caracteres'),
  code: z
    .string()
    .min(2, 'El código debe tener al menos 2 caracteres')
    .max(30, 'Máximo 30 caracteres'),
  description: z.string().max(500, 'Máximo 500 caracteres'),
  assignedUserId: z.string(),
});

export type CashRegisterFormData = z.infer<typeof cashRegisterSchema>;

interface CashRegisterFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Caja en edición; sin ella, el diálogo opera en modo creación. */
  register?: ApiCashRegister | null;
  /** Sedes de la empresa (selector). */
  headquarters: Headquarters[];
  /** Usuarios con perfil CAJA (selector de asignado). */
  cashierUsers: ApiUser[];
  onSubmit: (values: CashRegisterFormData) => Promise<void>;
}

/**
 * Formulario de caja (react-hook-form + zod + shadcn), patrón de
 * `ExpenseFormDialog`. La sede solo se elige al crear (los UNIQUE son por
 * sede y cambiarla rompería el vínculo con sus sesiones). El usuario
 * asignado usa el sentinel `none` = sin asignar.
 */
export function CashRegisterFormDialog({
  open,
  onOpenChange,
  register,
  headquarters,
  cashierUsers,
  onSubmit,
}: CashRegisterFormDialogProps) {
  const {
    register: registerField,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
    setValue,
    control,
  } = useForm<CashRegisterFormData>({
    resolver: zodResolver(cashRegisterSchema),
    defaultValues: {
      headquarterId: 0,
      name: '',
      code: '',
      description: '',
      assignedUserId: NO_CASHIER_USER,
    },
  });

  React.useEffect(() => {
    if (open) {
      reset({
        headquarterId: register?.headquarterId ?? 0,
        name: register?.name ?? '',
        code: register?.code ?? '',
        description: register?.description ?? '',
        assignedUserId:
          register?.assignedUserId != null
            ? String(register.assignedUserId)
            : NO_CASHIER_USER,
      });
    }
  }, [open, register, reset]);

  // `useWatch` (no `watch`): suscripciones estables sin el aviso de
  // React Compiler sobre funciones no memoizables de react-hook-form.
  const selectedHeadquarter = useWatch({ control, name: 'headquarterId' });
  const selectedUserId = useWatch({ control, name: 'assignedUserId' });
  const watchedName = useWatch({ control, name: 'name' });

  /**
   * El campo código está OCULTO: se rellena con el nombre. En edición solo
   * se sincroniza si el nombre cambió, para no reescribir el código
   * existente al abrir el diálogo. El slice(0, 30) respeta el límite del
   * backend (`code` máx. 30).
   */
  React.useEffect(() => {
    if (register && watchedName === register.name) return;
    setValue('code', watchedName.slice(0, 30));
  }, [watchedName, register, setValue]);

  const handleFormSubmit = async (values: CashRegisterFormData) => {
    await onSubmit(values);
    // Cierra solo si onSubmit NO lanzó (patrón de TableFormDialog: el
    // error se propaga para que el diálogo permanezca abierto).
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {register ? 'Editar Caja' : 'Nueva Caja'}
          </DialogTitle>
          <DialogDescription>
            {register
              ? 'Actualiza los datos de la caja, su usuario asignado o su estado.'
              : 'Crea una caja en una sede de la empresa. El código se rellena con el nombre; ambos son únicos por sede.'}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit(handleFormSubmit)}
          className="space-y-4"
        >
          {/* Sede: solo al crear (la edición no la cambia) */}
          <div className="space-y-2">
            <Label htmlFor="cash-register-headquarter">Sede *</Label>
            {register ? (
              <Input
                id="cash-register-headquarter"
                value={
                  headquarters.find((hq) => hq.id === register.headquarterId)
                    ?.name ?? `Sede #${register.headquarterId}`
                }
                disabled
              />
            ) : (
              <Select
                value={selectedHeadquarter ? String(selectedHeadquarter) : ''}
                onValueChange={(value) => setValue('headquarterId', Number(value))}
              >
                <SelectTrigger id="cash-register-headquarter">
                  <SelectValue placeholder="Selecciona la sede" />
                </SelectTrigger>
                <SelectContent>
                  {headquarters.map((hq) => (
                    <SelectItem key={hq.id} value={String(hq.id)}>
                      {hq.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {errors.headquarterId && (
              <p className="text-xs text-red-500">
                {errors.headquarterId.message}
              </p>
            )}
          </div>

          {/* Nombre (el código está oculto y se rellena con este valor) */}
          <div className="space-y-2">
            <Label htmlFor="cash-register-name">Nombre *</Label>
            <Input
              id="cash-register-name"
              placeholder="Ej: CAJA-01"
              {...registerField('name')}
            />
            {errors.name && (
              <p className="text-xs text-red-500">{errors.name.message}</p>
            )}
          </div>

          {/* Descripción */}
          <div className="space-y-2">
            <Label htmlFor="cash-register-description">Descripción</Label>
            <Textarea
              id="cash-register-description"
              rows={2}
              placeholder="Ubicación o notas de la caja (opcional)"
              {...registerField('description')}
            />
            {errors.description && (
              <p className="text-xs text-red-500">
                {errors.description.message}
              </p>
            )}
          </div>

          {/* Usuario asignado (perfil CAJA) */}
          <div className="space-y-2">
            <Label htmlFor="cash-register-user">Usuario asignado</Label>
            <Select
              value={selectedUserId}
              onValueChange={(value) => setValue('assignedUserId', value)}
            >
              <SelectTrigger id="cash-register-user">
                <SelectValue placeholder="Selecciona un usuario" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CASHIER_USER}>Sin asignar</SelectItem>
                {cashierUsers.map((user) => (
                  <SelectItem key={user.id} value={String(user.id)}>
                    {user.name} · {user.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Perfil CAJA
              {cashierUsers.length === 0 &&
                ' — aún no hay usuarios con este perfil en la empresa.'}
            </p>
            {errors.assignedUserId && (
              <p className="text-xs text-red-500">
                {errors.assignedUserId.message}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Guardando…' : register ? 'Guardar cambios' : 'Crear caja'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
