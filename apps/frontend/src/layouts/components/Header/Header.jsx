import { NavLink, Link } from 'react-router-dom';
import { CalendarDays, History, Home, LogIn, PanelLeft } from 'lucide-react';

import './Header.scss';

export default function Header({ user, onOpenAuth, onToggleSidebar }) {
    return (
        <header className="topbar">
            <button className="topbar__sidebar-toggle" type="button" onClick={onToggleSidebar} aria-label="Открыть панель">
                <PanelLeft size={20} strokeWidth={2} />
            </button>
            <nav className="topbar__nav" aria-label="Основная навигация">
                {[
                    { to: '/', label: 'Главная', Icon: Home },
                    { to: '/events', label: 'Мероприятия', Icon: CalendarDays },
                    { to: '/events/history', label: 'История мероприятий', Icon: History },
                ].map(({ to, label, Icon }) => (
                    <NavLink key={to} to={to} end aria-label={label} title={label} className={({ isActive }) => `topbar__link${isActive ? ' topbar__link--active' : ''}`}>
                        <Icon size={18} strokeWidth={1.9} />
                        <span>{label}</span>
                    </NavLink>
                ))}
            </nav>

            <div className="topbar__actions">
                {user ? (
                    <Link to="/profile" className="topbar__profile-link">
                        <span className="topbar__profile-avatar" aria-hidden="true">
                            {user.firstName?.[0]}
                            {user.lastName?.[0]}
                        </span>
                        <span>{user.firstName}</span>
                    </Link>
                ) : (
                    <button className="topbar__login" type="button" onClick={onOpenAuth}>
                        <LogIn size={18} strokeWidth={2} />
                        <span>Войти</span>
                    </button>
                )}
            </div>
        </header>
    );
}
