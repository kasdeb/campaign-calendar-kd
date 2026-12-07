import { useEffect, useState } from 'react'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'

const localDateTime = () => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

const toLocalInput = value => {
  if (!value) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

const blankCampaign = () => ({
  id: null,
  title: '',
  startAt: localDateTime(),
  endAt: '',
  status: 'Draft',
  timeZoneId: Intl.DateTimeFormat().resolvedOptions().timeZone,
  audience: '',
  notes: '',
})

export default function App() {
  const [user, setUser] = useState(undefined)
  const [events, setEvents] = useState([])
  const [range, setRange] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)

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

  const addCampaign = () => setForm(blankCampaign())

  const editCampaign = event => setForm({
    id: event.id,
    title: event.title,
    startAt: toLocalInput(event.start),
    endAt: toLocalInput(event.end),
    status: event.extendedProps.status ?? 'Draft',
    timeZoneId: event.extendedProps.timeZoneId ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    audience: event.extendedProps.audience ?? '',
    notes: event.extendedProps.notes ?? '',
  })

  const saveCampaign = async submitEvent => {
    submitEvent.preventDefault()
    const start = new Date(form.startAt)
    const end = form.endAt ? new Date(form.endAt) : null
    if (!form.title.trim() || Number.isNaN(start.getTime()) || (end && (Number.isNaN(end.getTime()) || end < start))) {
      setError('Enter a campaign name and valid send time. End time must be after start time.')
      return
    }
    setSaving(true)
    try {
      const response = await fetch(form.id ? `/api/campaigns/${form.id}` : '/api/campaigns', {
        method: form.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: form.title.trim(),
          startAt: start.toISOString(),
          endAt: end?.toISOString() ?? null,
          timeZoneId: form.timeZoneId,
          status: form.status,
          audience: form.audience,
          notes: form.notes,
        }),
      })
      if (!response.ok) throw new Error('Could not save this campaign.')
      setReloadKey(key => key + 1)
      setError('')
      setForm(null)
    } catch (cause) {
      setError(cause.message)
    } finally {
      setSaving(false)
    }
  }

  const moveCampaign = async ({ event, revert }) => {
    try {
      const response = await fetch(`/api/campaigns/${event.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startAt: event.start?.toISOString(), endAt: event.end?.toISOString() ?? null }),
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
        eventClick={({ event }) => editCampaign(event)}
        eventDrop={moveCampaign}
        eventResize={moveCampaign}
      />
    </section>
    {form && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setForm(null) }}>
      <section className="campaign-modal" role="dialog" aria-modal="true" aria-labelledby="campaign-modal-title">
        <div className="modal-heading"><div><div className="eyebrow">CAMPAIGN DETAILS</div><h2 id="campaign-modal-title">{form.id ? 'Edit campaign' : 'New campaign'}</h2></div><button className="close-button" type="button" aria-label="Close" onClick={() => setForm(null)}>×</button></div>
        <form onSubmit={saveCampaign}>
          <label>Campaign name<input required maxLength="200" value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} /></label>
          <div className="form-row"><label>Send date and time<input required type="datetime-local" value={form.startAt} onChange={event => setForm({ ...form, startAt: event.target.value })} /></label><label>End date and time<input type="datetime-local" value={form.endAt} onChange={event => setForm({ ...form, endAt: event.target.value })} /></label></div>
          <div className="form-row"><label>Status<select value={form.status} onChange={event => setForm({ ...form, status: event.target.value })}><option>Draft</option><option>Scheduled</option><option>Sent</option><option>Cancelled</option></select></label><label>Time zone<input maxLength="64" value={form.timeZoneId} onChange={event => setForm({ ...form, timeZoneId: event.target.value })} /></label></div>
          <label>Audience<input maxLength="200" value={form.audience} onChange={event => setForm({ ...form, audience: event.target.value })} placeholder="e.g. Newsletter subscribers" /></label>
          <label>Notes<textarea rows="4" maxLength="2000" value={form.notes} onChange={event => setForm({ ...form, notes: event.target.value })} /></label>
          <div className="modal-actions"><button className="cancel-button" type="button" onClick={() => setForm(null)}>Cancel</button><button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save campaign'}</button></div>
        </form>
      </section>
    </div>}
    <footer>Campaigns are saved in Azure SQL.</footer>
  </main>
}
