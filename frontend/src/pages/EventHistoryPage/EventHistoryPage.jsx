
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays } from 'lucide-react';

import EventCard from '../../shared/components/event/EventCard/EventCard.jsx';
import { eventsApi } from '../../shared/api/eventsApi.js';
import { authApi } from '../../shared/api/auth.api.js';
import { certificatesApi } from '../../shared/api/certificates.api.js';
import './EventHistoryPage.scss';

function getEventEndKey(event) {
    return event.endDate || event.startDate;
}

export default function EventHistoryPage() {
    const [events, setEvents] = useState([]);
    const [certificates, setCertificates] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [certificateError, setCertificateError] = useState('');
    const [downloadingId, setDownloadingId] = useState(null);

    useEffect(() => {
        let active = true;

        async function loadHistory() {
            setLoading(true);
            setError('');

            try {
                const publishedEvents = await eventsApi.getPublished();

                if (!active) return;

                setEvents(Array.isArray(publishedEvents) ? publishedEvents : []);

                if (authApi.getToken()) {
                    try {
                        const myCertificates = await certificatesApi.getMyCertificates();

                        if (active) {
                            setCertificates(myCertificates);
                        }
                    } catch (certificateLoadError) {
                        if (active) {
                            setCertificateError(
                                certificateLoadError.message || 'Не удалось загрузить сертификаты.',
                            );
                        }
                    }
                }
            } catch (loadError) {
                if (active) {
                    setError(loadError.message || 'Не удалось загрузить историю мероприятий.');
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }

        loadHistory();

        return () => {
            active = false;
        };
    }, []);

    const visibleEvents = useMemo(() => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        return events
            .filter((event) => {
                const endKey = getEventEndKey(event);

                if (!endKey) return false;

                const endDate = new Date(`${endKey}T00:00:00`);

                return !Number.isNaN(endDate.getTime()) && endDate < today;
            })
            .sort((a, b) => {
                return new Date(getEventEndKey(b)) - new Date(getEventEndKey(a));
            });
    }, [events]);

    const groupedEvents = useMemo(() => {
        return visibleEvents.reduce((groups, event) => {
            const year = new Date(getEventEndKey(event)).getFullYear();

            if (!groups[year]) {
                groups[year] = [];
            }

            groups[year].push(event);

            return groups;
        }, {});
    }, [visibleEvents]);

    const years = useMemo(() => {
        return Object.keys(groupedEvents).sort((a, b) => Number(b) - Number(a));
    }, [groupedEvents]);

    async function handleDownloadCertificate(eventId) {
        try {
            setCertificateError('');
            setDownloadingId(eventId);

            const { blob, fileName } = await certificatesApi.downloadForEvent(eventId);

            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');

            link.href = url;
            link.download = fileName;

            document.body.appendChild(link);
            link.click();
            link.remove();

            window.setTimeout(() => {
                URL.revokeObjectURL(url);
            }, 1000);
        } catch (downloadError) {
            setCertificateError(
                downloadError.message || 'Не удалось скачать сертификат.',
            );
        } finally {
            setDownloadingId(null);
        }
    }

    return (
        <main className="event-history">
            <section className="event-history__hero">
                <div className="event-history__hero-icon">
                    <CalendarDays size={24} />
                </div>

                <div>
                    <h1 className="event-history__title">История мероприятий</h1>
                    <p className="event-history__subtitle">
                        Завершённые мероприятия и ваши сертификаты участия
                    </p>
                </div>
            </section>

            {certificateError && (
                <p role="alert" className="event-history__certificate-error">
                    {certificateError}
                </p>
            )}

            {loading ? (
                <p className="event-history__status">Загрузка мероприятий...</p>
            ) : error ? (
                <p className="event-history__status event-history__status--error">
                    {error}
                </p>
            ) : visibleEvents.length === 0 ? (
                <p className="event-history__status">
                    Завершённых мероприятий пока нет.
                </p>
            ) : (
                <div className="event-history__years">
                    {years.map((year) => (
                        <section className="event-history__year" key={year}>
                            <h2 className="event-history__year-title">{year}</h2>

                            <div className="event-history__grid">
                                {groupedEvents[year].map((event, index) => {
                                    const certificate = certificates.find(
                                        (item) =>
                                            Number(item.eventId) === Number(event.eventId),
                                    );

                                    return (
                                        <EventCard
                                            key={event.eventId}
                                            event={event}
                                            index={index}
                                            canDownloadCertificate={
                                                certificate?.canDownload === true
                                            }
                                            downloadingCertificate={
                                                downloadingId === event.eventId
                                            }
                                            onDownloadCertificate={() =>
                                                handleDownloadCertificate(event.eventId)
                                            }
                                        />
                                    );
                                })}
                            </div>
                        </section>
                    ))}
                </div>
            )}
        </main>
    );
}
