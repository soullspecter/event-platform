import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { eventsApi } from '../../../../shared/api/eventsApi';

import './DraftsPage.scss';

function parseDate(value) {
    if (!value) return null;

    const raw = String(value).slice(0, 10);
    const date = new Date(`${raw}T12:00:00`);

    return Number.isNaN(date.getTime()) ? null : date;
}

function formatDateRange(startDate, endDate) {
    const start = parseDate(startDate);
    const end = parseDate(endDate);

    if (!start && !end) {
        return 'Даты не указаны';
    }

    const formatter = new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });

    if (start && end) {
        if (start.getTime() < end.getTime()) {
            return formatter.formatRange(start, end);
        }

        return formatter.format(start);
    }

    if (start) {
        return `с ${formatter.format(start)}`;
    }

    return `до ${formatter.format(end)}`;
}

export default function DraftsPage() {
    const [drafts, setDrafts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;

        async function load() {
            setLoading(true);
            setError('');

            try {
                const data = await eventsApi.getDrafts();

                if (!active) return;

                const list = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : Array.isArray(data?.events) ? data.events : Array.isArray(data?.data) ? data.data : [];

                setDrafts(list);
            } catch (err) {
                if (active) {
                    setError(err.message || 'Не удалось загрузить черновики.');
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }

        load();

        return () => {
            active = false;
        };
    }, []);

    return (
        <div className="drafts-page">
            <header className="drafts-page__header">
                <h1>Черновики</h1>
            </header>

            {loading ? (
                <div className="drafts-page__state" role="status">
                    <span className="drafts-page__spinner" />

                    <p>Загружаем черновики...</p>
                </div>
            ) : error ? (
                <div className="drafts-page__state drafts-page__state--error" role="alert">
                    <h3>Не удалось загрузить черновики</h3>

                    <p>{error}</p>
                </div>
            ) : drafts.length === 0 ? (
                <div className="drafts-page__state">
                    <h3>Черновиков пока нет</h3>

                    <p>Создайте мероприятие и сохраните его как черновик.</p>
                </div>
            ) : (
                <ul className="drafts-page__list">
                    {drafts.map((draft, index) => {
                        const id = draft.eventId ?? draft.event_id ?? draft.id;

                        const content = (
                            <>
                                <span className="drafts-page__date">{formatDateRange(draft.startDate ?? draft.start_date, draft.endDate ?? draft.end_date)}</span>

                                <h2 className="drafts-page__name">{draft.title || 'Без названия'}</h2>

                                {draft.description && <p className="drafts-page__description">{draft.description}</p>}
                            </>
                        );

                        return (
                            <li key={id ?? index}>
                                {id != null ? (
                                    <Link className="drafts-page__item" to={`/events/${id}/edit`}>
                                        {content}
                                    </Link>
                                ) : (
                                    <div className="drafts-page__item drafts-page__item--disabled">{content}</div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
