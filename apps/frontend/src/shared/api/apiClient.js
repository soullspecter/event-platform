const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3000').replace(/\/+$/, '');

// Access token существует только в памяти вкладки. Refresh token хранится
// backend исключительно в HttpOnly cookie и недоступен JavaScript.
let accessToken = null;
let refreshPromise = null;

function getErrorMessage(data, status) {
    const message = typeof data === 'string' ? data : Array.isArray(data?.message) ? data.message.join(' ') : data?.message || data?.error;

    return message || `Ошибка сервера: ${status}`;
}

async function parseResponse(response, responseType = 'json') {
    if (response.status === 204) return null;
    if (responseType === 'blob' || responseType === 'blob-response') return response.blob();

    const raw = await response.text();
    if (!raw) return null;

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
        try {
            return JSON.parse(raw);
        } catch {
            throw new Error('Сервер вернул некорректный JSON.');
        }
    }

    return raw;
}

async function refreshAccessToken() {
    if (!refreshPromise) {
        refreshPromise = (async () => {
            let response;
            try {
                response = await fetch(`${API_URL}/auth/refresh`, {
                    method: 'POST',
                    credentials: 'include',
                    headers: { Accept: 'application/json' },
                    cache: 'no-store',
                });
            } catch (error) {
                if (error?.name === 'AbortError') throw error;
            }

            if (!response.ok) {
                accessToken = null;
                sessionStorage.removeItem('user');
                return null;
            }

            const data = await parseResponse(response);
            accessToken = data?.accessToken || null;
            return accessToken;
        })().finally(() => {
            refreshPromise = null;
        });
    }

    return refreshPromise;
}

export async function apiRequest(path, options = {}) {
    const { method = 'GET', body, headers: customHeaders = {}, auth = true, retryAuth = true, signal, responseType = 'json' } = options;

    const headers = new Headers(customHeaders);
    headers.set('Accept', responseType === 'blob' || responseType === 'blob-response' ? '*/*' : 'application/json');

    let requestBody = body;
    if (body !== undefined && !(body instanceof FormData) && typeof body !== 'string' && !(body instanceof Blob)) {
        if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
        requestBody = JSON.stringify(body);
    }

    if (auth && accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

    let response;
    try {
        response = await fetch(`${API_URL}${path}`, {
            method,
            headers,
            body: requestBody,
            credentials: 'include',
            signal,
            cache: 'no-store',
        });
    } catch (error) {
        if (error?.name === 'AbortError') throw error;
    }

    if (response.status === 401 && auth && retryAuth) {
        const newToken = await refreshAccessToken();
        if (newToken) {
            return apiRequest(path, { ...options, retryAuth: false });
        }
    }

    const data = await parseResponse(response, responseType);
    if (!response.ok) throw new Error(getErrorMessage(data, response.status));

    return responseType === 'response' || responseType === 'blob-response' ? { data, response } : data;
}

export function setAccessToken(token) {
    accessToken = token || null;
}

export function getAccessToken() {
    return accessToken;
}

export function clearLocalSession() {
    accessToken = null;
    sessionStorage.removeItem('user');
}

export async function restoreAccessToken() {
    if (accessToken) return accessToken;
    return refreshAccessToken();
}

export { API_URL };
