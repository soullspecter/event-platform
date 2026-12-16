import { useCallback, useEffect, useState } from 'react';
import { Search, Users, UserRound, Copy, Check, RefreshCw, ArrowUpRight, UserRoundMinus, Link2 } from 'lucide-react';
import { usersApi } from '../../../shared/api/users.api.js';
import { authApi } from '../../../shared/api/auth.api.js';
import './ModeratorsPage.scss';

const idOf = (u) => u.userId ?? u.id;
const roleOf = (u) => u.role?.roleName || u.role?.role_name || u.roleName || u.roles?.[0] || '';
const nameOf = (u) => [u.lastName, u.firstName, u.middleName].filter(Boolean).join(' ') || u.email;
const arrayOf = (data) => (Array.isArray(data) ? data : data?.users || []);
const dateTime = (value) => (value ? new Date(value).toLocaleString('ru-RU', { timeZone: 'Asia/Yekaterinburg' }) : '—');

function EventPicker({ picker, onClose, onConfirm }) {
    const [events, setEvents] = useState([]);
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        let active = true;
        Promise.all([usersApi.getAvailableEvents(), picker.user ? usersApi.getModeratorEvents(idOf(picker.user)) : []])
            .then(([available, assigned]) => {
                if (active) setEvents(available.filter((e) => !assigned.some((a) => a.active && a.eventId === e.eventId)));
            })
            .catch((e) => {
                if (active) setError(e.message);
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [picker]);
    useEffect(() => {
        const handler = (e) => {
            if (e.key === 'Escape' && !busy) onClose();
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [busy, onClose]);
    const visible = events.filter((e) => (e.title || '').toLowerCase().includes(query.trim().toLowerCase()));
    async function confirm() {
        if (!selected || busy) return;
        setBusy(true);
        setError('');
        try {
            await onConfirm(selected);
            onClose();
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy(false);
        }
    }
    return (
        <div className="moderator-picker-overlay" onClick={() => !busy && onClose()}>
            <section className="moderator-picker" role="dialog" aria-modal="true" aria-label="Выбор мероприятия" onClick={(e) => e.stopPropagation()}>
                <h2>{picker.user ? `Назначение: ${nameOf(picker.user)}` : 'Мероприятие для приглашения'}</h2>
                <div className="moderators-page__search-field">
                    <Search size={19} />
                    <input
                        autoFocus
                        value={query}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setSelected(null);
                        }}
                        placeholder="Поиск мероприятия"
                    />
                </div>
                {error && (
                    <p role="alert" className="moderators-page__alert moderators-page__alert--error">
                        {error}
                    </p>
                )}
                <div className="moderator-picker__list">
                    {loading ? (
                        <p>Загрузка...</p>
                    ) : !visible.length ? (
                        <p>Доступных мероприятий нет.</p>
                    ) : (
                        visible.map((e) => (
                            <button type="button" key={e.eventId} aria-pressed={selected?.eventId === e.eventId} disabled={busy} onClick={() => setSelected(e)}>
                                <strong>{e.title || 'Без названия'}</strong>
                                <span>
                                    {e.startDate} — {e.endDate} · до {dateTime(e.endsAt)}
                                </span>
                            </button>
                        ))
                    )}
                </div>
                <div className="moderator-picker__actions">
                    <button type="button" disabled={busy} onClick={onClose}>
                        Отмена
                    </button>
                    <button type="button" className="moderators-page__submit" disabled={!selected || busy} onClick={confirm}>
                        {busy ? 'Сохранение...' : 'Подтвердить'}
                    </button>
                </div>
            </section>
        </div>
    );
}

export default function ModeratorsPage() {
    const [tab, setTab] = useState('search');
    const [query, setQuery] = useState('');
    const [results, setResults] = useState([]);
    const [searched, setSearched] = useState(false);
    const [searching, setSearching] = useState(false);
    const [moderators, setModerators] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [picker, setPicker] = useState(null);
    const [invitation, setInvitation] = useState(null);
    const [copied, setCopied] = useState(false);
    const load = useCallback(async () => {
        setLoading(true);
        try {
            const users = arrayOf(await usersApi.getAll());
            const rows = await Promise.all(
                users.filter((u) => roleOf(u) === 'moderator').map(async (u) => ({ ...u, assignments: (await usersApi.getModeratorEvents(idOf(u))).filter((e) => e.active) })),
            );
            setModerators(rows.filter((u) => u.assignments.length));
            setResults((old) => old.map((u) => users.find((v) => idOf(v) === idOf(u)) || u));
        } catch (e) {
            setError(e.message);
        } finally {
            setLoading(false);
        }
    }, []);
    useEffect(() => {
        void load();
    }, [load]);
    async function search(e) {
        e.preventDefault();
        if (query.trim().length < 2) return;
        setSearching(true);
        setError('');
        try {
            setResults(arrayOf(await usersApi.search(query.trim())).filter((u) => ['user', 'moderator'].includes(roleOf(u))));
            setSearched(true);
        } catch (e) {
            setError(e.message);
        } finally {
            setSearching(false);
        }
    }
    async function confirm(event) {
        if (picker.user) {
            await usersApi.assignModerator(idOf(picker.user), event.eventId);
            await load();
        } else {
            const result = await authApi.createModeratorInvitation(event.eventId);
            setInvitation({ ...result, title: event.title, url: `${window.location.origin}/register-moderator?token=${encodeURIComponent(result.token)}` });
            setCopied(false);
        }
    }
    async function revoke(user, event) {
        if (busy || !window.confirm(`Отозвать полномочия на мероприятии «${event.title}»?`)) return;
        setBusy(true);
        setError('');
        try {
            await usersApi.revokeModerator(idOf(user), event.eventId);
            await load();
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy(false);
        }
    }
    async function copy() {
        try {
            await navigator.clipboard.writeText(invitation.url);
            setCopied(true);
        } catch {
            setError('Не удалось скопировать ссылку. Скопируйте её вручную.');
        }
    }
    function userRow(user) {
        return (
            <article className="moderators-page__user" key={idOf(user)}>
                <div className="moderators-page__avatar">
                    <UserRound size={20} />
                </div>
                <div className="moderators-page__user-info">
                    <strong>{nameOf(user)}</strong>
                    <span>{user.email}</span>
                </div>
                <span className={`moderators-page__role ${roleOf(user) === 'moderator' ? 'moderators-page__role--moderator' : ''}`}>{roleOf(user) === 'moderator' ? 'Модератор' : 'Пользователь'}</span>
                <button type="button" className="moderators-page__small-action" onClick={() => setPicker({ user })}>
                    <ArrowUpRight size={16} />
                    Назначить
                </button>
            </article>
        );
    }
    return (
        <main className="moderators-page">
            <header className="moderators-page__header">
                <h1>Управление модераторами</h1>
            </header>
            <section className="moderators-page__summary">
                <div className="moderators-page__summary-icon">
                    <Users size={21} />
                </div>
                <div>
                    <strong>{moderators.length}</strong>
                    <span>Действующих модераторов</span>
                </div>
                <button type="button" className="moderators-page__refresh" disabled={loading} onClick={load}>
                    <RefreshCw size={16} />
                    Обновить
                </button>
            </section>
            {error && (
                <p role="alert" className="moderators-page__alert moderators-page__alert--error">
                    {error}
                </p>
            )}
            <section className="moderators-page__workspace">
                <div className="moderators-page__tabs" role="tablist">
                    <button role="tab" aria-selected={tab === 'search'} className={tab === 'search' ? 'is-active' : ''} onClick={() => setTab('search')}>
                        <Search size={17} />
                        Найти пользователя
                    </button>
                    <button role="tab" aria-selected={tab === 'invite'} className={tab === 'invite' ? 'is-active' : ''} onClick={() => setTab('invite')}>
                        <Link2 size={17} />
                        Пригласить по ссылке
                    </button>
                </div>
                {tab === 'search' ? (
                    <div className="moderators-page__tab-panel">
                        <div className="moderators-page__section-heading">
                            <h2>Назначить существующего пользователя</h2>
                            <p>Найдите пользователя и выберите мероприятие.</p>
                        </div>
                        <form className="moderators-page__search" onSubmit={search}>
                            <div className="moderators-page__search-field">
                                <Search size={19} />
                                <input
                                    value={query}
                                    onChange={(e) => {
                                        setQuery(e.target.value);
                                        setSearched(false);
                                        setResults([]);
                                    }}
                                    placeholder="ФИО или email"
                                />
                            </div>
                            <button disabled={searching || query.trim().length < 2}>{searching ? 'Ищем...' : 'Найти'}</button>
                        </form>
                        <div className="moderators-page__results">
                            {results.map(userRow)}
                            {searched && !results.length && <p>Пользователи не найдены.</p>}
                        </div>
                    </div>
                ) : (
                    <div className="moderators-page__tab-panel">
                        <div className="moderators-page__section-heading">
                            <h2>Приглашение модератора</h2>
                            <p>Выберите мероприятие. Одноразовая ссылка действует до 48 часов, пока мероприятие доступно для назначения.</p>
                        </div>
                        <button type="button" className="moderators-page__submit" onClick={() => setPicker({})}>
                            <Link2 size={17} />
                            Создать ссылку приглашения
                        </button>
                        {invitation && (
                            <div className="moderators-page__password">
                                <strong>{invitation.title}</strong>
                                <p>Срок ссылки: {dateTime(invitation.expiresAt)} (ЕКБ)</p>
                                <div className="moderators-page__password-value">
                                    <code className="moderators-page__invite-url">{invitation.url}</code>
                                    <button type="button" onClick={copy}>
                                        {copied ? <Check size={18} /> : <Copy size={18} />} {copied ? 'Скопировано' : 'Копировать'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </section>
            <section className="moderators-page__list-section">
                <div className="moderators-page__section-heading">
                    <h2>Действующие модераторы</h2>
                    <p>Полномочия прекращаются через 30 минут после окончания мероприятия.</p>
                </div>
                {loading ? (
                    <p>Загрузка...</p>
                ) : !moderators.length ? (
                    <p>Нет назначенных модераторов.</p>
                ) : (
                    <div className="moderators-page__moderator-list">
                        {moderators.map((u) => (
                            <div className="moderator-assignment-card" key={idOf(u)}>
                                {userRow(u)}
                                {u.assignments.map((e) => (
                                    <div className="moderator-assignment" key={e.eventId}>
                                        <div>
                                            <strong>{e.title}</strong>
                                            <span>Полномочия до {dateTime(new Date(new Date(e.endsAt).getTime() + 1800000))} (ЕКБ)</span>
                                        </div>
                                        <button type="button" className="moderators-page__remove" disabled={busy} onClick={() => revoke(u, e)}>
                                            <UserRoundMinus size={16} />
                                            Отозвать
                                        </button>
                                    </div>
                                ))}
                            </div>
                        ))}
                    </div>
                )}
            </section>
            {picker && <EventPicker picker={picker} onClose={() => setPicker(null)} onConfirm={confirm} />}
        </main>
    );
}
