import { useEffect, useRef, useState } from 'react';
import { Bell, ChefHat, Trash2, PackageCheck, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui';
import { useNotificationsStore } from '@/store';
import { useOrderNotifications } from '@/hooks';
import { formatRelativeTime } from '@/utils';
import { cn } from '@/lib/utils';
import type { NotificationKind } from '@/types';

const KIND_CLASS: Record<NotificationKind, string> = {
  order_created:
    'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400',
  order_ready:
    'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400',
};

/**
 * Campana del header: recibe los avisos de pedidos en tiempo real
 * (`useOrderNotifications`) y lista los **pendientes** (leerlos los borra).
 * Tiene contador, "Limpiar" y el silencio del **sonido** (el toast y la
 * lista siguen funcionando igual). El aviso en pantalla sale como toast
 * desde el propio hook.
 */
export function NotificationBell() {
    useOrderNotifications();
    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    const items = useNotificationsStore((state) => state.items);
    const remove = useNotificationsStore((state) => state.remove);
    const clear = useNotificationsStore((state) => state.clear);
    const muted = useNotificationsStore((state) => state.muted);
    const toggleMute = useNotificationsStore((state) => state.toggleMute);
    const pendingCount = items.length;

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    return (
        <div className="relative flex-shrink-0" ref={containerRef}>
            <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setIsOpen((open) => !open)}
                aria-label="Notificaciones"
                className="relative rounded-full"
            >
                <Bell className="h-5 w-5" />
                {pendingCount > 0 && (
                    <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-medium leading-none text-destructive-foreground">
                        {pendingCount > 9 ? '9+' : pendingCount}
                    </span>
                )}
            </Button>

            {isOpen && (
                <div className="absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-lg border bg-card shadow-lg">
                    <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
                        <p className="text-sm font-semibold">Notificaciones</p>
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                onClick={toggleMute}
                                aria-pressed={muted}
                                aria-label={
                                    muted
                                        ? 'Activar sonido de notificaciones'
                                        : 'Silenciar sonido de notificaciones'
                                }
                                title={
                                    muted
                                        ? 'Sonido desactivado: los avisos siguen saliendo'
                                        : 'Silenciar el sonido de los avisos'
                                }
                                className={cn(
                                    'flex h-7 w-7 items-center justify-center rounded-md hover:bg-muted',
                                    muted ? 'text-muted-foreground' : 'text-primary',
                                )}
                            >
                                {muted ? (
                                    <VolumeX className="h-4 w-4" />
                                ) : (
                                    <Volume2 className="h-4 w-4" />
                                )}
                            </button>
                            <button
                                type="button"
                                disabled={pendingCount === 0}
                                onClick={clear}
                                className="flex items-center gap-1 text-xs text-primary hover:underline disabled:pointer-events-none disabled:opacity-50"
                            >
                                <Trash2 className="h-3.5 w-3.5" />
                                Limpiar
                            </button>
                        </div>
                    </div>

                    <div className="max-h-80 overflow-y-auto">
                        {items.length === 0 ? (
                            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                                Sin notificaciones
                            </p>
                        ) : (
                            items.map((notification) => (
                                <button
                                    key={notification.id}
                                    type="button"
                                    title="Marcar como leído"
                                    onClick={() => remove(notification.id)}
                                    className="flex w-full items-start gap-3 border-b px-4 py-3 text-left last:border-0 hover:bg-muted/50"
                                >
                                    <span
                                        className={cn(
                                            'mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full',
                                            KIND_CLASS[notification.kind],
                                        )}
                                    >
                                        {notification.kind === 'order_created' ? (
                                            <ChefHat className="h-3.5 w-3.5" />
                                        ) : (
                                            <PackageCheck className="h-3.5 w-3.5" />
                                        )}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-medium">
                                            {notification.title}
                                        </span>
                                        <span className="block truncate text-xs text-muted-foreground">
                                            {notification.description}
                                        </span>
                                    </span>
                                    <span className="flex-shrink-0 text-[11px] text-muted-foreground">
                                        {formatRelativeTime(new Date(notification.createdAt))}
                                    </span>
                                </button>
                            ))
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
