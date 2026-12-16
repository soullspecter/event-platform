import { apiRequest } from './apiClient.js';

function request(path, options = {}) {
    return apiRequest(path, options);
}

function post(path, payload) {
    return request(path, { method: 'POST', body: payload });
}

function patch(path, payload) {
    return request(path, { method: 'PATCH', body: payload });
}

function remove(path) {
    return request(path, { method: 'DELETE' });
}

export const eventsApi = {
    createDraft(payload) { return post('/events/drafts', payload); },
    updateDraft(eventId, payload) { return patch(`/events/${eventId}/draft`, payload); },
    publishEvent(eventId) { return post(`/events/${eventId}/publish`); },
    getForManagement(eventId) { return request(`/events/${eventId}/manage`); },
    getMyEvents() { return request('/events/mine'); },
    getUpcoming(options = {}) { return request('/events?period=upcoming', options); },
    getHistory() { return request('/events?period=history'); },
    getPublished() { return request('/events'); },
    getPublishedById(eventId) { return request(`/events/${eventId}`); },
    deleteEvent(eventId) { return remove(`/events/${eventId}`); },
    getDrafts() { return request('/events/drafts'); },

    createProgram(eventId, payload) { return post(`/programs/event/${eventId}`, payload); },
    getPrograms(eventId) { return request(`/programs/event/${eventId}`); },
    getProgram(programId) { return request(`/programs/${programId}`); },
    updateProgram(programId, payload) { return patch(`/programs/${programId}`, payload); },
    deleteProgram(programId) { return remove(`/programs/${programId}`); },

    getCommonSchedule(eventId) { return request(`/events/${eventId}/common-schedule`); },
    createCommonScheduleItem(eventId, payload) { return post(`/events/${eventId}/common-schedule`, payload); },
    updateCommonScheduleItem(eventId, commonItemId, payload) { return patch(`/events/${eventId}/common-schedule/${commonItemId}`, payload); },
    deleteCommonScheduleItem(eventId, commonItemId) { return remove(`/events/${eventId}/common-schedule/${commonItemId}`); },

    getSchedule(eventId) { return request(`/schedule/${eventId}/mine`); },
    updateScheduleItem(eventId, scheduleItemId, payload) { return patch(`/schedule/${eventId}/${scheduleItemId}`, payload); },
    deleteScheduleItem(eventId, scheduleItemId) { return remove(`/schedule/${eventId}/${scheduleItemId}`); },

    getMySelections(eventId) { return request(`/events/${eventId}/selections`); },
    selectScheduleItem(eventId, scheduleItemId) { return post(`/events/${eventId}/selections/${scheduleItemId}`); },
    unselectScheduleItem(eventId, scheduleItemId) { return remove(`/events/${eventId}/selections/${scheduleItemId}`); },

    async getLocationPlaces() {
        const locations = await request('/locations');
        if (!Array.isArray(locations)) return [];
        return locations.flatMap((location) => (location.places || []).map((place) => ({
            ...place,
            location: {
                locationId: location.locationId,
                name: location.name,
                address: location.address,
            },
        })));
    },
};

export const registrationsApi = {
    getStatus(eventId) { return request(`/events/${eventId}/registration/status`); },
    register(eventId) { return post(`/events/${eventId}/registration`); },
    unregister(eventId) { return remove(`/events/${eventId}/registration`); },
};
