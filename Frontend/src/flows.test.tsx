import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import App from './App'

const show = { id: 'a', code: 'JAZZ', name: 'Midnight Jazz', date: '2099-05-12T15:00:00Z',
  venue: 'Mumbai', category: 'Music', price: 250, seats: 5 }
const ticket = { id: 'b', pass: 'signed-pass', seatIds: ['A1', 'A2'], tickets: 2, totalPrice: 500, event: show, status: 'confirmed', bookedAt: '2026-10-01' }
const start = (role = 'user') => {
  vi.stubEnv('VITE_API_URL', '')
  const fetcher = vi.fn(async (path: string, options: RequestInit = {}) => {
    const result = path === '/api/auth/login' ? { token: 'signed', user: { role, email: 'fan@example.org' } }
      : path === '/api/auth/host' ? { role: 'host', email: 'fan@example.org' }
      : path === '/api/bookings/me' ? [ticket, { ...ticket, id: 'c', status: 'cancelled' }]
      : path.endsWith('/book') ? ticket
      : path.includes('/events') && (!options.method || options.method === 'GET')
        ? [show, { ...show, id: 'z', seats: 0, name: 'Sold' }, { ...show, id: 'p', name: 'Old', date: '2000-01-01' }] : {}
    return Response.json(result)
  })
  vi.stubGlobal('fetch', fetcher)
  render(<App />)
  return fetcher
}
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const fill = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } })
const enter = () => {
  fill('Email', 'fan@example.org')
  fill('Password', 'example-input')
}
const login = async (role = 'user') => {
  const fetcher = start(role)
  enter()
  click('Sign in')
  await screen.findByText(show.name)
  return fetcher
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); sessionStorage.clear() })

it('caps ticket entry and sends no more than the remaining stock', async () => {
  const fetcher = await login()
  click('Book')
  fill('Tickets', '99')
  expect(screen.getByLabelText('Tickets')).toHaveValue(5)
  click('Confirm booking')
  await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/events/a/book',
    expect.objectContaining({ body: '{"tickets":5}' })))
})

it('publishes a theatre layout with calculated capacity', async () => {
  const fetcher = await login('host')
  click('Manage')
  fireEvent.click(await screen.findByRole('button', { name: 'Add event' }))
  fill('Event name', 'Film')
  fill('Event code', 'MOV')
  fill('Venue', 'Plaza')
  fill('Category', 'Movie')
  fill('Starts', '2099-05-02T18:00')
  fill('Price (₹)', '200')
  fill('Seating', 'assigned')
  fill('Rows', '3')
  fill('Seats per row', '8')
  click('Publish event')
  await waitFor(() => expect(fetcher.mock.calls.some(([path, opts]) => path === '/api/events' && opts?.method === 'POST')).toBe(true))
  const body = fetcher.mock.calls.find(([, opts]) => opts?.method === 'POST' && String(opts.body).includes('MOV'))![1]!.body
  expect(JSON.parse(String(body))).toMatchObject({ seats: 24, layout: { rows: 3, columns: 8 } })
})

it('blocks taken seats and sends only the selected chairs for a hold', async () => {
  const fetcher = await login()
  fetcher.mockResolvedValueOnce(Response.json([{ ...show, layout: { rows: 2, columns: 3 }, occupied: ['A2'] }]))
  click('Explore')
  fireEvent.click(await screen.findByRole('button', { name: 'Book' }))
  expect(screen.getByRole('button', { name: 'Seat A2' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Confirm booking' })).toBeDisabled()
  click('Seat A1')
  click('Seat B3')
  click('Seat A1')
  fetcher.mockResolvedValueOnce(Response.json({ id: 'hold', amount: 25000, tickets: 1, seatIds: ['B3'],
    expiresAt: new Date(Date.now() + 120000), serverTime: new Date() }))
  click('Hold for 2 min')
  await screen.findByRole('timer')
  expect(fetcher).toHaveBeenCalledWith('/api/events/a/reservations',
    expect.objectContaining({ body: JSON.stringify({ tickets: 1, seatIds: ['B3'] }) }))
  expect(screen.getByText(/B3/)).toBeVisible()
})

it('joins a sold-out waitlist and shows an alert and leave option once seats reopen', async () => {
  const fetcher = await login()
  fetcher.mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json([{ ...show, id: 'z', waiting: true, seats: 1 }]))
  click('Join waitlist')
  expect(await screen.findByText(/Seats are back/)).toBeVisible()
  expect(fetcher).toHaveBeenCalledWith('/api/events/z/waitlist', expect.objectContaining({ method: 'POST' }))
  click('Leave waitlist')
  await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/events/z/waitlist', expect.objectContaining({ method: 'DELETE' })))
})

it('shows a QR link and seats only for the confirmed booking', async () => {
  await login()
  click('My bookings')
  fireEvent.click(await screen.findByRole('button', { name: 'View ticket' }))
  expect(screen.getByRole('img', { name: 'Ticket QR code' }).tagName.toLowerCase()).toBe('svg')
  expect(screen.getByRole('link', { name: 'Open ticket' })).toHaveAttribute('href', window.location.origin + '/#ticket/signed-pass')
  expect(screen.getAllByText(/A1, A2/).length).toBeGreaterThan(0)
})

it('opens a scanned link without a login and reports a cancelled ticket', async () => {
  window.location.hash = '#ticket/signed-pass'
  try {
    vi.stubEnv('VITE_API_URL', '')
    const fetcher = vi.fn(async () => Response.json({ ...show, reference: '123', tickets: 2, seatIds: [], status: 'cancelled' }))
    vi.stubGlobal('fetch', fetcher)
    render(<App />)
    expect(await screen.findByText(/Cancelled/i)).toBeVisible()
    expect(fetcher).toHaveBeenCalledWith('/api/tickets/signed-pass', expect.objectContaining({ headers: {} }))
  } finally { window.location.hash = '' }
})

it('lets a new host sign up, sign in with credentials alone and manage their events', async () => {
  const fetcher = start('host')
  click('Create account')
  enter()
  fireEvent.click(screen.getByRole('checkbox', { name: 'I want to host events' }))
  click('Create account')
  await screen.findByText(show.name)
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toMatchObject({ host: true })
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({ email: 'fan@example.org', password: 'example-input' })
  click('Manage')
  await screen.findByRole('button', { name: 'Add event' })
  expect(fetcher).toHaveBeenCalledWith('/api/events/managed', expect.objectContaining({ method: 'GET' }))
})

it('enables hosting from an attendee account after confirmation and keeps the session', async () => {
  const fetcher = await login()
  click('Host an event')
  expect(fetcher.mock.calls.some(([url]) => url === '/api/auth/host')).toBe(false)
  click('Enable hosting')
  await screen.findByRole('button', { name: 'Add event' })
  expect(fetcher).toHaveBeenCalledWith('/api/auth/host', expect.objectContaining({
    method: 'POST', headers: { Authorization: 'Bearer signed' }
  }))
  expect(JSON.parse(sessionStorage.getItem('session')!)).toMatchObject({ token: 'signed', user: { role: 'host' } })
})

it('returns to unfiltered Explore from bookings and search through the Gatefold logo', async () => {
  const fetcher = await login()
  click('My bookings')
  await screen.findByRole('button', { name: 'Cancel booking' })
  click('Gatefold home')
  await screen.findByText(show.name)
  fill('Event name', 'Jazz')
  click('Search')
  await screen.findByText(show.name)
  click('Gatefold home')
  await screen.findByText(show.name)
  expect(screen.getByLabelText('Event name')).toHaveValue('')
  expect(fetcher.mock.calls.at(-1)?.[0]).toBe('/api/events')
  expect(screen.getByRole('button', { name: 'Explore' })).toHaveAttribute('aria-current', 'page')
})

it('registers, signs in and protects admin navigation', async () => {
  const fetcher = start()
  click('Create account')
  enter()
  click('Create account')
  await screen.findByText(show.name)
  expect(fetcher.mock.calls.slice(0, 2).map(c => c[0])).toEqual(['/api/auth/register', '/api/auth/login'])
  expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull()
  click('Sign out')
  expect(screen.getByLabelText('Password')).toBeVisible()
})

it('sends authenticated filters and disables booking for sold-out and started shows', async () => {
  const fetcher = await login()
  expect(screen.getByRole('button', { name: 'Sold out' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Started' })).toBeDisabled()
  fill('Event name', 'Jazz')
  click('Search')
  await waitFor(() => expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('/api/events/search?name=Jazz'),
    expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer signed' }) })))
})

it('books a chosen quantity and cancels only a confirmed future booking', async () => {
  const fetcher = await login()
  click('Book')
  fill('Tickets', '2')
  click('Confirm booking')
  await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/events/a/book',
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ tickets: 2 }) })))
  click('My bookings')
  await screen.findByRole('button', { name: 'Cancel booking' })
  click('Cancel booking')
  click('Yes, cancel')
  await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/bookings/b/cancel', expect.objectContaining({ method: 'POST' })))
})

it('lets an admin publish, edit, restock and remove an event', async () => {
  const fetcher = await login('admin')
  click('Manage')
  await screen.findByText(show.name)
  click('Add event')
  fill('Event name', 'Sunrise')
  fill('Event code', 'SUN')
  fill('Venue', 'Bandra')
  fill('Category', 'Music')
  fill('Starts', '2099-05-02T18:00')
  fill('Price (₹)', '200')
  fill('Available seats', '15')
  click('Publish event')
  await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/events', expect.objectContaining({
    method: 'POST', body: expect.stringContaining('"seats":15')
  })))
  fireEvent.click((await screen.findAllByRole('button', { name: 'Edit' }))[0])
  fill('Event name', 'Moonlight')
  click('Save changes')
  await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/events/a', expect.objectContaining({
    method: 'PUT', body: expect.stringContaining('Moonlight')
  })))
  fireEvent.click((await screen.findAllByRole('button', { name: 'Add seats' }))[0])
  fill('Extra seats', '4')
  click('Update capacity')
  await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/events/a/add-seats',
    expect.objectContaining({ method: 'POST', body: '{"seats":4}' })))
  fireEvent.click((await screen.findAllByRole('button', { name: 'Delete' }))[0])
  click('Delete event')
  await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/events/a', expect.objectContaining({ method: 'DELETE' })))
})

it('reserves before checkout and releases an unfinished hold on close', async () => {
  const fetcher = await login()
  click('Book')
  fetcher.mockResolvedValueOnce(Response.json({ id: 'hold', amount: 25000, tickets: 1,
    expiresAt: new Date(Date.now() + 120000), serverTime: new Date() }))
  click('Hold for 2 min')
  expect(await screen.findByRole('timer')).toHaveTextContent(/02:00|01:59/)
  click('Close')
  await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/reservations/hold', expect.objectContaining({ method: 'DELETE' })))
})

it('submits the signed checkout response before announcing success', async () => {
  const fetcher = await login()
  vi.stubGlobal('Razorpay', class {
    handler: (data: unknown) => void
    constructor(options: { handler: (data: unknown) => void }) { this.handler = options.handler }
    open() { this.handler({ razorpay_payment_id: 'pay_1', razorpay_signature: 'signature' }) }
  })
  click('Book')
  fetcher.mockResolvedValueOnce(Response.json({ id: 'order', orderId: 'order_1', amount: 25000, tickets: 1,
    expiresAt: new Date(Date.now() + 120000), serverTime: new Date() }))
  click('Hold for 2 min')
  fireEvent.click(await screen.findByRole('button', { name: 'Pay in test mode' }))
  await screen.findByText(/Booking confirmed/)
  expect(fetcher).toHaveBeenCalledWith('/api/reservations/order/verify',
    expect.objectContaining({ body: JSON.stringify({ payment: 'pay_1', signature: 'signature' }) }))
})
