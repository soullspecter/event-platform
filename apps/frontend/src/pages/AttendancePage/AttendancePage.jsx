import { useEffect, useRef, useState } from 'react';
import { attendanceApi } from '../../shared/api/attendance.api.js';
import './AttendancePage.scss';
import { Link, useParams } from 'react-router-dom';

const labels = { pending: 'Не отмечен', present: 'Присутствует', absent: 'Отсутствует' };
const nameOf = (p) => [p.participant?.lastName, p.participant?.firstName, p.participant?.middleName].filter(Boolean).join(' ') || `Участник №${p.userId}`;

export function AttendanceEventsPage() {
    const [events, setEvents] = useState([]);
    const [query, setQuery] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    useEffect(() => {
        const controller = new AbortController();
        attendanceApi
            .getEvents(controller.signal)
            .then((rows) => {
                if (!controller.signal.aborted) setEvents(rows);
            })
            .catch((e) => {
                if (!controller.signal.aborted) setError(e.message);
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, []);
    const visible = events.filter((event) =>
        String(event.title ?? '')
            .toLocaleLowerCase('ru')
            .includes(query.trim().toLocaleLowerCase('ru')),
    );
    return (
        <section className="attendance-page">
            <h1>Учёт явки</h1>

            <input className="attendance-page__event-search" aria-label="Поиск мероприятия" placeholder="Поиск мероприятия по названию" value={query} onChange={(e) => setQuery(e.target.value)} />
            {error && (
                <p role="alert" className="attendance-page__error">
                    {error}
                </p>
            )}
            {loading && <p role="status">Загрузка…</p>}
            {!loading && !error && !visible.length && <p>{events.length ? 'Мероприятия не найдены.' : 'Нет доступных мероприятий.'}</p>}
            <div className="attendance-page__events">
                {visible.map((event) => (
                    <Link className="attendance-page__event" key={event.eventId} to={`/attendance/${event.eventId}`}>
                        <div>
                            <strong>{event.title}</strong>
                            <span>
                                {formatDate(event.startDate)}
                                {event.endDate && event.endDate !== event.startDate ? ` — ${formatDate(event.endDate)}` : ''}
                            </span>
                        </div>
                        <span aria-hidden="true">›</span>
                    </Link>
                ))}
            </div>
        </section>
    );
}

function formatDate(value) {
    const date = String(value ?? '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.split('-').reverse().join('.') : date;
}

export default function AttendancePage() {
    const { eventId } = useParams();
    return <AttendanceDetails key={eventId} eventId={eventId} />;
}

function AttendanceDetails({ eventId }) {
    const [data, setData] = useState(null);
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('all');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(null);
    const busy = useRef(false);
    useEffect(() => {
        const controller = new AbortController();
        attendanceApi
            .getParticipants(eventId, controller.signal)
            .then((result) => {
                if (!controller.signal.aborted) setData(result);
            })
            .catch((e) => {
                if (!controller.signal.aborted) setError(e.message);
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [eventId]);
    async function mark(row, status) {
        if (busy.current || row.attendanceStatus === status) return;
        busy.current = true;
        setSaving(row.registrationId);
        setError('');
        try {
            const saved = await attendanceApi.mark(row.registrationId, status);
            setData((old) => old && { ...old, participants: old.participants.map((p) => (p.registrationId === saved.registrationId ? { ...p, ...saved } : p)) });
        } catch (e) {
            setError(e.message);
        } finally {
            busy.current = false;
            setSaving(null);
        }
    }
    const participants = data?.participants ?? [];
    const visible = participants.filter((p) => (filter === 'all' || p.attendanceStatus === filter) && nameOf(p).toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru')));
    return (
        <section className="attendance-page">
            <h1>{data?.event?.title ?? 'Учёт явки участников'}</h1>

            {error && (
                <p role="alert" className="attendance-page__error">
                    {error}
                </p>
            )}
            {loading && <p role="status">Загрузка…</p>}
            {data && (
                <>
                    <div className="attendance-page__filters">
                        <input aria-label="Поиск по ФИО" placeholder="Поиск по ФИО" value={query} onChange={(e) => setQuery(e.target.value)} />
                        <select aria-label="Статус явки" value={filter} onChange={(e) => setFilter(e.target.value)}>
                            <option value="all">Все статусы</option>
                            {Object.entries(labels).map(([key, label]) => (
                                <option key={key} value={key}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="attendance-page__table">
                        <table>
                            <thead>
                                <tr>
                                    <th>ФИО</th>
                                    <th>Статус</th>
                                    <th>Действия</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visible.map((row) => (
                                    <tr key={row.registrationId}>
                                        <td>{nameOf(row)}</td>
                                        <td>{labels[row.attendanceStatus] ?? row.attendanceStatus}</td>
                                        <td>
                                            <div className="attendance-page__actions">
                                                {['present', 'absent'].map((status) => (
                                                    <button key={status} type="button" disabled={saving !== null || row.attendanceStatus === status} onClick={() => mark(row, status)}>
                                                        {status === 'present' ? 'Явился' : 'Не явился'}
                                                    </button>
                                                ))}
                                                {saving === row.registrationId && <span role="status">Сохранение…</span>}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {!visible.length && <p>Участники не найдены.</p>}
                    </div>
                </>
            )}
        </section>
    );
}
