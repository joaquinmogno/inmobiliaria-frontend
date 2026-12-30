import { withFinancialRetry } from './financial-retry';
import { getFilenameFromPath, isWordDocument } from "../utils/documentFiles";
import { requestReauthentication } from "./reauthentication";

const envUrl = import.meta.env.VITE_API_URL;
const BASE_URL = envUrl 
    ? (envUrl.endsWith('/api') ? envUrl : `${envUrl}/api`) 
    : 'http://localhost:3000/api';

export const apiBaseUrl = BASE_URL;

const formatErrorDetails = (errorData: any) => {
    if (!errorData) return null;

    if (Array.isArray(errorData.errors)) {
        return errorData.errors
            .map((issue: { field?: string; message?: string }) =>
                issue.field ? `${issue.field}: ${issue.message}` : issue.message
            )
            .filter(Boolean)
            .join(" | ");
    }

    if (typeof errorData.details === 'string') {
        return errorData.details;
    }

    if (Array.isArray(errorData.details)) {
        return errorData.details.join(" | ");
    }

    return null;
};

interface RequestOptions extends RequestInit {
    params?: Record<string, string | number | boolean | null | undefined>;
}

export class ApiError extends Error {
    readonly status: number;
    readonly code?: string;
    constructor(message: string, status: number, code?: string) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.code = code;
    }
}

export interface PaginationMeta {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
}

export interface PaginatedResponse<T> {
    data: T[];
    meta: PaginationMeta & { status?: string; retentionDays?: number };
}

const getCookie = (name: string) => {
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) return decodeURIComponent(parts.pop()!.split(';').shift() || '');
    return '';
};

function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
    const keyedPost = /^\/(?:pagos|liquidaciones\/(?:contrato\/\d+\/anticipos|anticipos\/\d+\/anular|\d+\/cobros-propietario(?:\/\d+\/anular)?|\d+\/ajustes|creditos-inquilino\/\d+\/aplicar))$/;
    if ((options.method === 'PUT' && /^\/pagos\/cuenta-alquiler\/\d+\/imputaciones$/.test(endpoint))
        || (options.method === 'POST' && keyedPost.test(endpoint))
        || (options.method === 'PATCH' && /^\/liquidaciones\/\d+\/pagar-propietario$/.test(endpoint))) {
        return withFinancialRetry(endpoint, String(options.body), (key, body) => {
            const headers = new Headers(options.headers);
            headers.set('Idempotency-Key', key);
            return sendRequest<T>(endpoint, { ...options, body, headers });
        });
    }
    return sendRequest<T>(endpoint, options);
}

async function sendRequest<T>(endpoint: string, options: RequestOptions = {}, retriedAfterReauth = false): Promise<T> {
    const { params, ...init } = options;

    let url = `${BASE_URL}${endpoint}`;
    if (params) {
        const searchParams = new URLSearchParams();
        Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined && value !== null && value !== '') {
                searchParams.set(key, String(value));
            }
        });
        const query = searchParams.toString();
        if (query) url += `?${query}`;
    }

    const headers = new Headers(init.headers);

    const method = (init.method || 'GET').toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        const csrfToken = getCookie('pc_csrf');
        if (csrfToken) headers.set('X-CSRF-Token', csrfToken);
    }

    // Default to JSON if not FormData
    if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
    }

    const response = await fetch(url, {
        ...init,
        headers,
        credentials: 'include',
        cache: 'no-store',
    }).catch((error: unknown) => {
        if (error instanceof Error && error.name === 'AbortError') throw error;
        throw new ApiError('No se pudo conectar con el servidor. Revisá tu conexión. Si estabas guardando, verificá si la operación se registró antes de repetirla.', 0, 'NETWORK_ERROR');
    });

    const isLoginRequest = endpoint === '/auth/login';
    if (response.status === 401 && !isLoginRequest) {
        const errorData = await response.json().catch(() => ({}));
        if (errorData.code === 'RECENT_LOGIN_REQUIRED') {
            sessionStorage.setItem('passwordChangeLoginRequired', 'true');
        }
        localStorage.removeItem('user');
        if (endpoint !== '/auth/logout') {
            window.dispatchEvent(new Event('logout'));
        }
        throw new Error('Tu sesión venció. Volvé a iniciar sesión para continuar.');
    }

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        if (response.status === 403 && errorData.code === 'REAUTHENTICATION_REQUIRED' && !retriedAfterReauth) {
            const password = await requestReauthentication();
            if (!password) throw new Error('Operación cancelada');
            const csrfToken = getCookie('pc_csrf');
            const reauthResponse = await fetch(`${BASE_URL}/auth/reauthenticate`, {
                method: 'POST', credentials: 'include', cache: 'no-store',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
                body: JSON.stringify({ password })
            });
            if (!reauthResponse.ok) throw new Error('No se pudo confirmar la identidad');
            return sendRequest<T>(endpoint, options, true);
        }
        const details = formatErrorDetails(errorData);
        const requestIdSuffix = errorData.requestId ? ` [ref: ${errorData.requestId}]` : "";
        const versionComparison = errorData.code === 'STALE_WRITE'
            && Number.isInteger(errorData.details?.submittedVersion)
            && Number.isInteger(errorData.details?.currentVersion)
            ? ` Versión abierta: ${errorData.details.submittedVersion}; versión vigente: ${errorData.details.currentVersion}.`
            : '';
        const fallback = response.status === 403 ? 'No tenés permiso para realizar esta acción.'
            : response.status === 404 ? 'No se encontró el registro solicitado.'
            : response.status === 409 ? 'El registro cambió. Actualizá los datos antes de continuar.'
            : response.status === 422 ? 'Revisá los datos ingresados antes de continuar.'
            : response.status === 429 ? 'Se realizaron demasiadas solicitudes. Esperá un momento e intentá nuevamente.'
            : 'No se pudo completar la operación. Si estabas guardando, verificá si se registró antes de repetirla.';
        const message = (details || errorData.message || fallback)
            + versionComparison
            + requestIdSuffix;

        if (response.status === 403 && errorData.code === 'PASSWORD_CHANGE_REQUIRED') {
            window.dispatchEvent(new CustomEvent('password-change-required'));
            throw new ApiError('Antes de continuar, tenés que reemplazar tu contraseña temporal.', response.status, errorData.code);
        }

        if (response.status === 403) {
            window.dispatchEvent(new CustomEvent('permission-denied', {
                detail: message || "No tenés permiso para realizar esta acción"
            }));
        }

        throw new ApiError(message, response.status, errorData.code);
    }

    // Some endpoints might return empty response
    const contentType = response.headers.get('content-type');
    // A proxy can return the SPA or a sign-in page with HTTP 200 during a
    // restart. Never turn that page into a successful write or an empty list.
    if (contentType?.toLowerCase().includes('text/html') && response.status !== 204) {
        throw new ApiError('No se pudo confirmar la respuesta del servidor. Verificá la operación antes de reintentar.', 502, 'INVALID_API_RESPONSE');
    }
    if (contentType && contentType.includes('application/json')) {
        return response.json();
    }

    return {} as T;
}

const api = {
    get: <T>(url: string, options?: RequestOptions) => request<T>(url, { ...options, method: 'GET' }),
    post: <T>(url: string, body?: any, options?: RequestOptions) =>
        request<T>(url, { ...options, method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body) }),
    put: <T>(url: string, body?: any, options?: RequestOptions) =>
        request<T>(url, { ...options, method: 'PUT', body: body instanceof FormData ? body : JSON.stringify(body) }),
    patch: <T>(url: string, body?: any, options?: RequestOptions) =>
        request<T>(url, { ...options, method: 'PATCH', body: body instanceof FormData ? body : JSON.stringify(body) }),
    delete: <T>(url: string, options?: RequestOptions) => request<T>(url, { ...options, method: 'DELETE' }),
};

export const getFileUrl = (path: string | null) => {
    if (!path) return '';
    if (path.startsWith('http')) return path;
    return `${BASE_URL}/files/${path}`;
};

export const getFilenameFromDisposition = (disposition: string | null) => {
    if (!disposition) return null;
    const encodedMatch = disposition.match(/filename\*=UTF-8''([^;]+)/i);
    if (encodedMatch) {
        try {
            return decodeURIComponent(encodedMatch[1].trim());
        } catch {
            return encodedMatch[1].trim();
        }
    }
    const match = disposition.match(/filename="([^"]+)"/i) || disposition.match(/filename=([^;]+)/i);
    return match ? match[1].trim() : null;
};

export const openAuthenticatedFile = async (path: string | null): Promise<'opened' | 'downloaded' | undefined> => {
    if (!path) return;

    const fileWindow = window.open('', '_blank');
    const response = await fetch(getFileUrl(path), { credentials: 'include', cache: 'no-store' });

    if (!response.ok) {
        fileWindow?.close();
        throw new Error('No se pudo abrir el archivo');
    }

    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    const contentType = response.headers.get('content-type') || blob.type;

    if (isWordDocument(path, contentType)) {
        fileWindow?.close();
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = getFilenameFromDisposition(response.headers.get('content-disposition')) || getFilenameFromPath(path);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(blobUrl);
        return 'downloaded';
    }

    if (fileWindow) {
        fileWindow.location.href = blobUrl;
    } else {
        window.open(blobUrl, '_blank');
    }
    return 'opened';
};

export const fetchAuthenticatedPdf = async (endpoint: string): Promise<Blob> => {
    const response = await fetch(`${BASE_URL}${endpoint}`, { credentials: 'include', cache: 'no-store' });
    if (response.status === 401) {
        localStorage.removeItem('user');
        window.dispatchEvent(new Event('logout'));
    }
    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || 'No se pudo generar el PDF');
    }
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/pdf')) {
        throw new Error('El servidor no devolvió un documento PDF válido');
    }
    return response.blob();
};

export const openAuthenticatedPdf = async (endpoint: string): Promise<void> => {
    const fileWindow = window.open('', '_blank');
    try {
        const blob = await fetchAuthenticatedPdf(endpoint);
        const blobUrl = URL.createObjectURL(blob);
        if (fileWindow) fileWindow.location.href = blobUrl;
        else window.open(blobUrl, '_blank', 'noopener,noreferrer');
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } catch (error) {
        fileWindow?.close();
        throw error;
    }
};

export default api;

