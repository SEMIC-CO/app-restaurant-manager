import * as React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  Copy,
  EyeOff,
  Globe,
  Loader2,
  QrCode,
  ExternalLink,
} from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui';
import { StatusBadge } from './status-badge';
import { toast } from '@/hooks';
import type { RestaurantStatus } from '@/types';

interface CartaVirtualCardProps {
  /** URL pública de la carta digital de la sede; `null` si aún no se ha publicado. */
  cartaUrl?: string | null;
  /** Estado actual de la carta (`draft` no publica; solo `active` sirve). */
  status: RestaurantStatus;
  /**
   * Persiste el nuevo estado (el backend responde con la vista completa).
   * La página maneja el servicio y los toasts; la tarjeta solo espera.
   */
  onStatusChange: (status: RestaurantStatus) => Promise<void>;
}

const STATUS_LABEL: Record<RestaurantStatus, string> = {
  active: 'Carta publicada',
  draft: 'Borrador',
  suspended: 'Suspendida',
};

const STATUS_VARIANT: Record<
  RestaurantStatus,
  'normal' | 'neutral' | 'warning'
> = {
  active: 'normal',
  draft: 'neutral',
  suspended: 'warning',
};

/**
 * Tarjeta "Ver mi carta virtual": muestra el QR de la carta de la sede, su
 * enlace (abrir/copiar) y el botón de estado para activar o desactivar la
 * publicación (`draft` ↔ `active`). Va al final del módulo "Mi restaurante".
 */
export function CartaVirtualCard({
  cartaUrl,
  status,
  onStatusChange,
}: CartaVirtualCardProps) {
  const [copied, setCopied] = React.useState(false);
  const [changing, setChanging] = React.useState(false);
  const copiedTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const isActive = status === 'active';
  const hasUrl = Boolean(cartaUrl);

  React.useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    if (!hasUrl || !cartaUrl) return;
    try {
      await navigator.clipboard.writeText(cartaUrl);
      setCopied(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopied(false), 2000);
      toast({
        variant: 'success',
        title: 'Enlace copiado',
        description: 'Ya está en el portapapeles.',
      });
    } catch {
      toast({
        variant: 'warning',
        title: 'No se pudo copiar el enlace',
        description: 'Selecciona el enlace y cópialo manualmente.',
      });
    }
  };

  const handleToggleStatus = async () => {
    setChanging(true);
    try {
      await onStatusChange(isActive ? 'draft' : 'active');
    } finally {
      setChanging(false);
    }
  };

  /** Cuando aún no se ha publicado la carta: solo se muestra el botón de activar. */
  if (!hasUrl) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="h-5 w-5" />
            Carta digital
          </CardTitle>
        </CardHeader>
        <CardDescription>
          Tu carta todavía no está publicada. Actívala para generar el enlace
          público y el QR que tus comensales pueden escanear.
        </CardDescription>
        <CardContent>
          <Button
            type="button"
            size="sm"
            variant="default"
            className="w-full gap-2"
            disabled={changing}
            onClick={() => void handleToggleStatus()}
          >
            {changing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Globe className="h-4 w-4" />
            )}
            {changing ? 'Activando…' : 'Activar carta digital'}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const url = cartaUrl ?? '';

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <CardTitle className="flex items-center gap-2">
            <QrCode className="h-5 w-5" />
            Ver mi carta virtual
          </CardTitle>
          <div className="flex items-center gap-2">
            <StatusBadge status={STATUS_VARIANT[status]}>
              {STATUS_LABEL[status]}
            </StatusBadge>
            <Button
              type="button"
              size="sm"
              variant={isActive ? 'outline' : 'default'}
              className="gap-2"
              disabled={changing}
              onClick={() => void handleToggleStatus()}
            >
              {changing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isActive ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Globe className="h-4 w-4" />
              )}
              {changing
                ? 'Actualizando…'
                : isActive
                  ? 'Desactivar carta'
                  : 'Activar carta'}
            </Button>
          </div>
        </div>
        <CardDescription>
          {isActive
            ? 'Escanea el QR con el móvil para abrir tu carta digital, o comparte el enlace con tus comensales.'
            : 'Tu carta todavía no está publicada: actívala para que el QR y el enlace funcionen para tus comensales.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          {/* Fondo blanco fijo: los lectores de QR necesitan contraste. */}
          <div className="flex shrink-0 items-center justify-center rounded-lg border bg-white p-3">
            <QRCodeSVG
              value={url}
              size={144}
              marginSize={0}
              bgColor="#ffffff"
              fgColor="#000000"
              level="M"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-3">
            <div className="space-y-1">
              <p className="text-sm font-medium">Enlace de tu carta</p>
              <p className="break-all rounded-md border bg-muted px-3 py-2 font-mono text-xs text-muted-foreground">
                {url}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild className="gap-2">
                <a href={url} target="_blank" rel="noreferrer">
                  <ExternalLink className="h-4 w-4" />
                  Abrir carta
                </a>
              </Button>
              <Button
                type="button"
                variant="outline"
                className="gap-2"
                onClick={() => void handleCopy()}
              >
                {copied ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copied ? 'Copiado' : 'Copiar enlace'}
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
