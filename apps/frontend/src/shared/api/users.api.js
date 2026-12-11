import { apiRequest } from './apiClient.js';

export const usersApi = {
    getAll() {
        return apiRequest('/users');
    },

    getById(userId) {
        return apiRequest(`/users/${encodeURIComponent(userId)}`);
    },

    search(query, options = {}) {
        return apiRequest(`/users/search?q=${encodeURIComponent(query)}`, {
            signal: options.signal,
        });
    },

    // Эти операции сохраняют существующий интерфейс управления модераторами.
    updateRole(userId, role) {
        return apiRequest(`/users/${encodeURIComponent(userId)}/role`, {
            method: 'PATCH',
            body: { role },
        });
    },

    createModerator(form) {
        return apiRequest('/users/moderators', {
            method: 'POST',
            body: {
                email: String(form.email || '').trim(),
                firstName: String(form.firstName || '').trim(),
                lastName: String(form.lastName || '').trim(),
                middleName: String(form.middleName || '').trim() || undefined,
                birthDate: form.birthDate,
            },
        });
    },
};
