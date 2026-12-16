import { Link, useLocation } from 'react-router-dom';
import { X, CalendarPlus, FileText, ClipboardList, Users } from 'lucide-react';

import './SideBar.scss';

export default function SideBar({ isOpen, onClose, isAdmin, canMarkAttendance, eventId, isRegistered }) {
    const { pathname } = useLocation();

    const isDraftsActive = pathname.startsWith('/events/drafts');

    const isQuestionnairesActive = eventId && pathname === `/events/${eventId}/questionnaires`;

    return (
        <>
            <div className={`sidebar-overlay${isOpen ? ' sidebar-overlay--visible' : ''}`} onClick={onClose} aria-hidden="true" />

            <aside className={`sidebar${isOpen ? ' sidebar--open' : ''}`} aria-label="Боковая панель" aria-hidden={!isOpen}>
                <div className="sidebar__header">
                    <h2 className="sidebar__title">Панель</h2>

                    <button className="sidebar__close" type="button" onClick={onClose} aria-label="Закрыть панель">
                        <X size={20} strokeWidth={2} />
                    </button>
                </div>

                <div className="sidebar__content">
                    {isAdmin && (
                        <>
                            <Link to="/admin/moderators" className={`sidebar__action${pathname.startsWith('/admin/moderators') ? ' sidebar__action--active' : ''}`} onClick={onClose}>
                                <Users size={18} strokeWidth={2} />
                                <span>Модераторы</span>
                            </Link>

                            <Link to="/events/create" className="sidebar__action sidebar__action--primary" onClick={onClose}>
                                <CalendarPlus size={18} strokeWidth={2} />
                                <span>Создать мероприятие</span>
                            </Link>

                            <Link to="/events/drafts" className={`sidebar__action${isDraftsActive ? ' sidebar__action--active' : ''}`} onClick={onClose}>
                                <FileText size={18} strokeWidth={2} />
                                <span>Черновики</span>
                            </Link>
                        </>
                    )}

                    {canMarkAttendance && (
                        <Link to="/attendance" className={`sidebar__action${pathname === '/attendance' ? ' sidebar__action--active' : ''}`} onClick={onClose}>
                            <ClipboardList size={18} strokeWidth={2} />
                            <span>Учёт явки</span>
                        </Link>
                    )}
                    {!isAdmin && eventId && isRegistered && (
                        <Link to={`/events/${eventId}/questionnaires`} className={`sidebar__action${isQuestionnairesActive ? ' sidebar__action--active' : ''}`} onClick={onClose}>
                            <ClipboardList size={18} strokeWidth={2} />
                            <span>Пройти анкетирование</span>
                        </Link>
                    )}
                </div>
            </aside>
        </>
    );
}
