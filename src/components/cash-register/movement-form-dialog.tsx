import * as React from 'react';
import { Controller, useForm } from 'react-hook-form';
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
  MoneyInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui';
import type { ManualCashMovementType } from '@/types';

/**
 * Movimientos manuales admitidos (el `SALE` lo inserta la facturación).
 * `value` es el `movement_type` de la BD.
 */
const MOVEMENT_OPTIONS: Array<{ value: ManualCashMovementType; label: string }> =
  [
    { value: 'INCOME', label: 'Ingreso (entra)' },
    { value: 'EXPENSE', label: 'Gasto (sale)' },
    { value: 'CASH_DEPOSIT', label: 'Depósito (entra)' },
    { value: 'CASH_WITHDRAWAL', label: 'Retiro (sale)' },
    { value: 'REFUND', label: 'Devolución (sale)' },
  ];

const movementSchema = z.object({
  movementType: z.enum(['INCOME', 'EXPENSE', 'CASH_DEPOSIT', 'CASH_WITHDRAWAL', 'REFUND']),
  amount: z
    .number({ message: 'Ingresa el monto' })
    .min(0.01, 'El monto debe ser mayor a cero'),
  description: z.string().max(500, 'Máximo 500 caracteres'),
  referenceId: z.string().max(50, 'Máximo 50 caracteres'),
});

export type MovementFormData = z.infer<typeof movementSchema>;

interface MovementFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: MovementFormData) => Promise<void>;
}

/**
 * Registro manual de un movimiento en la sesión abierta (ingreso, gasto,
 * depósito, retiro o devolución). Patrón react-hook-form + zod + shadcn.
 */
export function MovementFormDialog({
  open,
  onOpenChange,
  onSubmit,
}: MovementFormDialogProps) {
  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<MovementFormData>({
    resolver: zodResolver(movementSchema),
    defaultValues: {
      movementType: 'INCOME',
      amount: 0,
      description: '',
      referenceId: '',
    },
  });

  React.useEffect(() => {
    if (open) {
      reset({
        movementType: 'INCOME',
        amount: 0,
        description: '',
        referenceId: '',
      });
    }
  }, [open, reset]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar movimiento</DialogTitle>
          <DialogDescription>
            Movimiento manual de la caja abierta (las ventas se registran
            solas al facturar).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Tipo de movimiento */}
          <div className="space-y-2">
            <Label>Tipo de movimiento *</Label>
            <Controller
              control={control}
              name="movementType"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecciona el tipo" />
                  </SelectTrigger>
                  <SelectContent>
                    {MOVEMENT_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.movementType && (
              <p className="text-xs text-red-500">
                {errors.movementType.message}
              </p>
            )}
          </div>

          {/* Monto */}
          <div className="space-y-2">
            <Label htmlFor="movement-amount">Monto *</Label>
            <Controller
              control={control}
              name="amount"
              render={({ field }) => (
                <MoneyInput
                  id="movement-amount"
                  placeholder="0.00"
                  value={field.value}
                  onValueChange={field.onChange}
                />
              )}
            />
            {errors.amount && (
              <p className="text-xs text-red-500">{errors.amount.message}</p>
            )}
          </div>

          {/* Descripción y referencia */}
          <div className="space-y-2">
            <Label htmlFor="movement-description">Descripción</Label>
            <Input
              id="movement-description"
              placeholder="Ej. Pago de limpieza, cambio para caja…"
              {...register('description')}
            />
            {errors.description && (
              <p className="text-xs text-red-500">
                {errors.description.message}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="movement-reference">Referencia</Label>
            <Input
              id="movement-reference"
              placeholder="N.º de recibo o factura (opcional)"
              {...register('referenceId')}
            />
            {errors.referenceId && (
              <p className="text-xs text-red-500">
                {errors.referenceId.message}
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
              {isSubmitting ? 'Registrando…' : 'Registrar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
