import { useEffect, useMemo, useState } from 'react';
import { useParams, useOutletContext } from 'react-router-dom';

import RegisterButton from './components/RegisterButton/RegisterButton.jsx';
import Selection from './components/Selection/Selection.jsx';
import { eventsApi, registrationsApi } from '../../shared/api/eventsApi.js';

import './EventPage.scss';

// Форматирование данных

function parseDate(value) {
    if (!value) return null;

    const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);

    if (!year || !month || !day) return null;

    const date = new Date(year, month - 1, day);

    return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value, options = {}) {
    const date = parseDate(value);

    if (!date) return '';

    return new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: 'long',
        ...options,
    }).format(date);
}

function formatDateRange(start, end) {
    const from = formatDate(start, { year: 'numeric' });
    const to = formatDate(end, { year: 'numeric' });

    if (from && to && from !== to) {
        return `${from} — ${to}`;
    }

    return from || to || 'Даты уточняются';
}

function formatTimeRange(start, end) {
    const from = start ? String(start).slice(0, 5) : '';
    const to = end ? String(end).slice(0, 5) : '';

    if (from && to) return `${from} — ${to}`;
    if (from) return `С ${from}`;
    if (to) return `До ${to}`;

    return 'Время уточняется';
}

function getLocationLabel(locationPlace) {
    if (!locationPlace) return '';

    const location = locationPlace.location;

    return [location?.name, locationPlace.place ?? location?.place, location?.address].filter(Boolean).join(', ');
}

function getNames(item) {
    if (Array.isArray(item.names) && item.names.length) {
        return item.names.filter(Boolean);
    }

    return item.name ? [item.name] : [];
}

function sortSchedule(items) {
    return [...items].sort((a, b) => {
        const dateA = a.itemDate || '';
        const dateB = b.itemDate || '';

        if (dateA !== dateB) {
            return dateA.localeCompare(dateB);
        }

        return (a.startTime || '99:99').localeCompare(b.startTime || '99:99');
    });
}

function groupScheduleByDate(items) {
    const groups = new Map();

    sortSchedule(items).forEach((item) => {
        const date = String(item.itemDate || '').slice(0, 10);

        if (!groups.has(date)) {
            groups.set(date, []);
        }

        groups.get(date).push(item);
    });

    return [...groups.entries()];
}

// Подготовка расписания

function normalizeScheduleItem(item, key) {
    const names = getNames(item);

    return {
        ...item,
        key,
        names,
        name: names.join(' · '),
        locationPlace: item.locationPlace ?? (item.location ? { location: item.location } : null),
    };
}

function buildPrograms(event) {
    return (event?.programs || []).map((program, programIndex) => ({
        ...program,

        schedule: sortSchedule((program.schedule || []).map((item, index) => normalizeScheduleItem(item, `program:${program.programId ?? programIndex}:${item.scheduleItemId ?? index}`))),
    }));
}

function buildCommonSchedule(event) {
    const result = [];

    Object.entries(event?.commonScheduleByDate || {}).forEach(([date, items]) => {
        (items || []).forEach((item, index) => {
            result.push(
                normalizeScheduleItem(
                    {
                        ...item,
                        itemDate: item.itemDate || date,
                        scheduleItemId: null,
                    },
                    `common:${date}:${item.commonItemId ?? index}`,
                ),
            );
        });
    });

    return sortSchedule(result);
}

// Уникальные пункты для модального окна Selection

function buildSelectableSlots(programs) {
    const slots = new Map();

    programs.forEach((program) => {
        program.schedule.forEach((item) => {
            if (item.scheduleItemId == null) return;

            const key = String(item.scheduleItemId);

            if (!slots.has(key)) {
                slots.set(key, {
                    ...item,
                    key: `s:${key}`,
                    programs: [],
                });
            }

            const slot = slots.get(key);

            if (!slot.programs.some((entry) => entry.programId === program.programId)) {
                slot.programs.push({
                    programId: program.programId,
                    name: program.name,
                    description: program.description,
                });
            }
        });
    });

    return sortSchedule([...slots.values()]);
}

function isScheduleItemSelected(item, selectedItems) {
    return item.scheduleItemId != null && selectedItems.includes(Number(item.scheduleItemId));
}

// Пункт расписания

function ScheduleItem({ item, selected = false }) {
    const location = getLocationLabel(item.locationPlace);

    return (
        <article className={['public-event__schedule-item', selected && 'public-event__schedule-item--selected'].filter(Boolean).join(' ')}>
            <div className="public-event__schedule-time">{formatTimeRange(item.startTime, item.endTime)}</div>

            <div className="public-event__schedule-body">
                {item.names.length > 1 ? (
                    <ul className="public-event__schedule-names">
                        {item.names.map((name, index) => (
                            <li key={index}>{name}</li>
                        ))}
                    </ul>
                ) : (
                    <h4 className="public-event__schedule-name">{item.names[0] || 'Пункт расписания'}</h4>
                )}

                {location && <div className="public-event__location">{location}</div>}

                {selected && <span className="public-event__selected">Выбрано вами</span>}
            </div>
        </article>
    );
}

// Расписание с группировкой по дням

function Schedule({ items = [], selectedItems = [] }) {
    const groups = groupScheduleByDate(items);

    if (!groups.length) {
        return (
            <div className="public-event__schedule-empty">
                <p>Пункты расписания отсутствуют</p>
            </div>
        );
    }

    return (
        <div className="public-event__schedule">
            {groups.map(([date, dayItems]) => (
                <section key={date} className="public-event__schedule-day">
                    <div className="public-event__day-heading">
                        {formatDate(date, {
                            weekday: 'long',
                        }) || 'Дата уточняется'}
                    </div>

                    <div className="public-event__schedule-list">
                        {dayItems.map((item) => (
                            <ScheduleItem key={item.key} item={item} selected={isScheduleItemSelected(item, selectedItems)} />
                        ))}
                    </div>
                </section>
            ))}
        </div>
    );
}

// Карточка программы

function ProgramCard({ program, index, selectedItems, onlySelected }) {
    const selectedCount = program.schedule.filter((item) => isScheduleItemSelected(item, selectedItems)).length;

    const visibleSchedule = onlySelected ? program.schedule.filter((item) => isScheduleItemSelected(item, selectedItems)) : program.schedule;

    return (
        <details className="public-event__program">
            <summary className="public-event__program-header">
                <div className="public-event__program-number">{String(index + 1).padStart(2, '0')}</div>

                <div className="public-event__program-info">
                    <h3>{program.name || 'Без названия'}</h3>

                    <div className="public-event__program-meta">
                        <span>Пунктов расписания: {program.schedule.length}</span>

                        {selectedCount > 0 && <span className="public-event__program-selected">Выбрано: {selectedCount}</span>}
                    </div>
                </div>

                <span className="public-event__program-toggle" aria-hidden="true">
                    <span className="public-event__program-expand">Раскрыть</span>

                    <span className="public-event__program-collapse">Свернуть</span>
                </span>
            </summary>

            <div className="public-event__program-content">
                {program.description && (
                    <div className="public-event__program-description">
                        <h4>О программе</h4>

                        <p>{program.description}</p>
                    </div>
                )}

                <h4 className="public-event__schedule-heading">Расписание программы</h4>

                <Schedule items={visibleSchedule} selectedItems={selectedItems} />
            </div>
        </details>
    );
}

// Страница мероприятия

export default function EventPage() {
    const { id } = useParams();

    const { user, registered, setRegistered } = useOutletContext() || {};

    const isUser = user?.roles?.includes('user');

    const [event, setEvent] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const [selectedItems, setSelectedItems] = useState([]);
    const [selectionsLoading, setSelectionsLoading] = useState(false);
    const [selectionsError, setSelectionsError] = useState('');

    const [selectionModalOpen, setSelectionModalOpen] = useState(false);
    const [onlySelected, setOnlySelected] = useState(false);

    // Загрузка мероприятия

    useEffect(() => {
        let active = true;

        async function load() {
            setLoading(true);
            setError('');
            setEvent(null);
            setOnlySelected(false);
            setSelectionModalOpen(false);
            setSelectedItems([]);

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

    // Проверка регистрации

    useEffect(() => {
        let active = true;

        async function checkRegistration() {
            if (!isUser) {
                setRegistered?.(false);
                return;
            }

            setRegistered?.(null);

            try {
                const data = await registrationsApi.getStatus(id);

                if (active) {
                    setRegistered?.(Boolean(data?.registered));
                }
            } catch (err) {
                console.error('Ошибка проверки регистрации:', err);

                if (active) {
                    setRegistered?.(false);
                }
            }
        }

        checkRegistration();

        return () => {
            active = false;
        };
    }, [id, isUser, setRegistered]);

    // Загрузка выбранных пунктов

    useEffect(() => {
        let active = true;

        async function loadSelections() {
            setSelectionsError('');

            if (!isUser || !registered) {
                setSelectedItems([]);
                setSelectionsLoading(false);
                setSelectionModalOpen(false);
                setOnlySelected(false);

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
                    setSelectionsError(err.message || 'Не удалось загрузить выбранные пункты.');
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

    const programs = useMemo(() => buildPrograms(event), [event]);

    const commonSchedule = useMemo(() => buildCommonSchedule(event), [event]);

    const selectableSlots = useMemo(() => buildSelectableSlots(programs), [programs]);

    const showOnlySelected = Boolean(onlySelected && registered && isUser);

    const visiblePrograms = showOnlySelected ? programs.filter((program) => program.schedule.some((item) => isScheduleItemSelected(item, selectedItems))) : programs;

    // Состояние загрузки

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

    // Ошибка загрузки

    if (error || !event) {
        return (
            <main className="public-event">
                <div className="public-event__state">
                    <h1>Мероприятие не найдено</h1>

                    <p>{error || 'Возможно, оно ещё не опубликовано.'}</p>
                </div>
            </main>
        );
    }

    return (
        <main className="public-event">
            {/* Шапка мероприятия */}

            <header className="public-event__hero">
                <span className="public-event__eyebrow">Мероприятие</span>

                <h1>{event.title || 'Без названия'}</h1>

                <div className="public-event__hero-date">{formatDateRange(event.startDate, event.endDate)}</div>
            </header>

            {/* Регистрация и выбор программы */}

            {isUser && (
                <div className="public-event__actions">
                    <RegisterButton key={event.eventId} eventId={event.eventId ?? id} registered={registered} onRegistrationChange={setRegistered} />

                    {registered && (
                        <button
                            type="button"
                            className="public-event__selection-open"
                            disabled={selectionsLoading || Boolean(selectionsError) || !selectableSlots.length}
                            onClick={() => setSelectionModalOpen(true)}
                        >
                            {selectionsLoading ? 'Загрузка...' : 'Выбрать пункты программы'}
                        </button>
                    )}
                </div>
            )}

            {selectionsError && (
                <p role="alert" className="public-event__error">
                    {selectionsError}
                </p>
            )}

            {/* Основное содержимое */}

            <div className="public-event__content">
                {/* О мероприятии */}

                {event.description && (
                    <section className="public-event__panel">
                        <h2>О мероприятии</h2>

                        <p className="public-event__description">{event.description}</p>
                    </section>
                )}

                {/* Общее расписание */}

                {commonSchedule.length > 0 && (
                    <section className="public-event__panel">
                        <h2>Общее расписание</h2>

                        <Schedule items={commonSchedule} />
                    </section>
                )}

                {/* Программы мероприятия */}

                <section className="public-event__panel">
                    <h2>Программы мероприятия</h2>

                    {isUser && registered && (
                        <label className="public-event__filter">
                            <input type="checkbox" checked={onlySelected} disabled={selectionsLoading || Boolean(selectionsError)} onChange={(event) => setOnlySelected(event.target.checked)} />
                            Только выбранные мной пункты
                        </label>
                    )}

                    <div className="public-event__program-list">
                        {visiblePrograms.map((program, index) => (
                            <ProgramCard key={program.programId ?? index} program={program} index={programs.indexOf(program)} selectedItems={selectedItems} onlySelected={showOnlySelected} />
                        ))}
                    </div>

                    {!visiblePrograms.length && (
                        <div className="public-event__schedule-empty">
                            <p>{showOnlySelected ? 'Вы пока не выбрали пункты программы' : 'Программы ещё формируются'}</p>
                        </div>
                    )}
                </section>
            </div>

            {/* Модальное окно выбора пунктов */}

            {selectionModalOpen && registered && isUser && (
                <Selection eventId={id} slots={selectableSlots} selectedItems={selectedItems} onClose={() => setSelectionModalOpen(false)} onSaved={setSelectedItems} />
            )}
        </main>
    );
}
