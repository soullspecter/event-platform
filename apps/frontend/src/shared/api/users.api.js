const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3000').replace(/\/+$/, '');

async function request(path, { method = 'GET', body, signal } = {}) {
    const token = sessionStorage.getItem('access_token');
    if (!token) throw new Error('Необходимо войти в аккаунт.');

    const headers = {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
    };

    if (body !== undefined) headers['Content-Type'] = 'application/json';

    let response;
    try {
        response = await fetch(`${API_URL}${path}`, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
            signal,
        });
    } catch {
        throw new Error('Не удалось подключиться к серверу.');
    }

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await response.json() : await response.text();

    if (!response.ok) {
        const message = typeof data === 'string'
            ? data
            : Array.isArray(data?.message)
                ? data.message.join(' ')
                : data?.message || data?.error;
        throw new Error(message || `Ошибка сервера: ${response.status}`);
    }

    return data;
}

export const usersApi = {
    async getAll() {
        return request('/users');
    },

    async search(query, options = {}) {
        return request(`/users/search?q=${encodeURIComponent(query)}`, { signal: options.signal });
    },

    async createModerator(form) {
        return request('/users/moderators', {
            method: 'POST',
            body: {
                email: form.email.trim(),
                firstName: form.firstName.trim(),
                lastName: form.lastName.trim(),
                middleName: form.middleName.trim() || undefined,
                birthDate: form.birthDate,
            },
        });
    },

    async updateRole(userId, role) {
        return request(`/users/${userId}/role`, {
            method: 'PATCH',
            body: { role },
        });
    },
};
