import { apiRequest } from './apiClient.js';

export const certificatesApi = {
    async getMyCertificates() {
        const data = await apiRequest('/certificates/my');
        return Array.isArray(data) ? data : [];
    },

    async getFonts() {
        const data = await apiRequest('/certificates/fonts');
        return Array.isArray(data) ? data : [];
    },

    async downloadForEvent(eventId) {
        const { data: blob, response } = await apiRequest(
            `/certificates/events/${encodeURIComponent(eventId)}/download`,
            { responseType: 'blob-response' },
        );
        const disposition = response.headers.get('Content-Disposition') || '';
        const match = disposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
        const fileName = decodeURIComponent(match?.[1] || match?.[2] || `certificate-event-${eventId}.pdf`);
        return { blob, fileName };
    },

    uploadFile({ fileName, category, contentType, base64 }) {
        return apiRequest('/certificates/upload', {
            method: 'POST',
            body: { fileName, category, contentType, base64 },
        });
    },

    seedBuiltinFonts() {
        return apiRequest('/certificates/fonts/seed', { method: 'POST' });
    },
};
