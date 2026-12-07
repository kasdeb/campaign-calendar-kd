import { useState } from 'react'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'

const seed = [
  { id: '1', title: 'Spring launch · Newsletter', start: '2026-12-10T09:00:00', backgroundColor: '#6857d9' },
  { id: '2', title: 'Customer update · Product', start: '2026-12-14T11:30:00', backgroundColor: '#168b78' },
  { id: '3', title: 'Holiday offer · Promo', start: '2026-12-18T08:30:00', backgroundColor: '#d67737' },
]

export default function App() {
  const [events, setEvents] = useState(seed)
  const addCampaign = () => {
    const title = window.prompt('Campaign name?')
    if (!title?.trim()) return
    const date = window.prompt('Send date and time (YYYY-MM-DDTHH:mm)', new Date().toISOString().slice(0, 16))
    if (!date) return
    setEvents(items => [...items, { id: crypto.randomUUID(), title: `${title} · Draft`, start: date, backgroundColor: '#6857d9' }])
  }
  return <main className="shell">
    <header className="topbar"><div><div className="eyebrow">MARKETING WORKSPACE</div><h1>Campaign calendar</h1><p>Plan and track your email sends.</p></div><button onClick={addCampaign}>＋ Add campaign</button></header>
    <section className="calendar-card"><div className="legend"><span><i className="purple"/> Planned</span><span><i className="green"/> Product update</span><span><i className="orange"/> Promotion</span></div>
      <FullCalendar plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]} initialView="dayGridMonth" headerToolbar={{ left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay' }} events={events} editable selectable height="auto" eventClick={({ event }) => window.alert(`${event.title}\n${event.start?.toLocaleString()}`)} eventDrop={({ event }) => setEvents(items => items.map(e => e.id === event.id ? { ...e, start: event.startStr } : e))} />
    </section><footer>Demo calendar · campaigns are currently stored in this browser session</footer>
  </main>
}
