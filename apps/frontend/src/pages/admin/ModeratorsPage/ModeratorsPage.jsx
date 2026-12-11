import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, UserPlus, Users, ShieldCheck, UserRound, Copy, Check, RefreshCw, ArrowUpRight, UserRoundMinus, Link2 } from 'lucide-react';

import { usersApi } from '../../../shared/api/users.api.js';
import { authApi } from '../../../shared/api/auth.api.js';
import './ModeratorsPage.scss';

function getRoleName(user) {
    return user.role?.roleName || user.role?.role_name || user.roleName || user.roles?.[0] || '';
}

function getUserId(user) {
    return user.userId ?? user.id;
}

function getFullName(user) {
    return [user.lastName, user.firstName, user.middleName].filter(Boolean).join(' ') || user.email;
}

function getErrorMessage(error) {
    return error?.message || 'Произошла ошибка. Попробуйте ещё раз.';
}

const initialForm = {
    firstName: '',
    lastName: '',
    middleName: '',
    email: '',
    birthDate: '',
};

export default function ModeratorsPage() {
    const [moderators, setModerators] = useState([]);
    const [loading, setLoading] = useState(true);
    const [pageError, setPageError] = useState('');
    const [activeTab, setActiveTab] = useState('search');

    const [query, setQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [searching, setSearching] = useState(false);
    const [searchError, setSearchError] = useState('');
    const [updatingId, setUpdatingId] = useState(null);

    const [form, setForm] = useState(initialForm);
    const [creating, setCreating] = useState(false);
    const [createError, setCreateError] = useState('');
    const [createdAccount, setCreatedAccount] = useState(null);
    const [copied, setCopied] = useState(false);

    const [invitation, setInvitation] = useState(null);
    const [invitationLoading, setInvitationLoading] = useState(false);
    const [invitationCopied, setInvitationCopied] = useState(false);

    // Получение списка модераторов без изменения React-состояния.
    const fetchModerators = useCallback(async () => {
        const result = await usersApi.getAll();

        const users = Array.isArray(result) ? result : result?.users || [];

        return users.filter((user) => getRoleName(user) === 'moderator');
    }, []);

    // Первоначальная загрузка.
    useEffect(() => {
        let active = true;

        async function initialize() {
            try {
                const users = await fetchModerators();

                if (active) {
                    setModerators(users);
                    setPageError('');
                }
            } catch (error) {
                if (active) {
                    setPageError(getErrorMessage(error));
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }

        initialize();

        return () => {
            active = false;
        };
    }, [fetchModerators]);

    // Обновление списка после действий пользователя.
    async function loadModerators() {
        setLoading(true);
        setPageError('');

        try {
            const users = await fetchModerators();
            setModerators(users);
        } catch (error) {
            setPageError(getErrorMessage(error));
        } finally {
            setLoading(false);
        }
    }

    const currentModeratorIds = useMemo(() => new Set(moderators.map((user) => String(getUserId(user)))), [moderators]);

    // Поиск пользователей.
    async function handleSearch(event) {
        event.preventDefault();

        if (query.trim().length < 2) {
            setSearchError('Введите минимум 2 символа для поиска.');
            return;
        }

        setSearching(true);
        setSearchError('');

        try {
            const result = await usersApi.search(query.trim());

            setSearchResults(Array.isArray(result) ? result : result?.users || []);
        } catch (error) {
            setSearchError(getErrorMessage(error));
            setSearchResults([]);
        } finally {
            setSearching(false);
        }
    }

    // Назначение модератора.
    async function handlePromote(user) {
        const id = getUserId(user);

        setUpdatingId(id);
        setSearchError('');

        try {
            await usersApi.updateRole(id, 'moderator');

            setSearchResults((current) =>
                current.map((item) =>
                    String(getUserId(item)) === String(id)
                        ? {
                              ...item,
                              role: {
                                  ...(item.role || {}),
                                  roleName: 'moderator',
                              },
                          }
                        : item,
                ),
            );

            await loadModerators();
        } catch (error) {
            setSearchError(getErrorMessage(error));
        } finally {
            setUpdatingId(null);
        }
    }

    // Снятие роли модератора.
    async function handleRemove(user) {
        const id = getUserId(user);

        setUpdatingId(id);
        setPageError('');

        try {
            await usersApi.updateRole(id, 'user');

            setModerators((current) => current.filter((item) => String(getUserId(item)) !== String(id)));
        } catch (error) {
            setPageError(getErrorMessage(error));
        } finally {
            setUpdatingId(null);
        }
    }

    // Изменение полей формы.
    function updateForm(event) {
        const { name, value } = event.target;

        setForm((current) => ({
            ...current,
            [name]: value,
        }));
    }

    // Создание аккаунта модератора.
    async function handleCreate(event) {
        event.preventDefault();

        setCreating(true);
        setCreateError('');
        setCreatedAccount(null);

        try {
            const result = await usersApi.createModerator(form);

            setCreatedAccount(result);
            setForm(initialForm);

            await loadModerators();
        } catch (error) {
            setCreateError(getErrorMessage(error));
        } finally {
            setCreating(false);
        }
    }

    // Создание приглашения.
    async function handleCreateInvitation() {
        setInvitationLoading(true);
        setCreateError('');
        setInvitation(null);

        try {
            const result = await authApi.createModeratorInvitation();

            setInvitation({
                ...result,
                url: `${window.location.origin}/register-moderator?token=${encodeURIComponent(result.token)}`,
            });
        } catch (error) {
            setCreateError(getErrorMessage(error));
        } finally {
            setInvitationLoading(false);
        }
    }

    // Копирование ссылки.
    async function copyInvitation() {
        if (!invitation?.url) return;

        try {
            await navigator.clipboard.writeText(invitation.url);

            setInvitationCopied(true);

            window.setTimeout(() => setInvitationCopied(false), 1800);
        } catch {
            setCreateError('Не удалось скопировать ссылку.');
        }
    }

    // Копирование пароля.
    async function copyPassword() {
        if (!createdAccount?.generatedPassword) return;

        try {
            await navigator.clipboard.writeText(createdAccount.generatedPassword);

            setCopied(true);

            window.setTimeout(() => setCopied(false), 1800);
        } catch {
            setCreateError('Не удалось скопировать пароль. Выделите его и скопируйте вручную.');
        }
    }

    return (
        <main className="moderators-page">
            <header className="moderators-page__header">
                <div>
                    <span className="moderators-page__eyebrow">АДМИНИСТРИРОВАНИЕ</span>

                    <h1>Управление модераторами</h1>

                    <p>Назначайте модераторов из существующих пользователей или создавайте новые аккаунты.</p>
                </div>

                <div className="moderators-page__header-icon">
                    <ShieldCheck size={28} />
                </div>
            </header>

            <section className="moderators-page__summary">
                <div className="moderators-page__summary-icon">
                    <Users size={21} />
                </div>

                <div>
                    <strong>{moderators.length}</strong>
                    <span>Действующих модераторов</span>
                </div>

                <button type="button" className="moderators-page__refresh" onClick={loadModerators} disabled={loading}>
                    <RefreshCw size={16} className={loading ? 'is-spinning' : ''} />
                    Обновить
                </button>
            </section>

            <section className="moderators-page__workspace">
                <div className="moderators-page__tabs" role="tablist" aria-label="Добавление модератора">
                    <button type="button" role="tab" aria-selected={activeTab === 'search'} className={activeTab === 'search' ? 'is-active' : ''} onClick={() => setActiveTab('search')}>
                        <Search size={17} />
                        Найти пользователя
                    </button>

                    <button type="button" role="tab" aria-selected={activeTab === 'create'} className={activeTab === 'create' ? 'is-active' : ''} onClick={() => setActiveTab('create')}>
                        <UserPlus size={17} />
                        Создать аккаунт
                    </button>

                    <button type="button" role="tab" aria-selected={activeTab === 'invite'} className={activeTab === 'invite' ? 'is-active' : ''} onClick={() => setActiveTab('invite')}>
                        <Link2 size={17} />
                        Пригласить по ссылке
                    </button>
                </div>

                {activeTab === 'search' ? (
                    <div className="moderators-page__tab-panel">
                        <div className="moderators-page__section-heading">
                            <h2>Назначить существующего пользователя</h2>
                            <p>Найдите аккаунт по имени, фамилии или адресу электронной почты.</p>
                        </div>

                        <form className="moderators-page__search" onSubmit={handleSearch}>
                            <div className="moderators-page__search-field">
                                <Search size={19} />
                                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Например, Иван Иванов или ivan@mail.com" />
                            </div>

                            <button type="submit" disabled={searching || query.trim().length < 2}>
                                {searching ? 'Ищем...' : 'Найти'}
                            </button>
                        </form>

                        {searchError && (
                            <p className="moderators-page__alert moderators-page__alert--error" role="alert">
                                {searchError}
                            </p>
                        )}

                        {searchResults.length > 0 && (
                            <div className="moderators-page__results">
                                {searchResults.map((user) => {
                                    const id = getUserId(user);

                                    const isModerator = getRoleName(user) === 'moderator' || currentModeratorIds.has(String(id));

                                    return (
                                        <article className="moderators-page__user" key={id}>
                                            <div className="moderators-page__avatar">
                                                <UserRound size={20} />
                                            </div>

                                            <div className="moderators-page__user-info">
                                                <strong>{getFullName(user)}</strong>
                                                <span>{user.email}</span>
                                            </div>

                                            <span className={`moderators-page__role ${isModerator ? 'moderators-page__role--moderator' : ''}`}>{isModerator ? 'Модератор' : 'Пользователь'}</span>

                                            <button type="button" className="moderators-page__small-action" onClick={() => handlePromote(user)} disabled={isModerator || updatingId === id}>
                                                {isModerator ? (
                                                    <>
                                                        <Check size={16} />
                                                        Назначен
                                                    </>
                                                ) : (
                                                    <>
                                                        <ArrowUpRight size={16} />
                                                        Назначить
                                                    </>
                                                )}
                                            </button>
                                        </article>
                                    );
                                })}
                            </div>
                        )}

                        {!searching && query.trim().length >= 2 && searchResults.length === 0 && !searchError && (
                            <div className="moderators-page__empty-small">По этому запросу ничего не найдено.</div>
                        )}
                    </div>
                ) : activeTab === 'create' ? (
                    <div className="moderators-page__tab-panel">
                        <div className="moderators-page__section-heading">
                            <h2>Создать аккаунт модератора</h2>
                            <p>Система создаст пароль из 8 символов. Сохраните его и передайте новому модератору.</p>
                        </div>

                        <form className="moderators-page__form" onSubmit={handleCreate}>
                            <label>
                                Фамилия
                                <input name="lastName" value={form.lastName} onChange={updateForm} required maxLength={100} />
                            </label>

                            <label>
                                Имя
                                <input name="firstName" value={form.firstName} onChange={updateForm} required maxLength={100} />
                            </label>

                            <label>
                                Отчество <span>(необязательно)</span>
                                <input name="middleName" value={form.middleName} onChange={updateForm} maxLength={100} />
                            </label>

                            <label>
                                Email
                                <input name="email" type="email" value={form.email} onChange={updateForm} required maxLength={255} />
                            </label>

                            <label>
                                Дата рождения
                                <input name="birthDate" type="date" value={form.birthDate} onChange={updateForm} required />
                            </label>

                            {createError && (
                                <p className="moderators-page__alert moderators-page__alert--error" role="alert">
                                    {createError}
                                </p>
                            )}

                            <button className="moderators-page__submit" type="submit" disabled={creating}>
                                <UserPlus size={17} />
                                {creating ? 'Создаём аккаунт...' : 'Создать модератора'}
                            </button>
                        </form>

                        {createdAccount?.generatedPassword && (
                            <div className="moderators-page__password" role="status">
                                <div>
                                    <strong>Аккаунт создан</strong>
                                    <p>{createdAccount.user?.email || form.email || 'Новый модератор'} — сохраните пароль, он больше не будет показан.</p>
                                </div>

                                <div className="moderators-page__password-value">
                                    <code>{createdAccount.generatedPassword}</code>

                                    <button type="button" onClick={copyPassword} aria-label="Скопировать пароль">
                                        {copied ? <Check size={18} /> : <Copy size={18} />}
                                        {copied ? 'Скопировано' : 'Копировать'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="moderators-page__tab-panel">
                        <div className="moderators-page__section-heading">
                            <h2>Приглашение для регистрации</h2>
                            <p>Создайте одноразовую ссылку. Она действует 48 часов, а роль модератора назначается автоматически после регистрации.</p>
                        </div>

                        <button className="moderators-page__submit" type="button" onClick={handleCreateInvitation} disabled={invitationLoading}>
                            <Link2 size={17} />
                            {invitationLoading ? 'Создаём ссылку...' : 'Создать ссылку приглашения'}
                        </button>

                        {createError && (
                            <p className="moderators-page__alert moderators-page__alert--error" role="alert">
                                {createError}
                            </p>
                        )}

                        {invitation?.url && (
                            <div className="moderators-page__password" role="status">
                                <div>
                                    <strong>Ссылка готова</strong>
                                    <p>Отправьте её будущему модератору. После использования она станет недействительной.</p>
                                </div>

                                <div className="moderators-page__password-value">
                                    <code className="moderators-page__invite-url">{invitation.url}</code>

                                    <button type="button" onClick={copyInvitation}>
                                        {invitationCopied ? <Check size={18} /> : <Copy size={18} />}
                                        {invitationCopied ? 'Скопировано' : 'Копировать'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </section>

            <section className="moderators-page__list-section">
                <div className="moderators-page__section-heading">
                    <div>
                        <h2>Действующие модераторы</h2>
                        <p>Здесь можно снять права модератора. Аккаунт пользователя останется.</p>
                    </div>
                </div>

                {pageError && (
                    <p className="moderators-page__alert moderators-page__alert--error" role="alert">
                        {pageError}
                    </p>
                )}

                {loading ? (
                    <div className="moderators-page__empty">Загружаем список...</div>
                ) : moderators.length === 0 ? (
                    <div className="moderators-page__empty">Пока нет назначенных модераторов.</div>
                ) : (
                    <div className="moderators-page__moderator-list">
                        {moderators.map((user) => (
                            <article className="moderators-page__user" key={getUserId(user)}>
                                <div className="moderators-page__avatar moderators-page__avatar--active">
                                    <ShieldCheck size={20} />
                                </div>

                                <div className="moderators-page__user-info">
                                    <strong>{getFullName(user)}</strong>
                                    <span>{user.email}</span>
                                </div>

                                <span className="moderators-page__role moderators-page__role--moderator">Модератор</span>

                                <button type="button" className="moderators-page__remove" onClick={() => handleRemove(user)} disabled={updatingId === getUserId(user)}>
                                    <UserRoundMinus size={16} />
                                    Снять роль
                                </button>
                            </article>
                        ))}
                    </div>
                )}
            </section>
        </main>
    );
}
