import { useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation, useMatch } from 'react-router-dom';

import AuthPanel from '../../shared/components/auth/AuthPanel/AuthPanel.jsx';
import { authApi } from '../../shared/api/auth.api.js';
import BottomBar from '../components/BottomBar/BottomBar.jsx';
import './MainLayout.scss';

export default function MainLayout() {
    const [isAuthOpen, setIsAuthOpen] = useState(false);
    const [user, setUser] = useState(() => authApi.getUser());
    const [sessionReady, setSessionReady] = useState(false);

    const [registration, setRegistration] = useState({ eventId: null, registered: null });

    const { pathname } = useLocation();
    const eventMatch = useMatch('/events/:id');
    const eventId = eventMatch?.params.id ?? null;
    const roles = Array.isArray(user?.roles) ? user.roles : [];
    const canManage = roles.includes('admin') || roles.includes('employee');
    const registered = registration.eventId === eventId ? registration.registered : null;
    const canMarkAttendance = canManage || roles.includes('moderator');
    const canOpenQuestionnaires = !canManage && Boolean(eventId) && registered === true;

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

    return (
        <div className="app-layout" data-session-ready={sessionReady}>
            <BottomBar
                key={pathname}
                user={user}
                onOpenAuth={() => setIsAuthOpen(true)}
                canManage={canManage}
                canMarkAttendance={canMarkAttendance}
                questionnaireEventId={canOpenQuestionnaires ? eventId : null}
            />
            <main className={`app-layout__main${pathname === '/' ? ' app-layout__main--home' : ''}`}>
                <Outlet context={{ user, registered, setRegistered: handleRegistrationChange }} />
            </main>
            <AuthPanel
                isOpen={isAuthOpen}
                onClose={() => setIsAuthOpen(false)}
                onAuthenticated={(authenticatedUser) => setUser(authenticatedUser)}
            />
        </div>
    );
}
