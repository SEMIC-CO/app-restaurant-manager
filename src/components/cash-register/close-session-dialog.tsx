import * as React from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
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
  Label,
  MoneyInput,
  Textarea,
} from '@/components/ui';
import { formatCurrency } from '@/utils';

const closeSessionSchema = z.object({
  closingAmount: z
    .number({ message: 'Ingresa el efectivo contado' })
    .min(0, 'El monto no puede ser negativo'),
  closingNotes: z.string().max(2000, 'Máximo 2000 caracteres'),
});

export type CloseSessionFormData = z.infer<typeof closeSessionSchema>;

interface CloseSessionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Efectivo ESPERADO (calculado por la API con los movimientos). */
  expectedAmount: number;
  onSubmit: (values: CloseSessionFormData) => Promise<void>;
}

/**
 * Cierre de caja (cuadre): el cajero digita el efectivo CONTADO; el
 * diálogo previsualiza la diferencia (contado − esperado) y la API guarda
 * el cálculo definitivo (`expected_amount` / `difference_amount`).
 */
export function CloseSessionDialog({
  open,
  onOpenChange,
  expectedAmount,
  onSubmit,
}: CloseSessionDialogProps) {
  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<CloseSessionFormData>({
    resolver: zodResolver(closeSessionSchema),
    defaultValues: { closingAmount: 0, closingNotes: '' },
  });

  React.useEffect(() => {
    if (open) reset({ closingAmount: 0, closingNotes: '' });
  }, [open, reset]);

  // `useWatch` (no `watch`): suscripción estable al campo, sin el aviso de
  // React Compiler sobre funciones no memoizables de react-hook-form.
  const counted = useWatch({ control, name: 'closingAmount' });
  const difference =
    Number.isFinite(counted) ? counted - expectedAmount : Number.NaN;
  const hasCounted = Number.isFinite(counted) && counted > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cerrar caja (cuadre)</DialogTitle>
          <DialogDescription>
            Cuenta el efectivo del cajón y anótalo. El esperado se calcula
            con los movimientos de la sesión.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Lo que la API calculó con los movimientos */}
          <div className="rounded-lg border bg-muted/30 px-4 py-3">
            <p className="text-xs font-medium uppercase text-muted-foreground">
              Efectivo esperado
            </p>
            <p className="text-xl font-bold tabular-nums">
              {formatCurrency(expectedAmount)}
            </p>
          </div>

          {/* Efectivo contado */}
          <div className="space-y-2">
            <Label htmlFor="close-amount">Efectivo contado *</Label>
            <Controller
              control={control}
              name="closingAmount"
              render={({ field }) => (
                <MoneyInput
                  id="close-amount"
                  placeholder="0.00"
                  value={field.value}
                  onValueChange={field.onChange}
                />
              )}
            />
            {errors.closingAmount && (
              <p className="text-xs text-red-500">
                {errors.closingAmount.message}
              </p>
            )}
          </div>

          {/* Diferencia en vivo */}
          {hasCounted && (
            <div
              className={`rounded-lg border px-4 py-3 ${
                difference >= 0
                  ? 'border-green-500/30 bg-green-500/5'
                  : 'border-red-500/30 bg-red-500/5'
              }`}
            >
              <p className="text-xs font-medium uppercase text-muted-foreground">
                {difference >= 0 ? 'Sobrante' : 'Faltante'}
              </p>
              <p
                className={`text-xl font-bold tabular-nums ${
                  difference >= 0 ? 'text-green-600' : 'text-red-600'
                }`}
              >
                {formatCurrency(Math.abs(difference))}
              </p>
            </div>
          )}

          {/* Notas del cierre */}
          <div className="space-y-2">
            <Label htmlFor="close-notes">Notas del cierre</Label>
            <Textarea
              id="close-notes"
              rows={2}
              placeholder="Observaciones del cuadre (opcional)"
              {...register('closingNotes')}
            />
            {errors.closingNotes && (
              <p className="text-xs text-red-500">
                {errors.closingNotes.message}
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
              {isSubmitting ? 'Cerrando…' : 'Cerrar caja'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
