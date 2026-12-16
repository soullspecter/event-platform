import { useEffect, useState } from 'react';
import EventCard from '../../shared/components/event/EventCard/EventCard.jsx';
import { eventsApi } from '../../shared/api/eventsApi.js';
import '../HomePage/HomePage.scss';
import './EventsPage.scss';

export default function EventsPage() {
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        const controller = new AbortController();
        let active = true;
        async function load() {
            try {
                const data = await eventsApi.getUpcoming({ signal: controller.signal });
                if (active) setEvents(data);
            } catch (err) {
                if (active && err.name !== 'AbortError') setError(err.message || 'Ошибка загрузки мероприятий');
            } finally {
                if (active) setLoading(false);
            }
        }
        load();
        return () => { active = false; controller.abort(); };
    }, []);

    return (
        <section className="events-list-page">
            <h1>Мероприятия</h1>
            {loading ? <p>Загрузка...</p> : error ? <p role="alert">{error}</p> : events.length ? (
                <div className="home-page__events">
                    {events.map((event, index) => <EventCard key={event.eventId} event={event} index={index} />)}
                </div>
            ) : <p>Нет предстоящих мероприятий.</p>}
        </section>
    );
}
