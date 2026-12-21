import { useState } from 'react';
import { cn } from '@/lib/utils';
import { useRestaurantStore } from '@/store';
import { resolveStorageUrl } from '@/utils';

const DEFAULT_LOGO = '/favicon.svg';

interface RestaurantLogoProps {
  /** Clases de tamaño/estilo (p. ej. `h-8 w-8`). */
  className?: string;
  alt?: string;
}

/**
 * Logo del restaurante de la sede (cargado en "Mi restaurante").
 * Si no hay logo —o si la imagen falla al cargar (archivo borrado, URL
 * vencida)— muestra el ícono por defecto en su lugar.
 */
export function RestaurantLogo({ className, alt = 'RestoBar Manager' }: RestaurantLogoProps) {
  const logoUrl = useRestaurantStore((state) => state.restaurant?.logoUrl ?? null);
  const src = resolveStorageUrl(logoUrl) ?? DEFAULT_LOGO;
  // Si la imagen falla (archivo borrado, URL vencida) se marca esa URL concreta
  // y se cae al ícono por defecto. Al cambiar el logo (subida nueva), la URL
  // cambia y se vuelve a intentar automáticamente, sin efectos.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = failedSrc === src;

  return (
    <img
      src={failed ? DEFAULT_LOGO : src}
      alt={alt}
      className={cn('flex-shrink-0 rounded-lg object-contain', className)}
      onError={() => setFailedSrc(src)}
    />
  );
}
