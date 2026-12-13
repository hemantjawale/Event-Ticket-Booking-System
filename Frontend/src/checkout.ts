export type Hold = {
  seatIds?: string[]
  id: string
  tickets: number
  amount: number
  expiresAt: string
  serverTime: string
  orderId?: string
  key?: string
  deadline: number
}

type Payment = { razorpay_payment_id: string; razorpay_signature: string }
type Razorpay = new (options: {
  key?: string
  order_id?: string
  amount: number
  currency: string
  name: string
  handler: (result: Payment) => void
  modal: { ondismiss: () => void }
}) => { open: () => void }

declare global { interface Window { Razorpay?: Razorpay } }

export async function checkout(hold: Hold) {
  if (!window.Razorpay) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://checkout.razorpay.com/v1/checkout.js'
      script.onload = () => resolve()
      script.onerror = () => reject(new Error('Could not load Razorpay'))
      document.head.appendChild(script)
    })
  }
  const Widget = window.Razorpay
  if (!Widget || Date.now() >= hold.deadline) throw new Error('Checkout unavailable or reservation expired')
  return new Promise<Payment | null>(resolve => {
    new Widget({
      key: hold.key, order_id: hold.orderId, amount: hold.amount, currency: 'INR',
      name: 'Gatefold · Test mode',
      handler: resolve, modal: { ondismiss: () => resolve(null) },
    }).open()
  })
}
