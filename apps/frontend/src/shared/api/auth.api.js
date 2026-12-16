import { apiRequest, clearLocalSession, getAccessToken, restoreAccessToken, setAccessToken } from './apiClient.js';

const USER_KEY = 'user';
let restorePromise = null;
let sessionReady = false;
const sessionListeners = new Set();

function notifySession() {
    sessionListeners.forEach((listener) => listener());
}

function setSessionReady(value) {
    sessionReady = value;
    notifySession();
}

function saveSession(data) {
    if (!data?.accessToken || !data?.user) {
        throw new Error('Сервер вернул неожиданный ответ авторизации.');
    }

    setAccessToken(data.accessToken);
    sessionStorage.setItem(USER_KEY, JSON.stringify(data.user));
    setSessionReady(true);
    return data;
}

function getUser() {
    const value = sessionStorage.getItem(USER_KEY);
    if (!value) return null;
    try {
        return JSON.parse(value);
    } catch {
        sessionStorage.removeItem(USER_KEY);
        return null;
    }
}

function registrationPayload(form) {
    return {
        email: String(form.email || '').trim(),
        firstName: String(form.firstName || '').trim(),
        lastName: String(form.lastName || '').trim(),
        middleName: String(form.middleName || '').trim() || undefined,
        birthDate: form.birthDate,
        password: form.password,
    };
}

export const authApi = {
    async register(form) {
        return saveSession(
            await apiRequest('/auth/register', {
                method: 'POST',
                body: registrationPayload(form),
                auth: false,
            }),
        );
    },

    async registerAdmin(form) {
        return saveSession(
            await apiRequest('/auth/register-admin', {
                method: 'POST',
                body: registrationPayload(form),
            }),
        );
    },

    async registerEmployee(form) {
        return saveSession(
            await apiRequest('/auth/register-employee', {
                method: 'POST',
                body: registrationPayload(form),
            }),
        );
    },

    createModeratorInvitation(eventId) {
        return apiRequest('/auth/moderator-invitations', {
            method: 'POST',
            body: { eventId: Number(eventId) },
        });
    },

    getModeratorInvitation(invitationToken) {
        return apiRequest(`/auth/moderator-invitations/${encodeURIComponent(invitationToken)}`, {
            auth: false,
        });
    },

    cancelModeratorInvitation(invitationId) {
        return apiRequest(`/auth/moderator-invitations/${encodeURIComponent(invitationId)}/cancel`, {
            method: 'POST',
        });
    },

    async acceptModeratorInvitation(token) {
        const result = await apiRequest(`/auth/moderator-invitations/${encodeURIComponent(token)}/accept`, { method: 'POST' });
        await this.getProfile();
        return result;
    },

    async registerModeratorInvitation(invitationToken, form) {
        return saveSession(await apiRequest(`/auth/moderator-invitations/${encodeURIComponent(invitationToken)}/register`, { method: 'POST', body: registrationPayload(form), auth: false }));
    },

    async login(form) {
        return saveSession(
            await apiRequest('/auth/login', {
                method: 'POST',
                body: { email: String(form.email || '').trim(), password: form.password },
                auth: false,
            }),
        );
    },

    async getProfile() {
        const data = await apiRequest('/auth/profile');
        if (!data?.user) throw new Error('Backend не вернул данные пользователя.');
        const previous = getUser();
        sessionStorage.setItem(USER_KEY, JSON.stringify(data.user));
        if (JSON.stringify(previous) !== JSON.stringify(data.user)) notifySession();
        return data.user;
    },

    async restoreSession() {
        if (restorePromise) return restorePromise;
        restorePromise = (async () => {
            try {
                const token = await restoreAccessToken();
                if (!token) {
                    clearLocalSession();
                    return null;
                }
                const user = await this.getProfile();
                setSessionReady(true);
                return user;
            } catch {
                clearLocalSession();
                return null;
            } finally {
                setSessionReady(true);
                restorePromise = null;
            }
        })();
        return restorePromise;
    },

    getToken() {
        return getAccessToken();
    },

    getUser,

    setUser(user) {
        if (user) sessionStorage.setItem(USER_KEY, JSON.stringify(user));
        else sessionStorage.removeItem(USER_KEY);
        notifySession();
    },

    isSessionReady() {
        return sessionReady;
    },

    subscribeSession(listener) {
        sessionListeners.add(listener);
        return () => sessionListeners.delete(listener);
    },

    async logout() {
        try {
            await apiRequest('/auth/logout', {
                method: 'POST',
                auth: false,
                retryAuth: false,
            });
        } finally {
            clearLocalSession();
            setSessionReady(true);
        }
    },
};
