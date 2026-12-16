import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useEffect, useState } from 'react';

import MainLayout from '../layouts/MainLayout/MainLayout.jsx';
import HomePage from '../pages/HomePage/HomePage.jsx';
import EventsPage from '../pages/EventsPage/EventsPage.jsx';
import ProfilePage from '../pages/ProfilePage/ProfilePage.jsx';
import EventPage from '../pages/EventPage/EventPage.jsx';
import EventHistoryPage from '../pages/EventHistoryPage/EventHistoryPage.jsx';
import CreateEventPage from '../pages/admin/CreateEventPage/Layout/Layout.jsx';
import DraftsPage from '../pages/admin/CreateEventPage/Drafts/DraftsPage.jsx';
import QuestionnairesAdminPage from '../pages/admin/CreateEventPage/ProgramEditor/QuestionnairesEditor/QuestionnairesEditor.jsx';
import QuestionnairesPage from '../pages/QuestionnairesPage/QuestionnairesPage.jsx';
import ModeratorsPage from '../pages/admin/ModeratorsPage/ModeratorsPage.jsx';
import { authApi } from '../shared/api/auth.api.js';
import ModeratorInvitationPage from '../pages/ModeratorInvitationPage/ModeratorInvitationPage.jsx';

import AttendancePage, { AttendanceEventsPage } from '../pages/AttendancePage/AttendancePage.jsx';

function RoleRoute({ children, allowedRoles }) {
    const [sessionReady, setSessionReady] = useState(authApi.isSessionReady());
    const [user, setUser] = useState(() => authApi.getUser());

    useEffect(() => authApi.subscribeSession(() => {
        setSessionReady(authApi.isSessionReady());
        setUser(authApi.getUser());
    }), []);

    if (!sessionReady) return null;
    if (!user) return <Navigate to="/" replace />;

    const roles = Array.isArray(user.roles) ? user.roles : [];
    if (!allowedRoles.some((role) => roles.includes(role))) {
        return <Navigate to="/" replace />;
    }

    return children;
}

const STAFF_ROLES = ['admin', 'employee'];

export default function AppRouter() {
    return (
        <BrowserRouter>
            <Routes>
                <Route path="/register-moderator" element={<ModeratorInvitationPage />} />
                <Route element={<MainLayout />}>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/events" element={<EventsPage />} />
                    <Route path="/events/create" element={<RoleRoute allowedRoles={STAFF_ROLES}><CreateEventPage /></RoleRoute>} />
                    <Route path="/events/:id/edit" element={<RoleRoute allowedRoles={STAFF_ROLES}><CreateEventPage /></RoleRoute>} />
                    <Route path="/events/drafts" element={<RoleRoute allowedRoles={STAFF_ROLES}><DraftsPage /></RoleRoute>} />
                    <Route path="/admin/moderators" element={<RoleRoute allowedRoles={STAFF_ROLES}><ModeratorsPage /></RoleRoute>} />
                    <Route path="/events/:id" element={<EventPage />} />
                    <Route path="/events/history" element={<EventHistoryPage />} />
                    <Route path="/attendance" element={<RoleRoute allowedRoles={[...STAFF_ROLES, 'moderator']}><AttendanceEventsPage /></RoleRoute>} />
                    <Route path="/attendance/:eventId" element={<RoleRoute allowedRoles={[...STAFF_ROLES, 'moderator']}><AttendancePage /></RoleRoute>} />
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route path="/events/:eventId/questionnaires" element={<QuestionnairesPage />} />
                    <Route path="/events/:eventId/questionnaires/manage" element={<RoleRoute allowedRoles={STAFF_ROLES}><QuestionnairesAdminPage /></RoleRoute>} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </BrowserRouter>
    );
}
