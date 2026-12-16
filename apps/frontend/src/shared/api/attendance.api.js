import { apiRequest } from './apiClient.js';

export const attendanceApi = {
    getEvents: (signal) => apiRequest('/attendance/events', { signal }),
    getParticipants: (eventId, signal) => apiRequest(`/attendance/events/${eventId}/participants`, { signal }),
    mark: (registrationId, status) => apiRequest(`/attendance/registrations/${registrationId}/attendance`, { method: 'PATCH', body: { status } }),
};
