import { useEffect, useMemo, useState } from 'react';
import { Clock, MapPin, CalendarDays } from 'lucide-react';
import { useParams, useOutletContext } from 'react-router-dom';

import RegisterButton from './components/RegisterButton/RegisterButton.jsx';
import Selection from './components/Selection/Selection.jsx';
import { eventsApi, registrationsApi } from '../../shared/api/eventsApi.js';

import './EventPage.scss';

function parseDate(value) {
    if (!value) return null;

    const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);

    if (!year || !month || !day) return null;

    const date = new Date(year, month - 1, day);

    return Number.isNaN(date.getTime()) ? null : date;
}

function formatDayLong(value) {
    const date = parseDate(value);

    return date
        ? new Intl.DateTimeFormat('ru-RU', {
              day: 'numeric',
              month: 'long',
          }).format(date)
        : '';
}

function formatWeekday(value) {
    const date = parseDate(value);

    return date
        ? new Intl.DateTimeFormat('ru-RU', {
              weekday: 'long',
          }).format(date)
        : '';
}

function formatTime(value) {
    return value ? String(value).slice(0, 5) : '';
}

function formatTimeRange(start, end) {
    const from = formatTime(start);
    const to = formatTime(end);

    if (from && to) return `${from} — ${to}`;

    return from || to;
}

function getLocationLabel(location) {
    if (!location) return '';

    const parts = [location.name, location.place, location.address].filter(Boolean);

    return parts.join(', ');
}

/**
 * Собираем расписание в плоский список слотов:
 * один scheduleItemId → один слот со списком программ.
 */
function buildSlots(event) {
    if (!event) return [];

    const byKey = new Map();

    (event.programs || []).forEach((program) => {
        (program.schedule || []).forEach((slot) => {
            const key = slot.scheduleItemId != null ? `s:${slot.scheduleItemId}` : `k:${slot.itemDate}|${slot.startTime}|${slot.endTime}|${slot.name}`;

            let entry = byKey.get(key);

            if (!entry) {
                entry = {
                    key,
                    scheduleItemId: slot.scheduleItemId ?? null,
                    itemDate: slot.itemDate,
                    startTime: slot.startTime,
                    endTime: slot.endTime,
                    name: slot.name,
                    locationPlace: slot.locationPlace,
                    programs: [],
                };

                byKey.set(key, entry);
            }

            entry.programs.push({
                programId: program.programId,
                name: program.name,
                description: program.description,
            });
        });
    });

    // Общие пункты расписания только отображаются.
    // Выбирать их нельзя.
    Object.values(event.commonScheduleByDate || {}).forEach((items) => {
        (items || []).forEach((item) => {
            const key = `c:${item.commonItemId}`;

            if (!byKey.has(key)) {
                byKey.set(key, {
                    key,
                    scheduleItemId: null,
                    itemDate: item.itemDate,
                    startTime: item.startTime,
                    endTime: item.endTime,
                    name: item.name,
                    locationPlace: item.locationPlace,
                    programs: [],
                });
            }
        });
    });

    return [...byKey.values()].sort((a, b) => {
        const da = a.itemDate ?? '';
        const db = b.itemDate ?? '';

        if (da !== db) return da < db ? -1 : 1;

        const ta = a.startTime ?? '';
        const tb = b.startTime ?? '';

        if (ta === tb) return 0;

        return ta < tb ? -1 : 1;
    });
}

export default function EventPage() {
    const { id } = useParams();

    const { user, registered, setRegistered } = useOutletContext() || {};

    // Только обычные пользователи могут регистрироваться.
    const isUser = user?.roles?.includes('user');

    const [event, setEvent] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [activeDate, setActiveDate] = useState('');

    // Выбранные пункты расписания.
    const [selectedItems, setSelectedItems] = useState([]);
    const [selectionsLoading, setSelectionsLoading] = useState(false);

    // Состояние модального окна.
    const [selectionModalOpen, setSelectionModalOpen] = useState(false);

    // Загрузка мероприятия.
    useEffect(() => {
        let active = true;

        async function load() {
            setLoading(true);
            setError('');

            try {
                const data = await eventsApi.getPublishedById(id);

                if (active) {
                    setEvent(data);
                }
            } catch (err) {
                if (active) {
                    setError(err.message || 'Не удалось загрузить мероприятие.');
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
    }, [id]);

    // Проверка регистрации на текущем мероприятии.
    useEffect(() => {
        let active = true;

        async function checkRegistration() {
            if (!isUser) {
                setRegistered(false);
                return;
            }

            setRegistered(null);

            try {
                const data = await registrationsApi.getStatus(id);

                if (active) {
                    setRegistered(Boolean(data?.registered));
                }
            } catch (err) {
                console.error('Ошибка проверки регистрации:', err);

                if (active) {
                    setRegistered(false);
                }
            }
        }

        checkRegistration();

        return () => {
            active = false;
        };
    }, [id, isUser, setRegistered]);

    // Загрузка ранее сохранённых выборов участника.
    useEffect(() => {
        let active = true;

        async function loadSelections() {
            if (!isUser || !registered) {
                setSelectedItems([]);
                setSelectionsLoading(false);
                setSelectionModalOpen(false);
                return;
            }

            setSelectionsLoading(true);

            try {
                const data = await eventsApi.getMySelections(id);

                if (active) {
                    setSelectedItems(Array.isArray(data) ? data.map((item) => Number(item.scheduleItemId)) : []);
                }
            } catch (err) {
                if (active) {
                    console.error('Ошибка загрузки выбранных пунктов:', err);
                }
            } finally {
                if (active) {
                    setSelectionsLoading(false);
                }
            }
        }

        loadSelections();

        return () => {
            active = false;
        };
    }, [id, registered, isUser]);

    const slots = useMemo(() => buildSlots(event), [event]);

    const selectableSlots = useMemo(() => slots.filter((slot) => slot.scheduleItemId != null), [slots]);

    const dates = useMemo(() => {
        const dateSet = new Set();

        slots.forEach((slot) => {
            if (slot.itemDate) {
                dateSet.add(slot.itemDate);
            }
        });

        return [...dateSet].sort();
    }, [slots]);

    const selectedDate = dates.includes(activeDate) ? activeDate : dates[0] || '';

    const visibleSchedule = slots.filter((slot) => slot.itemDate === selectedDate);

    if (loading) {
        return (
            <main className="public-event">
                <div className="public-event__state">
                    <span className="public-event__spinner" />
                    Загружаем мероприятие...
                </div>
            </main>
        );
    }

    if (error || !event) {
        return (
            <main className="public-event">
                <div className="public-event__state">
                    <CalendarDays size={28} />
                    <h1>Мероприятие не найдено</h1>
                    <p>{error || 'Возможно, оно еще не опубликовано.'}</p>
                </div>
            </main>
        );
    }

    return (
        <main className="public-event">
            <header className="public-event__hero">
                <h1>{event.title || 'Без названия'}</h1>

                {event.description && <p>{event.description}</p>}

                {isUser && (
                    <div className="public-event__hero-actions">
                        <RegisterButton key={event.eventId} eventId={event.eventId ?? id} registered={registered} onRegistrationChange={setRegistered} />

                        {registered && (
                            <button type="button" className="public-event__selection-open" onClick={() => setSelectionModalOpen(true)} disabled={selectionsLoading}>
                                {selectionsLoading ? 'Загружаем выбор...' : 'Выбрать пункты программы'}
                            </button>
                        )}
                    </div>
                )}
            </header>

            {dates.length > 0 && (
                <section className="public-event__section">
                    {dates.length > 1 && (
                        <div className="public-event__days-tabs">
                            {dates.map((date) => (
                                <button
                                    key={date}
                                    type="button"
                                    className={`public-event__day-tab ${selectedDate === date ? 'public-event__day-tab--active' : ''}`}
                                    onClick={() => setActiveDate(date)}
                                >
                                    <span className="public-event__day-tab-info">
                                        <span className="public-event__day-tab-date">{formatDayLong(date)}</span>

                                        <span className="public-event__day-tab-weekday">{formatWeekday(date)}</span>
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}

                    <div className="public-event__day-content">
                        {visibleSchedule.length > 0 ? (
                            <div className="public-event__schedule-list">
                                {visibleSchedule.map((slot) => (
                                    <article className="public-event__schedule-item" key={slot.key}>
                                        <header className="public-event__slot-header">
                                            <div className="public-event__schedule-time">
                                                <Clock size={16} />
                                                {formatTimeRange(slot.startTime, slot.endTime)}
                                            </div>

                                            {slot.name && <h3 className="public-event__slot-name">{slot.name}</h3>}
                                        </header>

                                        {slot.locationPlace?.location && (
                                            <div className="public-event__location">
                                                <MapPin size={14} />
                                                {getLocationLabel(slot.locationPlace.location)}
                                            </div>
                                        )}

                                        {slot.programs.length > 0 && (
                                            <div className="public-event__programs-grid">
                                                {slot.programs.map((program) => (
                                                    <div key={`${slot.key}:${program.programId}`} className="public-event__program-card">
                                                        <h4>{program.name}</h4>

                                                        {program.description && <p>{program.description}</p>}
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </article>
                                ))}
                            </div>
                        ) : (
                            <div className="public-event__empty">
                                <h2>На этот день пока ничего нет</h2>
                            </div>
                        )}
                    </div>
                </section>
            )}

            {dates.length === 0 && (
                <section className="public-event__empty">
                    <h2>Программа ещё формируется</h2>
                </section>
            )}

            {selectionModalOpen && registered && isUser && (
                <Selection eventId={id} slots={selectableSlots} selectedItems={selectedItems} onClose={() => setSelectionModalOpen(false)} onSaved={setSelectedItems} />
            )}
        </main>
    );
}
