
import { authApi } from './auth.api.js';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3000').replace(/\/+$/, '');

export const certificatesApi = {
    async getMyCertificates() {
        const token = authApi.getToken();

        if (!token) {
            throw new Error('Необходимо войти в аккаунт.');
        }

        const response = await fetch(`${API_URL}/certificates/my`, {
            headers: {
                Accept: 'application/json',
                Authorization: `Bearer ${token}`,
            },
        });

        const data = await response.json().catch(() => null);

        if (!response.ok) {
            throw new Error(data?.message || 'Не удалось загрузить сертификаты.');
        }

        return Array.isArray(data) ? data : [];
    },

    async getFonts() {
        const token = authApi.getToken();

        if (!token) {
            throw new Error('Необходимо войти в аккаунт.');
        }

        const response = await fetch(`${API_URL}/certificates/fonts`, {
            headers: {
                Accept: 'application/json',
                Authorization: `Bearer ${token}`,
            },
        });

        const data = await response.json().catch(() => null);

        if (!response.ok) {
            throw new Error(data?.message || 'Не удалось загрузить библиотеку шрифтов.');
        }

        return Array.isArray(data) ? data : [];
    },

    async downloadForEvent(eventId) {
        const token = authApi.getToken();

        if (!token) {
            throw new Error('Необходимо войти в аккаунт.');
        }

        const response = await fetch(
            `${API_URL}/certificates/events/${eventId}/download`,
            {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            },
        );

        if (!response.ok) {
            const data = await response.json().catch(() => null);
            throw new Error(data?.message || 'Не удалось скачать сертификат.');
        }

        const blob = await response.blob();
        const disposition = response.headers.get('Content-Disposition') || '';
        const match = disposition.match(/filename="?([^";]+)"?/i);

        return {
            blob,
            fileName: match?.[1] || `certificate-event-${eventId}.pdf`,
        };
    },

    async uploadFile({ fileName, category, contentType, base64 }) {
        const token = authApi.getToken();

        if (!token) {
            throw new Error('Необходимо войти в аккаунт.');
        }

        const headers = new Headers({
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
        });

        let response;

        try {
            response = await fetch(`${API_URL}/certificates/upload`, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    fileName,
                    category,
                    contentType,
                    base64,
                }),
            });
        } catch (error) {
            throw new Error('Не удалось подключиться к серверу для загрузки файла', {
                cause: error,
            });
        }

        const raw = await response.text();

        let data = null;

        if (raw) {
            try {
                data = JSON.parse(raw);
            } catch {
                data = raw;
            }
        }

        if (!response.ok) {
            const message = typeof data === 'string'
                ? data
                : data?.message || data?.error || `Ошибка загрузки (${response.status})`;

            throw new Error(message);
        }

        return data;
    },

    async seedBuiltinFonts() {
        const token = authApi.getToken();

        if (!token) {
            throw new Error('Необходимо войти в аккаунт.');
        }

        let response;

        try {
            response = await fetch(`${API_URL}/certificates/fonts/seed`, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    Authorization: `Bearer ${token}`,
                },
            });
        } catch (error) {
            throw new Error('Не удалось подключиться к серверу для загрузки шрифтов', {
                cause: error,
            });
        }

        const raw = await response.text();

        let data = null;

        if (raw) {
            try {
                data = JSON.parse(raw);
            } catch {
                data = raw;
            }
        }

        if (!response.ok) {
            const message = typeof data === 'string'
                ? data
                : data?.message || data?.error || `Ошибка загрузки шрифтов (${response.status})`;

            throw new Error(message);
        }

        return data;
    },
};
