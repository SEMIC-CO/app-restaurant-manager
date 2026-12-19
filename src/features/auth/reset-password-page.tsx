import * as React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  Button,
  Input,
  Label,
} from '@/components/ui';
import { AuthLayout } from '@/app/layout';
import { authService } from '@/services';

const resetSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'La contraseña debe tener al menos 8 caracteres'),
    confirmPassword: z.string().min(1, 'Debes confirmar la contraseña'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  });

type ResetFormData = z.infer<typeof resetSchema>;

/**
 * Formulario que recibe el token del correo de recuperación
 * (`/restablecer-contrasena?token=...`) y fija la contraseña nueva.
 */
export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';

  const [pageState, setPageState] = React.useState<
    'form' | 'success' | 'error'
  >('form');
  const [message, setMessage] = React.useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetFormData>({
    resolver: zodResolver(resetSchema),
    defaultValues: {
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (data: ResetFormData) => {
    if (!token) return;
    try {
      const resp = await authService.resetPassword({
        token,
        newPassword: data.newPassword,
      });
      if (resp.code === 200) {
        setPageState('success');
        setMessage(
          resp.data?.message ?? 'Tu contraseña fue restablecida correctamente.'
        );
      } else {
        setPageState('error');
        setMessage(
          resp.code === 401
            ? 'El enlace no es válido o expiró. Solicita uno nuevo.'
            : Array.isArray(resp.data)
              ? resp.data.join(', ')
              : resp.msg || 'No se pudo restablecer la contraseña.'
        );
      }
    } catch {
      setPageState('error');
      setMessage('No se pudo conectar con el servidor.');
    }
  };

  return (
    <AuthLayout>
      <Card className="shadow-lg">
        <CardHeader className="text-center space-y-4">
          <div className="flex justify-center">
            <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center">
              <span className="text-3xl">🔑</span>
            </div>
          </div>
          <CardTitle className="text-2xl font-bold">
            Restablecer contraseña
          </CardTitle>
          <CardDescription className="text-base">
            {pageState === 'success'
              ? 'Listo, ya puedes iniciar sesión con tu nueva contraseña'
              : 'Elige una contraseña nueva para tu cuenta'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {pageState === 'success' ? (
            <p className="text-center text-sm font-medium text-green-600">
              {message}
            </p>
          ) : !token ? (
            <p className="text-center text-sm text-red-500">
              No se encontró un token en el enlace. Solicita uno nuevo.
            </p>
          ) : (
            <>
              {pageState === 'error' && (
                <p className="text-center text-sm text-red-500">{message}</p>
              )}

              <form
                onSubmit={handleSubmit(onSubmit)}
                className="space-y-4"
              >
                <div className="space-y-2">
                  <Label htmlFor="newPassword">Nueva contraseña</Label>
                  <Input
                    id="newPassword"
                    type="password"
                    placeholder="Mínimo 8 caracteres"
                    {...register('newPassword')}
                  />
                  {errors.newPassword && (
                    <p className="text-xs text-red-500">
                      {errors.newPassword.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="confirmPassword">Confirmar contraseña</Label>
                  <Input
                    id="confirmPassword"
                    type="password"
                    placeholder="Repite la nueva contraseña"
                    {...register('confirmPassword')}
                  />
                  {errors.confirmPassword && (
                    <p className="text-xs text-red-500">
                      {errors.confirmPassword.message}
                    </p>
                  )}
                </div>

                <Button type="submit" className="w-full" disabled={isSubmitting}>
                  {isSubmitting ? 'Guardando...' : 'Restablecer contraseña'}
                </Button>
              </form>
            </>
          )}
        </CardContent>

        <CardFooter className="flex flex-col gap-2">
          {(pageState === 'error' || !token) && (
            <Link to="/recuperar-contrasena" className="w-full">
              <Button variant="outline" className="w-full">
                Solicitar nuevo enlace
              </Button>
            </Link>
          )}
          <Link to="/login" className="w-full">
            <Button variant="ghost" className="w-full">
              Volver al inicio de sesión
            </Button>
          </Link>
        </CardFooter>
      </Card>
    </AuthLayout>
  );
}
