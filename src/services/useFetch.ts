import { useAuthStore } from '@/store/auth-store';
import type { ApiResponse, LoginResult } from '@/types';

const BASE_URL = import.meta.env.VITE_URL_API ?? '';

function buildUrl(path: string) {
    return `${BASE_URL.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

const NON_REFRESHABLE_AUTH_PATHS = new Set([
    'auth/login',
    'auth/register',
    'auth/refresh',
    'auth/logout',
    'auth/activate',
    'auth/resend-activation',
    'auth/forgot-password',
    'auth/reset-password',
]);

function normalizePath(path: string): string {
    return path.replace(/^\/+/, '').split('?')[0];
}

const DEFAULT_TIMEOUT_MS = 30_000;

function withDefaultTimeout(signal?: AbortSignal | null): AbortSignal | undefined {
    if (signal) return signal;
    if (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal) {
        return AbortSignal.timeout(DEFAULT_TIMEOUT_MS);
    }
    return undefined;
}

async function request(path: string, options: RequestInit, token: string | null) {
    // Fastify rechaza un body vacío si el content-type es application/json:
    // el header solo se manda cuando la petición lleva body (p.ej. /auth/refresh).
    const hasBody = options.body !== undefined && options.body !== null;
    // Con FormData el navegador debe generar el boundary
    // (`multipart/form-data; boundary=...`); declararlo a mano lo rompe.
    const isFormData = options.body instanceof FormData;

    const response = await fetch(buildUrl(path), {
        ...options,
        signal: withDefaultTimeout(options.signal),
        headers: {
            ...(hasBody && !isFormData ? { 'Content-Type': 'application/json' } : {}),
            'Accept': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(options?.headers || {}),
        },
        credentials: 'include',
    });

    if (response.status === 204) {
        return { code: 204, msg: 'No Content', data: null };
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
        return {
            code: response.status || 500,
            msg: response.statusText || 'Respuesta inesperada del servidor',
            data: null,
        };
    }

    try {
        return await response.json();
    } catch {
        return {
            code: response.status || 500,
            msg: 'No se pudo interpretar la respuesta del servidor',
            data: null,
        };
    }
}

/**
 * Verifica la sesión contra el backend: la cookie httpOnly `refresh_token`
 * es la credencial real. Si es válida, el backend rota el access token.
 */
async function performRefresh(): Promise<ApiResponse<LoginResult> | null> {
    const versionAtStart = useAuthStore.getState().version;

    try {
        const data = await request('auth/refresh', { method: 'POST' }, null);
        if (data?.code === 200 && data?.data?.accessToken) {
            useAuthStore.getState().setSession(data.data.accessToken, data.data.user);
            return data as ApiResponse<LoginResult>;
        }
    } catch {
        /* ignore */
    }

    // Solo se limpia la sesión si no se estableció otra mientras tanto
    // (evita que una respuesta obsoleta cierre una sesión recién iniciada).
    if (useAuthStore.getState().version === versionAtStart) {
        useAuthStore.getState().clearSession();
    }

    return null;
}

let pendingRefresh: Promise<ApiResponse<LoginResult> | null> | null = null;

/**
 * Refresh de sesión en singleton: nunca hay dos renovaciones simultáneas
 * (pestañas paralelas, reintentos o el doble montaje de React en dev).
 */
export function refreshSession(): Promise<ApiResponse<LoginResult> | null> {
    if (!pendingRefresh) {
        pendingRefresh = performRefresh().finally(() => {
            pendingRefresh = null;
        });
    }

    return pendingRefresh;
}

export const apiFetch = async <T>(path: string, options?: RequestInit): Promise<T> => {
    const token = useAuthStore.getState().accessToken;
    let data = await request(path, options ?? {}, token);
    const isNonRefreshableAuth = NON_REFRESHABLE_AUTH_PATHS.has(normalizePath(path));

    // Ante un 401 se intenta siempre la renovación (incluidos `auth/profile` y
    // `auth/password`, que sí requieren Bearer token); la credencial es la
    // cookie httpOnly, no el marcador de ámbito (que en PWA puede perderse).
    if (data?.code === 401 && !isNonRefreshableAuth) {
        const refreshed = await refreshSession();
        if (refreshed?.data?.accessToken) {
            data = await request(path, options ?? {}, refreshed.data.accessToken);
        }
    }

    return data as T;
}
