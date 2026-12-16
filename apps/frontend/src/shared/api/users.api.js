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

    getAvailableEvents() { return apiRequest('/users/moderators/available-events'); },
    getModeratorEvents(id) { return apiRequest(`/users/${id}/moderator-events`); },
    assignModerator(id, eventId) { return apiRequest(`/users/${id}/moderator-events`, { method: 'POST', body: { eventId: Number(eventId) } }); },
    revokeModerator(id, eventId) { return apiRequest(`/users/${id}/moderator-events/${eventId}`, { method: 'DELETE' }); },
};
