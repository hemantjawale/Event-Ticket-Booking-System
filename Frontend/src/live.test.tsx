import { cleanup, render, screen, act } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import App from './App'

const { on, disconnect } = vi.hoisted(() => ({ on: vi.fn(), disconnect: vi.fn() }))
vi.mock('socket.io-client', () => ({ io: () => ({ on, disconnect }) }))

it('refreshes inventory on a socket notification and disconnects on unmount', async () => {
  sessionStorage.setItem('session', JSON.stringify({ token: 'signed', user: { role: 'user' } }))
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(Response.json([{
    id: '1', name: 'Updated event', seats: 2, price: 200, date: '2099-01-01'
  }])))
  try {
    render(<App />)
    await screen.findByText('No upcoming events found.')
    const refresh = on.mock.calls.find(([event]) => event === 'availability')?.[1]
    expect(refresh).toBeTypeOf('function')
    await act(async () => { refresh({ refresh: true }) })
    await screen.findByText('Updated event')
    cleanup()
    expect(disconnect).toHaveBeenCalledOnce()
  } finally {
    cleanup()
    sessionStorage.clear()
    vi.unstubAllGlobals()
  }
})
