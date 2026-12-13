import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Ticket as Icon } from 'lucide-react'
import { request, when, type Booking, type Choice } from './api'

type Pass = Choice & { name: string; date: string; venue: string; reference: string; status: string }

function Stub({ ticket, link }: { ticket: Pass; link?: string }) {
  const { name, date, venue, reference, status, tickets, seatIds } = ticket
  return <article className="pass-card">
    <div className="pass-head"><Icon size={23}/> Gatefold <span>#{reference}</span></div>
    <div className="pass-body">
      <strong className="pass-label" data-status={status}>{status === 'started' ? 'Event started' : status}</strong>
      <h2>{name}</h2>
      <b>{when(date)}</b>
      <div>{venue}</div>
      <div className="admit">Admit {tickets} · {seatIds?.length ? seatIds.join(', ') : 'General admission'}</div>
    </div>
    {link && <div className="tear">
      <QRCodeSVG value={link} level="Q" size={212} marginSize={4} fgColor="#211c2a" role="img" aria-label="Ticket QR code"/>
      <small>Scan to view the live ticket status</small>
      <a href={link} target="_blank" rel="noreferrer">Open ticket</a>
    </div>}
  </article>
}

export function Ticket({ booking }: { booking: Booking }) {
  return <Stub ticket={{ ...booking.event, ...booking, reference: booking.id.slice(-8) }}
    link={window.location.origin + '/#ticket/' + booking.pass}/>
}

export function ScannedTicket({ token }: { token: string }) {
  const [ticket, setTicket] = useState<Pass>()
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    function check() {
      request<Pass>('/tickets/' + encodeURIComponent(token), undefined, 'GET', undefined, signal)
        .then(data => { if (!signal.aborted) { setTicket(data); setError(false) } })
        .catch(() => { if (!signal.aborted) setError(true) })
    }
    check()
    window.addEventListener('focus', check)
    return () => { controller.abort(); window.removeEventListener('focus', check) }
  }, [token])
  return <main className="scan">
    {error ? <p role="alert">Unable to verify this ticket. Check the link and refresh.</p>
      : ticket ? <Stub ticket={ticket}/> : <p>Checking ticket…</p>}
    <a href="/">Go to Gatefold</a>
  </main>
}
