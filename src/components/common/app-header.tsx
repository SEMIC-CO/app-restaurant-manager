import { useState, useRef, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { User, LogOut, Menu, Sun, Moon } from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import { useThemeStore, useUiStore, useAuthStore, clearSessionScope } from '@/store';
import { authService, disconnectOrderEvents, invalidateProductListCache } from '@/services';
import { useCurrentHeadquarter } from '@/hooks';
import { NotificationBell } from './notification-bell';
import { RestaurantLogo } from './restaurant-logo';

const navLinks: Array<{ to: string; label: string }> = [];

/**
 * Header interno de aplicación (va AL LADO del sidebar, no encima).
 * Contiene: hamburguesa (mobile), logo, buscador, toggle tema,
 * notificaciones y usuario.
 */
export function AppHeader() {
    const navigate = useNavigate();
    const openSidebar = useUiStore((state) => state.openSidebar);
    const theme = useThemeStore((state) => state.theme);
    const toggleTheme = useThemeStore((state) => state.toggleTheme);
    const user = useAuthStore((state) => state.user);
    const clearSession = useAuthStore((state) => state.clearSession);
    const headquarter = useCurrentHeadquarter();
    const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setIsUserMenuOpen(false);
            }
        }
        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') {
                setIsUserMenuOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, []);

    const handleProfile = () => {
        setIsUserMenuOpen(false);
        navigate('/perfil');
    };

    const handleLogout = async () => {
        setIsUserMenuOpen(false);
        try {
            await authService.logout();
        } catch {
            /* ignore */
        }
        disconnectOrderEvents();
        invalidateProductListCache();
        clearSession();
        clearSessionScope();
        navigate('/login');
    };

    return (
        <div className="flex h-[60px] items-center justify-between border-b bg-card px-4 gap-2 sm:px-6">
            {/* Left: Menu button (mobile) + Logo + Business name */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={openSidebar}
                    className="h-10 w-10 lg:hidden flex-shrink-0"
                    aria-label="Abrir menú"
                >
                    <Menu className="h-5 w-5" />
                </Button>

                <RestaurantLogo
                    className="h-8 w-8"
                    alt={headquarter?.name ?? 'RestoBar Manager'}
                />
                <span
                    className="hidden sm:block text-lg font-bold text-primary truncate"
                    title={headquarter?.name ?? 'RestoBar Manager'}
                >
                    {headquarter?.name ?? 'RestoBar Manager'}
                </span>
            </div>

            {/* Center: Navigation links */}
            <nav className="hidden items-center gap-1 md:flex">
                {navLinks.map((link) => (
                    <NavLink
                        key={link.to}
                        to={link.to}
                        className={({ isActive }) =>
                            cn(
                                'rounded-md px-4 py-2 text-sm font-medium transition-colors',
                                isActive
                                    ? 'text-foreground'
                                    : 'text-muted-foreground hover:text-foreground'
                            )
                        }
                    >
                        {link.label}
                    </NavLink>
                ))}
            </nav>

            {/* Right: Theme toggle + Notifications + User avatar */}
            <div className="flex items-center gap-2 sm:gap-4 flex-shrink-0">
                {/* Theme toggle light/dark */}
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={toggleTheme}
                    aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
                    className="rounded-full flex-shrink-0"
                >
                    {theme === 'dark' ? (
                        <Sun className="h-5 w-5" />
                    ) : (
                        <Moon className="h-5 w-5" />
                    )}
                </Button>

                {/* Notifications bell */}
                <NotificationBell />

                {/* User avatar with dropdown */}
                <div className="relative" ref={menuRef}>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                        aria-label="Menú de usuario"
                        aria-haspopup="menu"
                        aria-expanded={isUserMenuOpen}
                        className="rounded-full bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground flex-shrink-0"
                    >
                        <span className="text-sm font-medium">
                            {user ? user.name.charAt(0).toUpperCase() : '👤'}
                        </span>
                    </Button>

                    {isUserMenuOpen && (
                        <div
                            role="menu"
                            className="absolute right-0 top-full mt-2 w-48 rounded-lg border bg-card py-1 shadow-lg z-50"
                        >
                            {user && (
                                <div className="border-b px-4 py-2">
                                    <p className="truncate text-sm font-medium">
                                        {user.name}
                                    </p>
                                    <p className="truncate text-xs text-muted-foreground">
                                        {user.email}
                                    </p>
                                </div>
                            )}
                            <button
                                type="button"
                                role="menuitem"
                                onClick={handleProfile}
                                className="flex w-full items-center gap-3 px-4 py-2 text-sm hover:bg-muted transition-colors"
                            >
                                <User className="h-4 w-4" />
                                Perfil
                            </button>
                            <div className="my-1 border-t" />
                            <button
                                type="button"
                                role="menuitem"
                                onClick={handleLogout}
                                className="flex w-full items-center gap-3 px-4 py-2 text-sm text-destructive hover:bg-muted transition-colors"
                            >
                                <LogOut className="h-4 w-4" />
                                Cerrar Sesión
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export { AppHeader as GlobalHeader };
