export const apiOrigin = () => import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, '') || ''

export type Session = {token: string; user: {email: string; role: 'admin' | 'host' | 'user'}}
export type Choice = { tickets: number; seatIds?: string[] }
export type Show = {
  layout?: { rows: number; columns: number }; occupied?: string[]; waiting?: boolean; requiresPayment?: boolean
  id: string; code: string; name: string; venue: string; date: string; category: string; price: number; seats: number
}
export type Booking = Choice & {id: string; pass: string; event: Show; totalPrice: number; status: string; bookedAt: string}

export class RequestError extends Error {
  readonly status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export async function request<T>(path: string, token?: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(apiOrigin() + '/api' + path, {
    method, signal,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: 'Bearer ' + token }),
    },
    body: JSON.stringify(body),
  })
  const data = response.status === 204 ? undefined : await response.json()
  if (!response.ok) throw new RequestError(response.status, data?.error || 'Request failed')
  return data
}

export const money = (price: number) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2
}).format(price)
export const when = (date: string) => new Date(date).toLocaleString('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'
})
