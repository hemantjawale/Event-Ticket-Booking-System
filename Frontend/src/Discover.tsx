import { useState, type FormEvent } from 'react'
import { MapPin, Search, SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { money, when, type Show } from './api'

export function SearchBar({ onSearch }: { onSearch: (query: string) => void }) {
  const [expanded, setExpanded] = useState(false)
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const query = new URLSearchParams()
    for (const [key, raw] of new FormData(e.currentTarget)) {
      let value = String(raw).trim()
      if (!value) continue
      if (key === 'from' || key === 'to') value = new Date(value + (key === 'from' ? 'T00:00' : 'T23:59:59.999')).toISOString()
      query.set(key, value)
    }
    onSearch(query.toString())
  }
  return <form className="search" onSubmit={submit}>
    <div className="bar">
      <input name="name" aria-label="Event name" placeholder="Search by event name" />
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}><SlidersHorizontal size={17}/> Filters</button>
      <Button type="submit"><Search size={18}/>Search</Button>
    </div>
    <div className="fields" hidden={!expanded}>
      <label>Venue<input name="venue" /></label>
      <label>Category<input name="category" /></label>
      <label>From<input type="date" name="from" /></label>
      <label>To<input type="date" name="to" /></label>
      <label>Min price (₹)<input type="number" name="minPrice" min="0" step=".01" /></label>
      <label>Max price (₹)<input type="number" name="maxPrice" min="0" step=".01" /></label>
    </div>
    <button type="reset" className="reset" onClick={() => onSearch('')}>Clear filters</button>
  </form>
}

export function EventCard({ show, now, onBook, onWait, busy }: {
  show: Show; now: number; onBook: () => void; onWait: () => void; busy: boolean
}) {
  const started = Date.parse(show.date) <= now
  const date = new Date(show.date)
  return <article className="card" data-reopened={!!show.waiting && show.seats > 0}>
    <div className="poster">
      <span>{date.toLocaleString('en-IN', { month: 'short' })}<strong>{date.getDate()}</strong></span>
      <b>{show.category}</b>
    </div>
    <section>
      <small>{when(show.date)}</small>
      <h2>{show.name}</h2>
      <p><MapPin size={16}/>{show.venue}</p>
      {show.layout && <small>Choose your seats</small>}
      <footer><div><strong>{money(show.price)}</strong><small>{show.seats} available</small></div>
        <Button disabled={started || !show.seats} onClick={onBook}>{started ? 'Started' : show.seats ? 'Book' : 'Sold out'}</Button>
      </footer>
      {!started && (!show.seats || show.waiting) && <div className="waitlist">
        <small role="status">{show.waiting ? show.seats ? 'Seats are back! Book now.' : 'On the waitlist · Check here for openings.'
          : 'Get an alert here if seats reopen.'}</small>
        <button disabled={busy} onClick={onWait}>{show.waiting ? 'Leave waitlist' : 'Join waitlist'}</button>
      </div>}
    </section>
  </article>
}
