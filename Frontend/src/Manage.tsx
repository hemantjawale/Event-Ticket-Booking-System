import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { when, type Show } from './api'

type Action = { mode: 'new' } | { mode: 'edit' | 'seats' | 'delete'; show: Show }
type Props = {
  shows: Show[]
  submit: (path: string, message: string, body?: unknown, method?: string) => Promise<void>
  busy: boolean
}
function localTime(iso: string) {
  const date = new Date(iso)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export function Manage({ shows, submit, busy }: Props) {
  const [action, setAction] = useState<Action | null>(null)
  const [assigned, setAssigned] = useState(false)
  const [rows, setRows] = useState(6)
  const [columns, setColumns] = useState(10)
  const selected = action && 'show' in action ? action.show : undefined
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    const path = '/events/' + selected?.id
    if (action?.mode === 'delete') return void submit(path, 'Event deleted.', undefined, 'DELETE')
    if (action?.mode === 'seats') return void submit(path + '/add-seats', 'Seats added.', { seats: Number(fields.seats) })
    const data = {
      ...fields, date: new Date(String(fields.date)).toISOString(), price: Number(fields.price),
      ...(!selected && (assigned ? { layout: { rows, columns }, seats: rows * columns } : { seats: Number(fields.seats) })),
    }
    void submit(selected ? path : '/events', selected ? 'Changes saved.' : 'Event published.', data, selected ? 'PUT' : 'POST')
  }
  if (action) return <form className="editor" onSubmit={save}>
    {action.mode === 'delete' ? <h2>Delete {action.show.name}?</h2>
      : action.mode === 'seats' ? <label>Extra seats<input type="number" name="seats" min="1" required/></label>
      : <div className="fields">
        <label>Event name<input name="name" defaultValue={selected?.name} required/></label>
        <label>Event code<input name="code" maxLength={32} defaultValue={selected?.code} required/></label>
        <label>Venue<input name="venue" defaultValue={selected?.venue} required/></label>
        <label>Category<input name="category" defaultValue={selected?.category} required/></label>
        <label>Starts<input type="datetime-local" name="date" defaultValue={selected && localTime(selected.date)} required/></label>
        <label>Price (₹)<input type="number" name="price" step=".01" min="0" defaultValue={selected?.price} required/></label>
        {!selected && <>
          <label>Seating<select value={assigned ? 'assigned' : 'general'} onChange={e => setAssigned(e.target.value === 'assigned')}>
            <option value="general">General admission</option>
            <option value="assigned">Theatre · Choose seats</option>
          </select></label>
          {assigned ? <>
            <label>Rows<input type="number" value={rows || ''} min="1" max="26" required onChange={e => setRows(Number(e.target.value))}/></label>
            <label>Seats per row<input type="number" value={columns || ''} min="1" max="30" required onChange={e => setColumns(Number(e.target.value))}/></label>
            <p className="capacity">Capacity · {rows * columns} seats. The layout is fixed after publishing.</p>
          </> : <label>Available seats<input type="number" name="seats" min="0" required/></label>}
        </>}
      </div>}
    <div className="actions">
      <Button type="submit" disabled={busy}>{{ new: 'Publish event', edit: 'Save changes', delete: 'Delete event', seats: 'Update capacity' }[action.mode]}</Button>
      <button type="button" onClick={() => setAction(null)}>Cancel</button>
    </div>
  </form>
  return <>
    <Button onClick={() => { setAssigned(false); setAction({ mode: 'new' }) }}>Add event</Button>
    {shows.map(show => <article className="ticket" key={show.id}>
      <div><small>{show.code} · {when(show.date)}</small>
        <h2>{show.name}</h2><p>{show.venue} · {show.seats} available</p></div>
      <div className="actions">
        <button onClick={() => setAction({ mode: 'edit', show })}>Edit</button>
        {!show.layout && <button onClick={() => setAction({ mode: 'seats', show })}>Add seats</button>}
        <button onClick={() => setAction({ mode: 'delete', show })}>Delete</button>
      </div>
    </article>)}
  </>
}
