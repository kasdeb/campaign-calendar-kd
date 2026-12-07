import { useEffect, useState } from 'react'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'

const localDateTime = () => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export default function App() {
  const [user, setUser] = useState(undefined)
  const [events, setEvents] = useState([])
  const [range, setRange] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    fetch('/.auth/me')
      .then(response => response.ok ? response.json() : [])
      .then(payload => setUser(payload?.clientPrincipal ?? (Array.isArray(payload) ? payload[0] ?? null : null)))
      .catch(() => setUser(null))
  }, [])

  useEffect(() => {
    if (!user || !range) return
    let active = true
    setLoading(true)
    setError('')
    const query = new URLSearchParams({ start: range.start, end: range.end })
    fetch(`/api/campaigns?${query}`)
      .then(async response => {
        if (!response.ok) throw new Error('Could not load campaigns. Check the API deployment and SQL connection.')
        return response.json()
      })
      .then(items => { if (active) setEvents(items) })
      .catch(cause => { if (active) setError(cause.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [user, range, reloadKey])

  const addCampaign = async () => {
    const title = window.prompt('Campaign name?')
    if (!title?.trim()) return
    const localStart = window.prompt('Send date and time (local time, YYYY-MM-DDTHH:mm)', localDateTime())
    if (!localStart) return
    const start = new Date(localStart)
    if (Number.isNaN(start.getTime())) {
      setError('Enter a valid date and time.')
      return
    }
    try {
      const response = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          startAt: start.toISOString(),
          timeZoneId: Intl.DateTimeFormat().resolvedOptions().timeZone,
          status: 'Draft',
        }),
      })
      if (!response.ok) throw new Error('Could not save this campaign.')
      setReloadKey(key => key + 1)
      setError('')
    } catch (cause) {
      setError(cause.message)
    }
  }

  const moveCampaign = async ({ event, revert }) => {
    try {
      const response = await fetch(`/api/campaigns/${event.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startAt: event.start?.toISOString(),
          endAt: event.end?.toISOString() ?? null,
        }),
      })
      if (!response.ok) throw new Error('Could not reschedule this campaign.')
      setReloadKey(key => key + 1)
      setError('')
    } catch (cause) {
      revert()
      setError(cause.message)
    }
  }

  return <main className="shell">
    <header className="topbar">
      <div>
        <div className="eyebrow">MARKETING WORKSPACE</div>
        <h1>Campaign calendar</h1>
        <p>Plan and track your email sends.</p>
      </div>
      <div className="account-actions">
        {user
          ? <><span className="signed-in">Signed in{user.userDetails ? ` as ${user.userDetails}` : ''}</span><a className="secondary-button" href="/.auth/logout">Sign out</a><button onClick={addCampaign}>＋ Add campaign</button></>
          : <a className="sign-in-button" href="/.auth/login/aad?post_login_redirect_uri=/">Sign in with Microsoft</a>}
      </div>
    </header>
    {!user && user !== undefined && <div className="notice">Sign in to load and save campaigns.</div>}
    {loading && <div className="notice">Loading campaigns…</div>}
    {error && <div className="error" role="alert">{error}</div>}
    <section className="calendar-card">
      <div className="legend"><span><i className="purple"/> Draft</span><span><i className="green"/> Scheduled</span><span><i className="orange"/> Sent</span></div>
      <FullCalendar
        plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
        initialView="dayGridMonth"
        headerToolbar={{ left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay' }}
        events={events}
        datesSet={({ startStr, endStr }) => setRange({ start: startStr, end: endStr })}
        editable={Boolean(user)}
        selectable={Boolean(user)}
        height="auto"
        eventClick={({ event }) => window.alert(`${event.title}\n${event.start?.toLocaleString()}\nStatus: ${event.extendedProps.status ?? 'Draft'}`)}
        eventDrop={moveCampaign}
        eventResize={moveCampaign}
      />
    </section>
    <footer>Campaigns are saved in Azure SQL.</footer>
  </main>
}
