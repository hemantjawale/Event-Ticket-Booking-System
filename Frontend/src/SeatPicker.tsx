import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { money, when, type Choice, type Show } from './api'

type Props = { show: Show; busy: boolean; now: number; book: (choice: Choice, hold: boolean) => void }

export function SeatPicker({ show, busy, now, book }: Props) {
  const [count, setCount] = useState(1)
  const [chosen, setChosen] = useState<string[]>([])
  const { layout, seats, occupied = [] } = show
  const taken = new Set(occupied)
  const selected = chosen.filter(id => !taken.has(id))
  const tickets = layout ? selected.length : Math.min(count, seats)
  const changed = layout ? selected.length !== chosen.length : count > seats
  const blocked = busy || !tickets || changed || tickets > seats || Date.parse(show.date) <= now
  function send(hold: boolean) {
    if (!blocked) book(layout ? { tickets, seatIds: selected } : { tickets }, hold)
  }
  return <form onSubmit={e => { e.preventDefault(); send(!!show.requiresPayment) }}>
    <h2>{show.name}</h2>
    <p>{when(show.date)} · {show.venue}</p>
    {layout ? <>
      <div className="seat-key"><span>Available</span><span>Selected</span><span>Taken</span></div>
      <div className="theatre" role="group" aria-label="Choose seats">
        <div className="auditorium">
          <div className="screen">SCREEN / STAGE</div>
          {Array.from({ length: layout.rows }, (_, row) => {
            const letter = String.fromCharCode(65 + row)
            return <div className="seat-row" key={letter}>
              <b>{letter}</b>
              {Array.from({ length: layout.columns }, (_, col) => {
                const id = letter + (col + 1)
                const active = selected.includes(id)
                return <button type="button" key={id} aria-label={'Seat ' + id} aria-pressed={active}
                  className={layout.columns >= 6 && col === Math.ceil(layout.columns / 2) ? 'aisle' : ''}
                  disabled={busy || taken.has(id) || (!active && selected.length >= seats)}
                  onClick={() => setChosen(active ? selected.filter(s => s !== id) : [...selected, id])}>
                  {taken.has(id) ? '×' : col + 1}
                </button>
              })}
            </div>
          })}
        </div>
      </div>
      <p className="chosen">{selected.length ? 'Seats · ' + selected.join(', ') : 'Choose seats on the map'}</p>
    </> : <label>Tickets<input type="number" required min={1} max={seats} value={tickets || ''} disabled={busy || !seats}
      onChange={e => setCount(Math.min(seats, Math.max(0, Math.floor(Number(e.target.value)))))}/></label>}
    <small>{seats} available · {money(show.price)} each</small>
    {!seats ? <p role="alert">Sold out. Close to join the waitlist.</p> : changed &&
      <p role="alert">Availability changed. <button type="button" onClick={() => { setChosen(selected); setCount(tickets) }}>Use updated selection</button></p>}
    <p>Total <strong>{money(show.price * tickets)}</strong></p>
    <div className="actions">
      {!show.requiresPayment && <Button type="submit" disabled={blocked}>Confirm booking</Button>}
      <Button disabled={blocked} onClick={() => send(true)}>Hold for 2 min</Button>
    </div>
    {show.requiresPayment && <p>Razorpay test mode · No real money is charged.</p>}
  </form>
}
