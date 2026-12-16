import { useCallback, useEffect, useState } from 'react';
import { Outlet, useMatch } from 'react-router-dom';

import AuthPanel from '../../shared/components/auth/AuthPanel/AuthPanel.jsx';
import { authApi } from '../../shared/api/auth.api.js';
import Header from '../components/Header/Header.jsx';
import SideBar from '../components/SideBar/SideBar.jsx';
import './MainLayout.scss';

export default function MainLayout() {
    const [isAuthOpen, setIsAuthOpen] = useState(false);
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [user, setUser] = useState(() => authApi.getUser());
    const [sessionReady, setSessionReady] = useState(false);

    const [registration, setRegistration] = useState({ eventId: null, registered: null });

    const eventMatch = useMatch('/events/:id');
    const eventId = eventMatch?.params.id ?? null;
    const roles = Array.isArray(user?.roles) ? user.roles : [];
    const canManage = roles.includes('admin') || roles.includes('employee');
    const registered = registration.eventId === eventId ? registration.registered : null;

    useEffect(() => {
        let active = true;
        authApi.restoreSession()
            .then((restoredUser) => {
                if (active) setUser(restoredUser);
            })
            .finally(() => {
                if (active) setSessionReady(true);
            });

        return () => { active = false; };
    }, []);

    useEffect(() => {
        const unsubscribe = authApi.subscribeSession(() => setUser(authApi.getUser()));
        let running = false;
        async function sync() {
            if (running || !authApi.isSessionReady() || !authApi.getUser()) return;
            running = true;
            try { await authApi.getProfile(); }
            catch { if (!authApi.getUser()) authApi.setUser(null); }
            finally { running = false; }
        }
        const timer = window.setInterval(sync, 30_000);
        window.addEventListener('focus', sync);
        return () => { unsubscribe(); window.clearInterval(timer); window.removeEventListener('focus', sync); };
    }, []);

    const handleRegistrationChange = useCallback((value) => {
        setRegistration({ eventId, registered: value });
    }, [eventId]);

    const closeSidebar = () => setIsSidebarOpen(false);

    return (
        <div className="app-layout" data-session-ready={sessionReady}>
            <Header
                user={user}
                onOpenAuth={() => setIsAuthOpen(true)}
                onToggleSidebar={() => setIsSidebarOpen((previous) => !previous)}
            />
            <main className="app-layout__main">
                <Outlet context={{ user, registered, setRegistered: handleRegistrationChange }} />
            </main>
            <SideBar
                isOpen={isSidebarOpen}
                onClose={closeSidebar}
                isAdmin={canManage}
                canMarkAttendance={canManage || roles.includes('moderator')}
                eventId={eventId}
                isRegistered={registered === true}
            />
            <AuthPanel
                isOpen={isAuthOpen}
                onClose={() => setIsAuthOpen(false)}
                onAuthenticated={(authenticatedUser) => setUser(authenticatedUser)}
            />
        </div>
    );
}
