import { Link } from 'react-router-dom';
import { Compass, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui';

/**
 * Página 404 para rutas inexistentes (evita pantalla en blanco).
 */
export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-6 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Compass className="h-7 w-7" />
      </div>
      <div className="space-y-1.5">
        <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Error 404
        </p>
        <h1 className="text-2xl font-bold tracking-tight">
          Página no encontrada
        </h1>
        <p className="max-w-md text-sm text-muted-foreground">
          La dirección a la que intentas entrar no existe o fue movida.
        </p>
      </div>
      <Button asChild variant="outline" className="mt-2 gap-2">
        <Link to="/">
          <ArrowLeft className="h-4 w-4" />
          Volver al inicio
        </Link>
      </Button>
    </div>
  );
}
