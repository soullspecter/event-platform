import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import { authApi } from '../../shared/api/auth.api.js';
import './ModeratorInvitationPage.scss';

export default function ModeratorInvitationPage() {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const token = params.get('token') || '';
    const [status, setStatus] = useState('checking');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [user, setUser] = useState(null);
    const [ready, setReady] = useState(false);
    const [mode, setMode] = useState('choice');
    useEffect(() => {
        let active = true;
        authApi
            .restoreSession()
            .then((u) => {
                if (active) setUser(u);
            })
            .finally(() => {
                if (active) setReady(true);
            });
        return () => {
            active = false;
        };
    }, []);
    async function accept(e) {
        e.preventDefault();
        setLoading(true);
        setError('');
        try {
            if (!user) {
                const data = new FormData(e.currentTarget);
                const result = await authApi.login({ email: data.get('email'), password: data.get('password') });
                setUser(result.user);
            }
            await authApi.acceptModeratorInvitation(token);
            navigate('/attendance', { replace: true });
        } catch (e) {
            setError(e.message);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        if (!token) {
            setStatus('invalid');
            setError('Токен приглашения отсутствует.');
            return;
        }

        let active = true;

        authApi
            .getModeratorInvitation(token)
            .then((invitation) => {
                if (!active) return;
                if (invitation?.valid) {
                    setStatus('valid');
                    setError('');
                    return;
                }
                setStatus('invalid');
                setError(
                    invitation?.status === 'expired'
                        ? 'Срок действия приглашения истёк.'
                        : invitation?.status === 'cancelled'
                          ? 'Приглашение отменено.'
                          : invitation?.status === 'accepted'
                            ? 'Приглашение уже использовано.'
                            : 'Приглашение недействительно.',
                );
            })
            .catch((e) => {
                if (active) {
                    setStatus('invalid');
                    setError(e.message);
                }
            });

        return () => {
            active = false;
        };
    }, [token]);

    async function submit(event) {
        event.preventDefault();
        setError('');
        const data = new FormData(event.currentTarget);
        const password = String(data.get('password') || '');
        if (password.length < 8) {
            setError('Пароль должен содержать минимум 8 символов.');
            return;
        }
        if (password !== data.get('confirmPassword')) {
            setError('Пароли не совпадают.');
            return;
        }
        setLoading(true);
        try {
            await authApi.registerModeratorInvitation(token, {
                email: data.get('email'),
                firstName: data.get('firstName'),
                lastName: data.get('lastName'),
                middleName: data.get('middleName'),
                birthDate: data.get('birthDate'),
                password,
            });
            navigate('/attendance', { replace: true });
        } catch (e) {
            setError(e.message || 'Не удалось завершить регистрацию.');
        } finally {
            setLoading(false);
        }
    }

    return (
        <main className="moderator-invite">
            <section className="moderator-invite__card">
                <span className="moderator-invite__eyebrow">ПРИГЛАШЕНИЕ</span>
                <h1>Приглашение модератора</h1>
                <p>Войдите или зарегистрируйтесь, чтобы принять назначение на мероприятие.</p>
                {status === 'checking' ? (
                    <div className="moderator-invite__state">
                        <LoaderCircle className="spin" /> Проверяем приглашение...
                    </div>
                ) : null}
                {status === 'invalid' ? <div className="moderator-invite__error">{error || 'Приглашение недействительно.'}</div> : null}
                {status === 'valid' && !ready && <p>Проверяем сессию...</p>}
                {status === 'valid' && ready && !user && mode === 'choice' && (
                    <div className="moderator-invite__form">
                        <button
                            type="button"
                            disabled={loading}
                            onClick={() => {
                                setMode('login');
                                setError('');
                            }}
                        >
                            Войти
                        </button>
                        <button
                            type="button"
                            className="moderator-invite__secondary"
                            disabled={loading}
                            onClick={() => {
                                setMode('register');
                                setError('');
                            }}
                        >
                            Зарегистрироваться
                        </button>
                    </div>
                )}
                {status === 'valid' && ready && (user || mode === 'login') && (
                    <form key="login" className="moderator-invite__form" onSubmit={accept}>
                        {user ? (
                            <p>Вы вошли как {user.email || user.firstName}. Назначение будет добавлено этому аккаунту.</p>
                        ) : (
                            <>
                                <label>
                                    Email
                                    <input name="email" type="email" autoComplete="email" required />
                                </label>
                                <label>
                                    Пароль
                                    <input name="password" type="password" autoComplete="current-password" required />
                                </label>
                            </>
                        )}
                        <button disabled={loading}>{loading ? 'Подождите...' : user ? 'Принять приглашение' : 'Войти'}</button>
                        {!user && (
                            <button type="button" className="moderator-invite__secondary" disabled={loading} onClick={() => { setMode('register'); setError(''); }}>
                                У меня нет аккаунта
                            </button>
                        )}
                        {user && (
                            <button
                                type="button"
                                className="moderator-invite__secondary"
                                disabled={loading}
                                onClick={async () => {
                                    setLoading(true);
                                    try {
                                        await authApi.logout();
                                        setUser(null);
                                        setMode('login');
                                    } catch (e) {
                                        setError(e.message);
                                    } finally {
                                        setLoading(false);
                                    }
                                }}
                            >
                                Войти в другой аккаунт
                            </button>
                        )}
                    </form>
                )}
                {status === 'valid' && ready && !user && mode === 'register' ? (
                    <form key="register" onSubmit={submit} className="moderator-invite__form">
                        <label>
                            Фамилия
                            <input name="lastName" required maxLength="100" />
                        </label>
                        <label>
                            Имя
                            <input name="firstName" required maxLength="100" />
                        </label>
                        <label>
                            Отчество <span>(необязательно)</span>
                            <input name="middleName" maxLength="100" />
                        </label>
                        <label>
                            Email
                            <input name="email" type="email" required maxLength="255" />
                        </label>
                        <label>
                            Дата рождения
                            <input name="birthDate" type="date" required />
                        </label>
                        <label>
                            Пароль
                            <input name="password" type="password" minLength="8" maxLength="72" autoComplete="new-password" required />
                        </label>
                        <label>
                            Повторите пароль
                            <input name="confirmPassword" type="password" minLength="8" maxLength="72" autoComplete="new-password" required />
                        </label>
                        <button disabled={loading}>{loading ? 'Создаём аккаунт...' : 'Зарегистрироваться'}</button>
                        <button type="button" className="moderator-invite__secondary" disabled={loading} onClick={() => { setMode('login'); setError(''); }}>
                            У меня есть аккаунт
                        </button>
                    </form>
                ) : null}
                {status === 'valid' && error && (
                    <div className="moderator-invite__error" role="alert">
                        {error}
                    </div>
                )}
            </section>
        </main>
    );
}
