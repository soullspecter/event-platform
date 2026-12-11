import { apiRequest } from './apiClient.js';

export const questionnairesApi = {
    getForEvent(eventId) {
        return apiRequest(`/questionnaires/event/${encodeURIComponent(eventId)}`);
    },

    getAvailable(eventId) {
        return apiRequest(`/questionnaires/available/${encodeURIComponent(eventId)}`);
    },

    submit(questionnaireId, answers) {
        return apiRequest(`/questionnaires/${encodeURIComponent(questionnaireId)}/submit`, {
            method: 'POST',
            body: { answers },
        });
    },
};
