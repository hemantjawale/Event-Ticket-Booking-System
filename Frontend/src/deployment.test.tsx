import { cleanup, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import App from './App'

const { connect } = vi.hoisted(() => ({
  connect: vi.fn(() => ({ on: vi.fn(), disconnect: vi.fn() })),
}))
vi.mock('socket.io-client', () => ({ io: connect }))

it('uses the configured web service for both API calls and live updates', async () => {
  const backend = 'https://gatefold-api.onrender.com'
  vi.stubEnv('VITE_API_URL', backend + '/')
  sessionStorage.setItem('session', JSON.stringify({ token: 'signed', user: { role: 'user' } }))
  const fetcher = vi.fn(async () => Response.json([]))
  vi.stubGlobal('fetch', fetcher)
  try {
    render(<App />)
    await screen.findByText('No upcoming events found.')
    expect.soft(fetcher).toHaveBeenCalledWith(backend + '/api/events', expect.any(Object))
    expect(connect).toHaveBeenCalledWith(backend, expect.objectContaining({ transports: ['websocket'] }))
  } finally {
    cleanup()
    sessionStorage.clear()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
})
