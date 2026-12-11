import { CalendarDays, Pencil, Download } from 'lucide-react';
import { Link, useOutletContext } from 'react-router-dom';

import './EventCard.scss';

function parseDate(value) {
    if (!value) return null;

    const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);

    if (!year || !month || !day) return null;

    const date = new Date(year, month - 1, day);

    return Number.isNaN(date.getTime()) ? null : date;
}

function formatEventDate(startDate, endDate) {
    const start = parseDate(startDate);
    const end = parseDate(endDate);

    if (!start && !end) {
        return 'Дата уточняется';
    }

    const formatter = new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });

    if (start && end && start.getTime() < end.getTime()) {
        return formatter.formatRange(start, end);
    }

    return formatter.format(start || end);
}

export default function EventCard({ event, index = 0, canDownloadCertificate = false, downloadingCertificate = false, onDownloadCertificate }) {
    const { user } = useOutletContext() || {};

    const isAdmin = user?.roles?.includes('admin') ?? false;

    return (
        <article className={`event-card event-card--tone-${index % 3}`}>
            <div className="event-card__accent" aria-hidden="true">
                <div className="event-card__accent-orb" />

                <div className="event-card__accent-icon">
                    <CalendarDays size={36} strokeWidth={1.5} />
                </div>
            </div>

            <div className="event-card__body">
                <div className="event-card__date">{formatEventDate(event.startDate, event.endDate)}</div>

                <h3 className="event-card__title">
                    <Link className="event-card__link" to={`/events/${event.eventId}`}>
                        {event.title || 'Без названия'}
                    </Link>
                </h3>

                {(isAdmin || canDownloadCertificate) && (
                    <div className="event-card__bottom">
                        {canDownloadCertificate && (
                            <button className="event-card__certificate" type="button" onClick={onDownloadCertificate} disabled={downloadingCertificate}>
                                <Download size={15} />

                                {downloadingCertificate ? 'Скачиваем...' : 'Скачать сертификат'}
                            </button>
                        )}

                        {isAdmin && (
                            <Link className="event-card__edit" to={`/events/${event.eventId}/edit`} aria-label={`Изменить мероприятие ${event.title}`}>
                                <Pencil size={14} />
                                Изменить
                            </Link>
                        )}
                    </div>
                )}
            </div>
        </article>
    );
}
