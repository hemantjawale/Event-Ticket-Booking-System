import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import App from './App'

const show = { id: 'a', code: 'JAZZ', name: 'Midnight Jazz', date: '2099-05-12T15:00:00Z',
  venue: 'Mumbai', category: 'Music', price: 250, seats: 5 }
const ticket = { id: 'b', tickets: 2, totalPrice: 500, event: show, status: 'confirmed', bookedAt: '2026-10-01' }
const start = (role = 'user') => {
  const fetcher = vi.fn(async (path: string, options: RequestInit = {}) => {
    const result = path === '/api/auth/login' ? { token: 'signed', user: { role, email: 'fan@example.org' } }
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
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear() })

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
