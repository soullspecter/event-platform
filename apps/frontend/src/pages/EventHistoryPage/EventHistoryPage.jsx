import { useEffect, useMemo, useState } from 'react';
import { CalendarDays } from 'lucide-react';

import EventCard from '../../shared/components/event/EventCard/EventCard.jsx';
import { eventsApi } from '../../shared/api/eventsApi.js';
import { authApi } from '../../shared/api/auth.api.js';
import { certificatesApi } from '../../shared/api/certificates.api.js';

import './EventHistoryPage.scss';

function getEventEndKey(event) {
    const value = event.endDate || event.startDate;

    return value ? String(value).slice(0, 10) : null;
}

function toLocalDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
}

function formatEventCount(count) {
    const lastDigit = count % 10;
    const lastTwoDigits = count % 100;

    if (lastTwoDigits >= 11 && lastTwoDigits <= 14) {
        return `${count} мероприятий`;
    }

    if (lastDigit === 1) {
        return `${count} мероприятие`;
    }

    if (lastDigit >= 2 && lastDigit <= 4) {
        return `${count} мероприятия`;
    }

    return `${count} мероприятий`;
}

export default function EventHistoryPage() {
    const [events, setEvents] = useState([]);
    const [certificates, setCertificates] = useState([]);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [certificateError, setCertificateError] = useState('');

    const [downloadingId, setDownloadingId] = useState(null);
    const [selectedYear, setSelectedYear] = useState(null);

    // Загрузка мероприятий и сертификатов

    useEffect(() => {
        let active = true;

        async function loadHistory() {
            setLoading(true);
            setError('');
            setCertificateError('');

            try {
                const publishedEvents = await eventsApi.getPublished();

                if (!active) return;

                setEvents(Array.isArray(publishedEvents) ? publishedEvents : []);

                if (authApi.getToken()) {
                    try {
                        const myCertificates = await certificatesApi.getMyCertificates();

                        if (active) {
                            setCertificates(Array.isArray(myCertificates) ? myCertificates : []);
                        }
                    } catch (certificateLoadError) {
                        if (active) {
                            setCertificateError(certificateLoadError.message || 'Не удалось загрузить сертификаты.');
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

    // Завершённые мероприятия

    const completedEvents = useMemo(() => {
        const todayKey = toLocalDateKey(new Date());

        return events
            .filter((event) => {
                const endKey = getEventEndKey(event);

                if (!endKey) return false;

                const endDate = new Date(`${endKey}T00:00:00`);

                if (Number.isNaN(endDate.getTime())) {
                    return false;
                }

                return endKey < todayKey;
            })
            .sort((a, b) => {
                const dateA = getEventEndKey(a);
                const dateB = getEventEndKey(b);

                if (dateA !== dateB) {
                    return dateB.localeCompare(dateA);
                }

                return Number(b.eventId) - Number(a.eventId);
            });
    }, [events]);

    // Группировка мероприятий по годам

    const groupedEvents = useMemo(() => {
        return completedEvents.reduce((groups, event) => {
            const year = getEventEndKey(event).slice(0, 4);

            if (!groups[year]) {
                groups[year] = [];
            }

            groups[year].push(event);

            return groups;
        }, {});
    }, [completedEvents]);

    const years = useMemo(() => {
        return Object.keys(groupedEvents).sort((a, b) => Number(b) - Number(a));
    }, [groupedEvents]);

    const activeYear = years.includes(selectedYear) ? selectedYear : (years[0] ?? null);

    // Мероприятия выбранного года

    const visibleEvents = useMemo(() => {
        if (!activeYear) return [];

        return groupedEvents[activeYear] || [];
    }, [groupedEvents, activeYear]);

    // Сертификаты по идентификатору мероприятия

    const certificatesByEvent = useMemo(() => {
        return new Map(certificates.map((certificate) => [String(certificate.eventId), certificate]));
    }, [certificates]);

    // Скачивание сертификата

    async function handleDownloadCertificate(eventId) {
        if (downloadingId !== null) return;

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
            setCertificateError(downloadError.message || 'Не удалось скачать сертификат.');
        } finally {
            setDownloadingId(null);
        }
    }

    return (
        <main className="event-history">
            <section className="event-history__hero">
                <h1 className="event-history__title">История мероприятий</h1>
            </section>

            {certificateError && (
                <p role="alert" className="event-history__certificate-error">
                    {certificateError}
                </p>
            )}

            {loading ? (
                <div className="event-history__state">
                    <div className="event-history__spinner" />

                    <p>Загрузка мероприятий...</p>
                </div>
            ) : error ? (
                <div className="event-history__state event-history__state--error" role="alert">
                    <h4>Не удалось загрузить мероприятия</h4>

                    <p>{error}</p>
                </div>
            ) : completedEvents.length === 0 ? (
                <div className="event-history__state">
                    <div className="event-history__state-icon">
                        <CalendarDays size={28} />
                    </div>

                    <h4>Завершённых мероприятий пока нет</h4>

                    <p>Здесь будут отображаться прошедшие мероприятия и доступные сертификаты участия.</p>
                </div>
            ) : (
                <>
                    {/* Переключатель годов */}

                    <section className="event-history__filters">
                        <div className="event-history__years" role="group" aria-label="Выбор года мероприятий">
                            {years.map((year) => (
                                <button
                                    key={year}
                                    type="button"
                                    className={['event-history__year', activeYear === year && 'event-history__year--active'].filter(Boolean).join(' ')}
                                    aria-pressed={activeYear === year}
                                    onClick={() => setSelectedYear(year)}
                                >
                                    {year}
                                </button>
                            ))}
                        </div>
                    </section>

                    {/* Мероприятия выбранного года */}

                    <section className="event-history__results" aria-labelledby="event-history-results-title">
                        <div className="event-history__results-heading">
                            <h2 className="event-history__year-title" id="event-history-results-title">
                                Мероприятия за {activeYear} год
                            </h2>

                            <span className="event-history__count">{formatEventCount(visibleEvents.length)}</span>
                        </div>

                        <div className="event-history__grid">
                            {visibleEvents.map((event, index) => {
                                const certificate = certificatesByEvent.get(String(event.eventId));

                                return (
                                    <EventCard
                                        key={event.eventId}
                                        event={event}
                                        index={index}
                                        canDownloadCertificate={certificate?.canDownload === true}
                                        downloadingCertificate={downloadingId === event.eventId}
                                        onDownloadCertificate={() => handleDownloadCertificate(event.eventId)}
                                    />
                                );
                            })}
                        </div>
                    </section>
                </>
            )}
        </main>
    );
}
