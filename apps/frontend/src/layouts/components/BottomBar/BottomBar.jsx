import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Home, CalendarDays, History, Settings, CalendarPlus, FileText, ClipboardList, Users, UserRound, LogIn } from 'lucide-react';

import './BottomBar.scss';

const navigationItems = [
    { to: '/', label: 'Главная страница', shortLabel: 'Главная', Icon: Home },
    { to: '/events', label: 'Мероприятия', shortLabel: 'Афиша', Icon: CalendarDays },
    { to: '/events/history', label: 'История мероприятий', shortLabel: 'История', Icon: History },
];

function BottomBarLink({ to, label, shortLabel, Icon, onNavigate }) {
    return (
        <NavLink to={to} end title={label} aria-label={label} onClick={onNavigate} className={({ isActive }) => `bottom-bar__action${isActive ? ' bottom-bar__action--active' : ''}`}>
            <span className="bottom-bar__icon">
                <Icon size={22} strokeWidth={1.9} aria-hidden="true" />
            </span>
            <span className="bottom-bar__label">
                {shortLabel ? (
                    <>
                        <span className="bottom-bar__label-full">{label}</span>
                        <span className="bottom-bar__label-short">{shortLabel}</span>
                    </>
                ) : (
                    label
                )}
            </span>
        </NavLink>
    );
}

export default function BottomBar({ user, onOpenAuth, canManage, canMarkAttendance, questionnaireEventId }) {
    const [isHidden, setIsHidden] = useState(false);
    const [isManagementOpen, setIsManagementOpen] = useState(false);
    const panelRef = useRef(null);
    const managementButtonRef = useRef(null);
    const { pathname } = useLocation();

    const managementItems = [
        ...(canManage
            ? [
                  { to: '/events/create', label: 'Создать мероприятие', Icon: CalendarPlus },
                  { to: '/events/drafts', label: 'Черновики', Icon: FileText },
                  { to: '/admin/moderators', label: 'Модераторы', Icon: Users },
              ]
            : []),
        ...(canMarkAttendance ? [{ to: '/attendance', label: 'Явка', Icon: ClipboardList }] : []),
    ];

    const hasManagement = managementItems.length > 0;
    const isManagementActive = managementItems.some(({ to }) => pathname === to || pathname.startsWith(`${to}/`)) || (canManage && /^\/events\/[^/]+\/(edit|questionnaires\/manage)$/.test(pathname));
    const showManagement = hasManagement && isManagementOpen;

    useEffect(() => {
        const viewport = window.matchMedia('(max-width: 900px), (max-aspect-ratio: 4/3)');

        function getScrollY() {
            const maxScrollY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
            return Math.min(maxScrollY, Math.max(0, window.scrollY));
        }

        let lastScrollY = getScrollY();

        function handleScroll() {
            const currentScrollY = getScrollY();
            const delta = currentScrollY - lastScrollY;
            lastScrollY = currentScrollY;

            if (currentScrollY === 0) {
                setIsHidden(false);
                return;
            }

            if (delta === 0) return;

            setIsHidden(delta > 0);

            if (delta > 0) {
                setIsManagementOpen(false);
            }
        }

        function handleViewportChange() {
            lastScrollY = getScrollY();
            setIsHidden(false);
            setIsManagementOpen(false);
        }

        window.addEventListener('scroll', handleScroll, { passive: true });
        viewport.addEventListener('change', handleViewportChange);

        return () => {
            window.removeEventListener('scroll', handleScroll);
            viewport.removeEventListener('change', handleViewportChange);
        };
    }, []);

    useEffect(() => {
        if (!showManagement) return;

        function handlePointerDown(event) {
            if (!panelRef.current?.contains(event.target)) {
                setIsManagementOpen(false);
            }
        }

        function handleKeyDown(event) {
            if (event.key === 'Escape') {
                setIsManagementOpen(false);
                managementButtonRef.current?.focus();
            }
        }

        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [showManagement]);

    return (
        <nav ref={panelRef} className={`bottom-bar${isHidden ? ' bottom-bar--hidden' : ''}`} aria-label="Основная навигация">
            {navigationItems.map((item) => (
                <BottomBarLink key={item.to} {...item} onNavigate={() => setIsManagementOpen(false)} />
            ))}

            {hasManagement && (
                <div className="bottom-bar__management-group">
                    <button
                        ref={managementButtonRef}
                        type="button"
                        className={`bottom-bar__action bottom-bar__management${isManagementActive || showManagement ? ' bottom-bar__action--active' : ''}`}
                        aria-expanded={showManagement}
                        aria-controls={showManagement ? 'bottom-bar-management' : undefined}
                        onClick={() => setIsManagementOpen((open) => !open)}
                    >
                        <span className="bottom-bar__icon">
                            <Settings size={22} strokeWidth={1.9} aria-hidden="true" />
                        </span>
                        <span className="bottom-bar__label">Управление</span>
                    </button>
                    {showManagement && (
                        <div className="bottom-bar__menu" id="bottom-bar-management" aria-label="Управление мероприятиями">
                            {managementItems.map(({ to, label, Icon }) => (
                                <NavLink
                                    key={to}
                                    to={to}
                                    className={({ isActive }) => `bottom-bar__menu-link${isActive ? ' bottom-bar__menu-link--active' : ''}`}
                                    onClick={() => setIsManagementOpen(false)}
                                >
                                    <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
                                    <span>{label}</span>
                                </NavLink>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {questionnaireEventId && (
                <BottomBarLink
                    to={`/events/${questionnaireEventId}/questionnaires`}
                    label="Пройти анкетирование"
                    shortLabel="Анкета"
                    Icon={ClipboardList}
                    onNavigate={() => setIsManagementOpen(false)}
                />
            )}

            {user ? (
                <NavLink
                    to="/profile"
                    title="Профиль"
                    aria-label="Профиль"
                    onClick={() => setIsManagementOpen(false)}
                    className={({ isActive }) => `bottom-bar__action bottom-bar__account${isActive ? ' bottom-bar__action--active' : ''}`}
                >
                    <span className="bottom-bar__icon">
                        <UserRound size={18} strokeWidth={1.9} aria-hidden="true" />
                    </span>
                    <span className="bottom-bar__label">Профиль</span>
                </NavLink>
            ) : (
                <button
                    type="button"
                    className="bottom-bar__action bottom-bar__account"
                    onClick={() => {
                        setIsManagementOpen(false);
                        onOpenAuth();
                    }}
                >
                    <LogIn size={22} strokeWidth={1.9} aria-hidden="true" />
                    <span className="bottom-bar__label">Войти</span>
                </button>
            )}
        </nav>
    );
}
