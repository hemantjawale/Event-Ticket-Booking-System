import { useEffect, useRef, useState, type ReactNode } from 'react'
import { LogOut, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Account, Brand } from './Account'
import { EventCard, SearchBar } from './Discover'
import { apiOrigin, money, request, RequestError, when, type Booking, type Session, type Show } from './api'
import { checkout, type Hold } from './checkout'
import { io } from 'socket.io-client'
import { Manage } from './Manage'
import './App.css'

function Panel({ children, close }: { children: ReactNode; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current!
    if (node.showModal) node.showModal()
    else node.open = true
    return () => node.close?.()
  }, [])
  return <dialog ref={dialog} onCancel={e => { e.preventDefault(); close() }} aria-label="Ticket details">
    <button className="close" onClick={close} aria-label="Close"><X /></button>{children}
  </dialog>
}

function Dashboard({ session, logout, save }: { session: Session; logout: () => void; save: (value: Session) => void }) {
  const { token, user } = session
  const [page, setPage] = useState('Explore')
  const [query, setQuery] = useState('')
  const [shows, setShows] = useState<Show[]>([])
  const [bookings, setBookings] = useState<Booking[]>([])
  const [hold, setHold] = useState<Hold | null>(null)
  const [paying, setPaying] = useState(false)
  const [selection, select] = useState<Show | null>(null)
  const [cancel, setCancel] = useState<Booking | null>(null)
  const [tickets, setTickets] = useState(1)
  const [now, setNow] = useState(Date.now)
  const [revision, refresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const history = page === 'My bookings'
  const manage = page === 'Manage'
  const hosting = page === 'Host an event'
  const path = history ? '/bookings/me' : manage ? '/events/managed' : query ? '/events/search?' + query : '/events'

  useEffect(() => {
    const socket = io(apiOrigin() || undefined, { auth: { token }, transports: ['websocket'] })
    socket.on('availability', () => refresh(v => v + 1))
    socket.on('connect', () => refresh(v => v + 1))
    return () => { socket.disconnect() }
  }, [token])

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (hosting) return
    const controller = new AbortController()
    const { signal } = controller
    request<Show[] | Booking[]>(path, token, 'GET', undefined, signal)
      .then(data => {
        if (signal.aborted) return
        if (history) setBookings(data as Booking[])
        else setShows(data as Show[])
      })
      .catch(err => {
        if (signal.aborted) return
        if (err.status === 401) logout()
        else setError(err.message)
      })
      .finally(() => { if (!signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [path, history, hosting, token, revision, logout])

  const seconds = hold ? Math.max(0, Math.min(120, Math.ceil((hold.deadline - now) / 1000))) : 0
  const confirmed = 'Booking confirmed. Your tickets are in My bookings.'

  async function reserve(show: Show) {
    setBusy(true)
    setError('')
    try {
      const result = await request<Hold>('/events/' + show.id + '/reservations', token, 'POST', { tickets })
      setHold({ ...result, deadline: Date.now() + Date.parse(result.expiresAt) - Date.parse(result.serverTime) })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reservation unavailable')
    } finally { setBusy(false); refresh(v => v + 1) }
  }

  async function pay(current: Hold) {
    setPaying(true)
    setBusy(true)
    try {
      const response = await checkout(current)
      if (response) await submit('/reservations/' + current.id + '/verify', confirmed,
        { payment: response.razorpay_payment_id, signature: response.razorpay_signature })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout unavailable')
    } finally { setBusy(false); setPaying(false) }
  }

  async function dismiss() {
    if (busy) return
    if (hold && seconds) {
      setBusy(true)
      try { await request('/reservations/' + hold.id, token, 'DELETE') }
      catch { setNotice('Unconfirmed seats will be released automatically.') }
      finally { setBusy(false) }
    }
    close()
    refresh(v => v + 1)
  }

  function close() {
    if (busy) return
    setHold(null)
    select(null)
    setCancel(null)
    setError('')
  }

  async function submit(endpoint: string, message: string, body?: unknown, method = 'POST') {
    setBusy(true)
    setNotice('')
    setError('')
    try {
      await request(endpoint, token, method, body)
      close()
      setNotice(message)
    } catch (err) {
      if (err instanceof RequestError && err.status === 401) logout()
      else setError(err instanceof Error ? err.message : 'Please try again')
    } finally {
      setBusy(false)
      setLoading(true); refresh(v => v + 1)
    }
  }

  const [searchKey, resetSearch] = useState(0)
  function navigate(tab: string) {
    setPage(tab)
    setQuery('')
    resetSearch(v => v + 1)
    setNotice('')
    setError('')
    setLoading(true)
    refresh(v => v + 1)
  }

  async function enableHosting() {
    setBusy(true)
    try {
      const updated = await request<Session['user']>('/auth/host', token, 'POST')
      save({ token, user: updated })
      navigate('Manage')
    } catch (err) {
      if (err instanceof RequestError && err.status === 401) logout()
      else setError(err instanceof Error ? err.message : 'Could not enable hosting')
    } finally { setBusy(false) }
  }

  const tabs = ['Explore', 'My bookings', user.role === 'user' ? 'Host an event' : 'Manage']
  return <>
    <header>
      <button aria-label="Gatefold home" disabled={busy} onClick={() => navigate('Explore')}><Brand/></button>
      <nav>{tabs.map(tab => <button key={tab} disabled={busy} aria-current={page === tab ? 'page' : undefined}
        onClick={() => navigate(tab)}>{tab}</button>)}</nav>
      <button aria-label="Sign out" disabled={busy} title={user.email} onClick={logout}><LogOut size={18}/>Sign out</button>
    </header>
    <main className="content">
      <div className="eyebrow">{history ? 'TICKET WALLET' : 'LIVE & LOCAL'}</div>
      <h1>{manage ? 'Manage events' : history || hosting ? page : 'Upcoming events'}</h1>
      {page === 'Explore' && <SearchBar key={searchKey} onSearch={value => { setQuery(value); setNotice(''); setError(''); setLoading(true); refresh(v => v + 1) }}/>}
      {notice && <p role="status">{notice}</p>}
      {error && !selection && !cancel && <p role="alert">{error}</p>}
      {hosting ? <section className="editor">
        <h2>Publish your own events</h2>
        <p>Enable hosting to create events, edit details and add seats. You can still book tickets with this account.</p>
        <div className="actions"><Button disabled={busy} onClick={enableHosting}>Enable hosting</Button></div>
      </section> : loading ? <p>Loading…</p> : manage ? <Manage shows={shows} busy={busy} submit={submit}/> : history ? <>
        {!bookings.length && <p>No tickets yet. Explore upcoming events to book your first show.</p>}
        {bookings.map(b => <article className="ticket" key={b.id}>
          <div><small>{when(b.event.date)} · {b.event.venue}</small><h2>{b.event.name}</h2>
            <p>{b.tickets} × tickets · {money(b.totalPrice)} · {b.status}</p>
            <small>Booked {when(b.bookedAt)} · #{b.id.slice(-8)}</small></div>
          {b.status === 'confirmed' && Date.parse(b.event.date) > now &&
            <button onClick={() => setCancel(b)}>Cancel booking</button>}
        </article>)}
      </> : <div className="grid-list">
        {!shows.length && <p>No upcoming events found.</p>}
        {shows.map(show => <EventCard key={show.id} show={show} now={now}
          onBook={() => { setTickets(1); select(show); setError('') }}/>)}
      </div>}
      {!paying && (selection || cancel) && <Panel close={dismiss}>
        {hold && <><h2>{selection?.name}</h2>
          <p>{hold.tickets} × tickets · {money(hold.amount / 100)}</p>
          <div className="countdown" role="timer">{seconds ?
            'Held for ' + String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
            : 'Hold expired'}</div>
          {seconds > 0 && (hold.orderId ?
            <Button disabled={busy} onClick={() => pay(hold)}>Pay in test mode</Button> :
            <Button disabled={busy} onClick={() => submit('/reservations/' + hold.id + '/confirm', confirmed)}>Confirm booking</Button>)}
        </>}
        {selection && !hold && <form onSubmit={e => { e.preventDefault()
          if (selection.requiresPayment) return void reserve(selection)
          void submit('/events/' + selection.id + '/book',
          confirmed, { tickets }) }}>
          <h2>{selection.name}</h2>
          <p>{when(selection.date)} · {selection.venue}</p>
          <label>Tickets<input type="number" required min={1} max={selection.seats} value={tickets || ''}
            onChange={e => setTickets(Number(e.target.value))}/></label>
          <p>Total <strong>{money(selection.price * tickets)}</strong></p>
          <div className="actions">
            {!selection.requiresPayment && <Button type="submit" disabled={busy || Date.parse(selection.date) <= now}>Confirm booking</Button>}
            <Button disabled={busy || Date.parse(selection.date) <= now}
              onClick={e => { if (e.currentTarget.form?.reportValidity()) void reserve(selection) }}>Hold for 2 min</Button>
          </div>
          {selection.requiresPayment && <p>Razorpay test mode · No real money is charged.</p>}
        </form>}
        {cancel && <><h2>Cancel booking?</h2><p>{cancel.event.name} · {cancel.tickets} tickets</p>
          <Button disabled={busy} onClick={() => submit('/bookings/' + cancel.id + '/cancel', 'Booking cancelled.')}>Yes, cancel</Button></>}
        {error && <p role="alert">{error}</p>}
      </Panel>}
    </main>
  </>
}

export default function App() {
  const [session, setSession] = useState<Session | null>(() => JSON.parse(sessionStorage.getItem('session') || 'null'))
  function logout() {
    sessionStorage.removeItem('session')
    setSession(null)
  }
  function save(data: Session) {
    sessionStorage.setItem('session', JSON.stringify(data))
    setSession(data)
  }
  return session ? <Dashboard session={session} logout={logout} save={save}/> : <Account onLogin={save}/>
}
