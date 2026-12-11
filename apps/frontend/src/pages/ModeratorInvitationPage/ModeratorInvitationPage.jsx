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

    useEffect(() => {
        if (!token) return;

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
                setError(invitation?.status === 'expired'
                    ? 'Срок действия приглашения истёк.'
                    : invitation?.status === 'cancelled'
                        ? 'Приглашение отменено.'
                        : invitation?.status === 'accepted'
                            ? 'Приглашение уже использовано.'
                            : 'Приглашение недействительно.');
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
            navigate('/', { replace: true });
            window.location.reload();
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
                <h1>Регистрация модератора</h1>
                <p>Заполните данные, чтобы создать аккаунт модератора.</p>
                {status === 'checking' ? (
                    <div className="moderator-invite__state">
                        <LoaderCircle className="spin" /> Проверяем приглашение...
                    </div>
                ) : null}
                {status === 'invalid' ? <div className="moderator-invite__error">{error || 'Приглашение недействительно.'}</div> : null}
                {status === 'valid' ? (
                    <form onSubmit={submit} className="moderator-invite__form">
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
                        {error && <div className="moderator-invite__error">{error}</div>}
                        <button disabled={loading}>{loading ? 'Создаём аккаунт...' : 'Зарегистрироваться'}</button>
                    </form>
                ) : null}
            </section>
        </main>
    );
}
