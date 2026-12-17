import { apiBaseUrl, getFilenameFromDisposition } from './api';

export const binaryResponse = async (endpoint: string) => {
    const response = await fetch(`${apiBaseUrl}${endpoint}`, { credentials: 'include', cache: 'no-store' });
    if (response.status === 401) { localStorage.removeItem('user'); window.dispatchEvent(new Event('logout')); }
    if (!response.ok) { const error = await response.json().catch(() => ({})); throw new Error(error.message || 'No se pudo descargar el archivo'); }
    return response;
};

export const downloadResponse = async (response: Response, fallbackName: string) => {
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = getFilenameFromDisposition(response.headers.get('Content-Disposition')) || fallbackName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
};
