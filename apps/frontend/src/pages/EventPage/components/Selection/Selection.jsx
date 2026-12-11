import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

import { eventsApi } from '../../../../shared/api/eventsApi.js';

import './Selection.scss';

function formatTime(value) {
    return value ? String(value).slice(0, 5) : '';
}

function formatTimeRange(start, end) {
    const from = formatTime(start);
    const to = formatTime(end);

    if (from && to) return `${from} — ${to}`;
    if (from) return `С ${from}`;
    if (to) return `До ${to}`;

    return 'Время уточняется';
}

function formatDate(value) {
    if (!value) return 'Дата уточняется';

    const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);

    if (!year || !month || !day) {
        return 'Дата уточняется';
    }

    const date = new Date(year, month - 1, day);

    if (Number.isNaN(date.getTime())) {
        return 'Дата уточняется';
    }

    return new Intl.DateTimeFormat('ru-RU', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
    }).format(date);
}

function getLocationLabel(locationPlace) {
    if (!locationPlace) return '';

    const location = locationPlace.location;

    return [location?.name, locationPlace.place ?? location?.place, location?.address].filter(Boolean).join(', ');
}

function getNames(slot) {
    if (Array.isArray(slot.names) && slot.names.length) {
        return slot.names.filter(Boolean);
    }

    return slot.name ? [slot.name] : [];
}

function groupSlotsByDate(slots) {
    const groups = new Map();

    const sortedSlots = [...slots].sort((a, b) => {
        const dateA = String(a.itemDate || '').slice(0, 10);
        const dateB = String(b.itemDate || '').slice(0, 10);

        if (dateA !== dateB) {
            return dateA.localeCompare(dateB);
        }

        return (a.startTime || '99:99').localeCompare(b.startTime || '99:99');
    });

    sortedSlots.forEach((slot) => {
        const date = String(slot.itemDate || '').slice(0, 10);

        if (!groups.has(date)) {
            groups.set(date, []);
        }

        groups.get(date).push(slot);
    });

    return [...groups.entries()];
}

// Карточка пункта расписания

function SelectionItem({ slot, selected, disabled, onToggle }) {
    const names = getNames(slot);
    const location = getLocationLabel(slot.locationPlace);

    return (
        <label className={['selection-modal__item', selected && 'selection-modal__item--selected', disabled && 'selection-modal__item--disabled'].filter(Boolean).join(' ')}>
            <div className="selection-modal__item-content">
                <span className="selection-modal__time">{formatTimeRange(slot.startTime, slot.endTime)}</span>

                {names.length > 1 ? (
                    <ul className="selection-modal__names">
                        {names.map((name, index) => (
                            <li key={index}>{name}</li>
                        ))}
                    </ul>
                ) : (
                    <span className="selection-modal__name">{names[0] || 'Пункт расписания'}</span>
                )}

                {location && <span className="selection-modal__location">{location}</span>}

                {slot.programs?.length > 0 && (
                    <div className="selection-modal__programs">
                        {slot.programs.map((program, index) => (
                            <span key={program.programId ?? index} className="selection-modal__program">
                                {program.name}
                            </span>
                        ))}
                    </div>
                )}
            </div>

            <input type="checkbox" className="selection-modal__checkbox" checked={selected} disabled={disabled} onChange={onToggle} />
        </label>
    );
}

export default function Selection({ eventId, slots = [], selectedItems = [], onClose, onSaved }) {
    const [draftItems, setDraftItems] = useState(() => selectedItems.map(Number));

    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const groupedSlots = useMemo(() => groupSlotsByDate(slots), [slots]);

    // Блокировка прокрутки страницы

    useEffect(() => {
        const previousOverflow = document.body.style.overflow;

        document.body.style.overflow = 'hidden';

        return () => {
            document.body.style.overflow = previousOverflow;
        };
    }, []);

    // Закрытие по Escape

    useEffect(() => {
        function handleKeyDown(event) {
            if (event.key === 'Escape' && !saving) {
                onClose();
            }
        }

        window.addEventListener('keydown', handleKeyDown);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [saving, onClose]);

    function handleClose() {
        if (!saving) {
            onClose();
        }
    }

    function toggleItem(scheduleItemId) {
        if (saving) return;

        setDraftItems((prev) => (prev.includes(scheduleItemId) ? prev.filter((id) => id !== scheduleItemId) : [...prev, scheduleItemId]));
    }

    // Сохранение выбранных пунктов

    async function handleSave() {
        if (saving) return;

        setSaving(true);
        setError('');

        const currentItems = selectedItems.map(Number);

        const added = draftItems.filter((id) => !currentItems.includes(id));

        const removed = currentItems.filter((id) => !draftItems.includes(id));

        try {
            const results = await Promise.allSettled([...added.map((id) => eventsApi.selectScheduleItem(eventId, id)), ...removed.map((id) => eventsApi.unselectScheduleItem(eventId, id))]);

            const failedRequest = results.find((result) => result.status === 'rejected');

            if (failedRequest) {
                throw failedRequest.reason;
            }

            onSaved(draftItems);
            onClose();
        } catch (err) {
            // Синхронизация после частичного сохранения

            try {
                const data = await eventsApi.getMySelections(eventId);

                const actualItems = Array.isArray(data) ? data.map((item) => Number(item.scheduleItemId)) : [];

                setDraftItems(actualItems);
                onSaved(actualItems);
            } catch (refreshError) {
                console.error('Не удалось обновить выбор с сервера:', refreshError);
            }

            setError(err?.message || 'Не удалось сохранить выбранные пункты.');
        } finally {
            setSaving(false);
        }
    }

    return createPortal(
        <div
            className="selection-modal"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                    handleClose();
                }
            }}
        >
            <div className="selection-modal__content" role="dialog" aria-modal="true" aria-labelledby="selection-modal-title" aria-busy={saving}>
                {/* Заголовок */}

                <header className="selection-modal__header">
                    <h2 id="selection-modal-title">Выбор пунктов программы</h2>

                    <button type="button" className="selection-modal__close" onClick={handleClose} disabled={saving} aria-label="Закрыть" autoFocus>
                        ×
                    </button>
                </header>

                {/* Список пунктов расписания */}

                <div className="selection-modal__body">
                    {groupedSlots.length > 0 ? (
                        <div className="selection-modal__days">
                            {groupedSlots.map(([date, items]) => (
                                <section key={date} className="selection-modal__day">
                                    <h3 className="selection-modal__date">{formatDate(date)}</h3>

                                    <div className="selection-modal__list">
                                        {items.map((slot) => {
                                            const itemId = Number(slot.scheduleItemId);

                                            return <SelectionItem key={slot.key ?? itemId} slot={slot} selected={draftItems.includes(itemId)} disabled={saving} onToggle={() => toggleItem(itemId)} />;
                                        })}
                                    </div>
                                </section>
                            ))}
                        </div>
                    ) : (
                        <p className="selection-modal__empty">Пока нет пунктов программы для выбора.</p>
                    )}
                </div>

                {/* Ошибка сохранения */}

                {error && (
                    <div className="selection-modal__error" role="alert">
                        {error}
                    </div>
                )}

                {/* Нижняя панель */}

                <footer className="selection-modal__footer">
                    <span className="selection-modal__count">Выбрано пунктов: {draftItems.length}</span>

                    <div className="selection-modal__actions">
                        <button type="button" className="selection-modal__cancel" onClick={handleClose} disabled={saving}>
                            Отмена
                        </button>

                        <button type="button" className="selection-modal__save" onClick={handleSave} disabled={saving}>
                            {saving ? 'Сохранение...' : 'Сохранить'}
                        </button>
                    </div>
                </footer>
            </div>
        </div>,
        document.body,
    );
}
