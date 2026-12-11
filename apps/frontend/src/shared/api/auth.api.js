const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3000').replace(/\/+$/, '');

const TOKEN_KEY = 'access_token';
const USER_KEY = 'user';

async function request(path, { method = 'GET', body, token } = {}) {
    const headers = {
        Accept: 'application/json',
    };

    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    let response;

    try {
        response = await fetch(`${API_URL}${path}`, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
        });
    } catch {
        throw new Error('Не удалось подключиться к серверу. Проверь, запущен ли backend.');
    }

    const contentType = response.headers.get('content-type') || '';
    let data;

    try {
        data = contentType.includes('application/json') ? await response.json() : await response.text();
    } catch {
        throw new Error('Сервер вернул некорректный ответ.');
    }

    if (!response.ok) {
        const message = typeof data === 'string' ? data : Array.isArray(data?.message) ? data.message.join(' ') : data?.message || data?.error;

        throw new Error(message || `Ошибка сервера: ${response.status}`);
    }

    return data;
}

function saveSession(data) {
    if (!data?.accessToken || !data?.user) {
        throw new Error('Сервер вернул неожиданный ответ авторизации.');
    }

    sessionStorage.setItem(TOKEN_KEY, data.accessToken);
    sessionStorage.setItem(USER_KEY, JSON.stringify(data.user));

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

export const authApi = {
    async register(form) {
        const data = await request('/auth/register', {
            method: 'POST',
            body: {
                email: form.email.trim(),
                firstName: form.firstName.trim(),
                lastName: form.lastName.trim(),
                middleName: form.middleName?.trim() || undefined,
                birthDate: form.birthDate,
                password: form.password,
            },
        });

        return saveSession(data);
    },

    async createModeratorInvitation() {
        const token = sessionStorage.getItem(TOKEN_KEY);
        if (!token) throw new Error('Необходимо войти в аккаунт.');
        return request('/auth/moderator-invitations', { method: 'POST', token });
    },

    async getModeratorInvitation(invitationToken) {
        return request(`/auth/moderator-invitations/${encodeURIComponent(invitationToken)}`);
    },

    async registerModeratorInvitation(invitationToken, form) {
        const data = await request(`/auth/moderator-invitations/${encodeURIComponent(invitationToken)}/register`, {
            method: 'POST',
            body: {
                email: form.email.trim(), firstName: form.firstName.trim(), lastName: form.lastName.trim(),
                middleName: form.middleName?.trim() || undefined, birthDate: form.birthDate, password: form.password,
            },
        });
        return saveSession(data);
    },

    async login(form) {
        const data = await request('/auth/login', {
            method: 'POST',
            body: {
                email: form.email.trim(),
                password: form.password,
            },
        });

        return saveSession(data);
    },

    async getProfile() {
        const token = sessionStorage.getItem(TOKEN_KEY);

        if (!token) {
            throw new Error('Необходимо войти в аккаунт.');
        }

        const data = await request('/auth/profile', { token });

        if (!data?.user) {
            throw new Error('Backend не вернул данные пользователя.');
        }

        sessionStorage.setItem(USER_KEY, JSON.stringify(data.user));

        return data.user;
    },

    getToken() {
        return sessionStorage.getItem(TOKEN_KEY);
    },

    getUser,

    logout() {
        sessionStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(USER_KEY);
    },
};
