import { useState, type FormEvent } from 'react'
import { ArrowUpRight, Ticket } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { request, type Session } from './api'

export function Brand() {
  return <span className="brand"><Ticket size={32} strokeWidth={2.7} /> Gatefold</span>
}

export function Account({ onLogin }: { onLogin: (session: Session) => void }) {
  const [signup, setSignup] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const data = { email: form.get('email'), password: form.get('password') }
    setBusy(true)
    setError('')
    try {
      if (signup) await request('/auth/register', undefined, 'POST', { ...data, host: form.has('host') })
      onLogin(await request<Session>('/auth/login', undefined, 'POST', data))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in')
    } finally { setBusy(false) }
  }

  return <main className="entry">
    <section className="billboard">
      <Brand />
      <div className="art" aria-hidden="true">
        <div className="pass">
          <div className="micro">GATEFOLD <span>ADMIT ONE</span></div>
          <div className="record" />
          <div className="stub"><span>LIVE<br/>ACCESS</span><i /></div>
        </div>
      </div>
      <h2>Your next night<br/>starts <em>here.</em></h2>
    </section>
    <section className="account">
      <form onSubmit={submit}>
        <div className="eyebrow">MEMBER ACCESS</div>
        <h1>{signup ? 'Join Gatefold' : 'Welcome back'}</h1>
        <p>{signup ? 'Book tickets or publish your own events.' : 'Sign in to find events and manage your tickets.'}</p>
        <label>Email<input type="email" name="email" required autoComplete="email" placeholder="you@example.com" /></label>
        <label>Password<input type="password" name="password" required minLength={8} autoComplete={signup ? 'new-password' : 'current-password'} placeholder="At least 8 characters" /></label>
        {signup && <label className="host-choice"><input type="checkbox" name="host" />I want to host events</label>}
        {error && <p role="alert">{error}</p>}
        <Button type="submit" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'} <ArrowUpRight size={20}/></Button>
        <footer>{signup ? 'Already registered?' : 'New to Gatefold?'} <button type="button" disabled={busy}
          onClick={() => { setSignup(!signup); setError('') }}>{signup ? 'Sign in' : 'Create account'}</button></footer>
      </form>
    </section>
  </main>
}
