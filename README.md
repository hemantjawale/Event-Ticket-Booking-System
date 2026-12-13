# Gatefold · Event Ticket Booking System

**[Live demo](https://gatefold.onrender.com/)** · **[Host an event](#host-an-event)**

Gatefold lets people choose seats or book general admission, hold tickets for up to two minutes, join sold-out waitlists and show a QR ticket. Hosts manage their own events and administrators can manage all events. Prices are in INR.

[Setup](#local-setup) · [Deploy on Render](docs/render.md) · [API](#api) · [Test report](docs/test-report.md) · [GitHub Actions](https://github.com/hemantjawale/Event-Ticket-Booking-System/actions) · [My AI Usage](#my-ai-usage)

![Gatefold desktop showing event search, dates, prices and remaining seats](docs/events.png)

## Render deployment

Use the [two-service deployment guide](docs/render.md) or [Render Blueprint](render.yaml). Set `VITE_API_URL` on the Static Site and `FRONTEND_URL` on the Web Service. Use the assigned public HTTPS origins without paths. Check API readiness at `GET /health`.

## Local setup

Use Node.js 26, npm and a persistent MongoDB Atlas cluster or a local MongoDB replica set. Purchases and cancellations use multi-document transactions. A standalone MongoDB server cannot run them.

Run these commands from the repository root in PowerShell.

~~~powershell
npm --prefix Backend ci
npm --prefix Frontend ci
if (!(Test-Path Backend/.env)) { Copy-Item Backend/.env.example Backend/.env }
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
~~~

Save the generated value as `JWT_SECRET` in `Backend/.env`. Keep this file private. For Atlas, allow your development IP and grant a dedicated database user read/write access to `event_booking`. In **Connect → Drivers**, copy the Node.js URI, insert the URL-encoded credentials and specify the database name before the query string.

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | Required application URI, e.g. `mongodb+srv://USER:PASSWORD@HOST/event_booking?retryWrites=true&w=majority` |
| `JWT_SECRET` | Required signing secret, at least 32 characters |
| `PORT` | Defaults to 5000. If changed, adjust both frontend proxy targets. |
| `MONGODB_TEST_URI` | Leave unset for automatic isolated tests. A custom URI needs a dedicated test replica set, the database name `event_booking_test` and permission to create and drop disposable test databases. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Optional test-mode pair. Leave both blank to exercise direct booking. |
| `RAZORPAY_WEBHOOK_SECRET` | Separate secret used to validate provider callbacks |

In two terminals, run the API and the frontend.

~~~powershell
npm --prefix Backend run dev
~~~

~~~powershell
npm --prefix Frontend run dev
~~~

Open the local address printed by Vite, normally http://localhost:5173. Vite forwards API and WebSocket traffic to the backend. For a production build, serve `Frontend/dist` behind a same-origin proxy for `/api` and `/socket.io` with WebSocket upgrades enabled. Run the compiled backend with `npm --prefix Backend start` after building it.

## Host an event

Open [Gatefold](https://gatefold.onrender.com/) or your own deployment. You can start hosting entirely in the browser.

- **New account** — Choose **Create account**, enter your email and a password of at least eight characters, check **I want to host events**, then select **Create account**.
- **Existing attendee** — Sign in and select **Host an event → Enable hosting**. Your existing bookings stay on the same account.
- **Already hosting** — Sign in and open **Manage**.

1. In **Manage**, select **Add event**.
2. Enter a unique code, name, venue, category, future date and time, and price. Choose **General admission** and enter capacity, or **Theatre · Choose seats** and enter rows (1–26) and seats per row (1–30). Theatre capacity is calculated automatically and the layout is fixed after publishing. Select **Publish event**.
3. Click the **Gatefold logo** at the top left to return to **Explore** and clear any filters. Look for your event by name.

Hosts can book tickets and manage only their own events. Anyone with an account can enable hosting. For site-wide administration, a trusted operator can run `npm --prefix Backend run admin -- your-email@example.com` against the same database. Sign out and back in after promotion. Events created before host support remain under administrator control.

## Book seats and view your ticket

- **General admission** — Click **Book** and enter a quantity. The input stops at the remaining inventory. Existing events use this mode.
- **Theatre** — Click **Book** and select numbered seats. The first row faces the screen or stage. Tap a selected seat again to remove it. A selection stays available to others until you hold or confirm it. The server checks every seat again at checkout.
- **Sold out** — Choose **Join waitlist**. The event moves to the top of matching **Explore** results with a **Seats are back!** message when inventory returns. This is an in-app alert only. Everyone can book reopened seats on a first-come basis. Booking or choosing **Leave waitlist** removes your alert.
- **QR pass** — Go to **My bookings → View ticket** for a confirmed upcoming booking. One code covers the entire booking. Scan it or choose **Open ticket** to check the current status. Anyone with the link can see event details, ticket count, seat numbers and status. Keep the link private. Scanning does not check anyone in or prevent repeated scans. Cancelling invalidates the pass and releases the seats.

### Check ticket availability

1. Register a second account in a private window. Search by event name or combine venue, category, date and price filters. Dates entered in the browser use local time. The API receives ISO timestamps.
2. Try holding the last two tickets. The other window should show **Sold out**. Close the hold, wait for expiry or confirm and then cancel through **My bookings** to see availability return.

A new database starts empty. The screenshots use isolated demo records.

## Screenshots

![Sign-in page](docs/sign-in.png)
![Event management with edit, add seats and delete controls](docs/admin.png)

| Mobile discovery | Two-minute hold | Ticket wallet |
| --- | --- | --- |
| ![Browse events](docs/mobile.png) | ![Countdown](docs/hold.png) | ![My bookings](docs/bookings.png) |

## API

Register and log in with JSON containing `email` and `password`. Login returns `token` and `user`. Send `Authorization: Bearer <token>` for every protected request. Tokens expire after two hours. Each protected HTTP request checks the account's current role.

| Method and path | Access | Behaviour |
| --- | --- | --- |
| POST /api/auth/register | Public | Create an attendee account or include `"host": true` to host events |
| POST /api/auth/host | Signed in | Enable hosting for the current account with an empty request body |
| POST /api/auth/login | Public | Verify credentials and issue a JWT |
| POST /api/events | Host or admin | Create an event owned by the current account |
| GET /api/events/managed | Host or admin | List upcoming events the account can manage |
| GET /api/events | User | List upcoming events in date order |
| GET /api/events/search | User | Combine name, venue, category, from, to, minPrice and maxPrice |
| PUT /api/events/:id | Owner or admin | Edit event details. Capacity changes have a separate route. |
| DELETE /api/events/:id | Owner or admin | Archive an event if no holds or confirmed tickets remain |
| POST /api/events/:id/add-seats | Owner or admin | Increase general admission inventory with `{"seats":50}` |
| POST /api/events/:id/waitlist | User | Subscribe once to a sold-out upcoming event |
| DELETE /api/events/:id/waitlist | User | Remove your subscription |
| GET /api/tickets/:pass | Signed link | Check ticket status without buyer or payment details |
| POST /api/events/:id/book | User | Confirm directly with `{"tickets":2}` when payment is disabled or price is zero |
| GET /api/bookings/me | User | List the buyer's bookings and booking-time prices |
| POST /api/bookings/:id/cancel | Owner | Cancel once before start and restore inventory |

Example event payload

~~~json
{
  "code": "JAZZ-01",
  "name": "The Vinyl Room",
  "venue": "The Loft, Mumbai",
  "category": "Music",
  "date": "2030-03-06T14:00:00Z",
  "price": 850,
  "seats": 80
}
~~~

### Inventory and checkout

For assigned seating, include `"layout":{"rows":8,"columns":10}` with `"seats":80` at creation. Book or hold with `{"tickets":2,"seatIds":["B3","B4"]}`. The server rejects duplicate, occupied or out-of-range seats. Release, expiry and cancellation restore those exact seats. The QR link uses a signature derived from `JWT_SECRET`. Rotating the secret invalidates old links. Sign back in and reopen **My bookings** to obtain a fresh pass.

A conditional inventory update checks availability and start time inside a MongoDB transaction. If saving the booking fails, the seat decrement rolls back. A unique index protects normalized event codes, including archived events. The booking stores unit price and total. Monetary multiplication uses integer paise before conversion back to rupees.

- **Hold** — `POST /api/events/:id/reservations` with `{"tickets":2}` transfers availability to a temporary reservation. It expires after 120 seconds or at the event start, whichever comes first. The server enforces the deadline. A five-second worker and event requests reclaim expired holds.
- **Release or confirm** — `DELETE /api/reservations/:id` releases an active hold. `POST /api/reservations/:id/confirm` converts an unpaid hold into a booking when no payment is required. Closing the tab leaves the hold to expire.
- **Test payments** — With a configured `rzp_test_` key pair, nonzero prices require checkout. Direct paid booking returns HTTP 402. The API creates the order. The UI submits `payment` and `signature` to `POST /api/reservations/:id/verify`. The server verifies the signature, fetches payment details and checks the captured status, currency, order and amount.
- **Recovery** — Configure Razorpay Test Mode to send `payment.captured` to the public HTTPS endpoint `/api/payments/webhook` with the matching webhook secret. Localhost alone cannot receive provider callbacks. This is important if the browser closes before verification. A verified late capture queues a refund instead of taking somebody else's tickets. Cancellations of paid bookings also queue refunds. Failed submissions retry with a stable idempotency key. A submitted refund still needs provider-side status verification.
- **Live updates** — Socket.IO sends an availability signal to authenticated sessions. Clients reload filtered data. Notifications are local to one API process. Multi-instance deployment would need a shared adapter.

See [Razorpay checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) and [webhook validation](https://razorpay.com/docs/webhooks/validate-test/) for provider-side setup. Only test keys are supported.

## Testing

~~~powershell
npm --prefix Backend run typecheck
npm --prefix Backend run test:coverage
npm --prefix Backend run build
npm --prefix Frontend test
npm --prefix Frontend run build
npm --prefix Frontend run lint
~~~

The first backend test run may download a MongoDB binary. The suite starts a disposable single-node replica set with WiredTiger. It does not require Atlas credentials. The tests use simulated Razorpay responses. Open `Backend/coverage/index.html` after running coverage. The [test report](docs/test-report.md) records the measured results and separate browser checks.

## My AI Usage

I used OpenAI Codex to analyze the assessment, design the API, write and run failing tests, implement the backend and React screens, debug MongoDB connectivity and build the CI workflows. Codex also helped with browser verification, screenshots and documentation. I chose shadcn/ui and proposed two-minute ticket holds and Razorpay Test Mode. I set up the development database and supplied local test credentials.

Codex helped me develop faster. I initially reviewed the steps and pushed commits myself. Later I authorized Codex to commit and push each test and implementation step separately. The test-first process made the development history easier to inspect. For example, the first socket test exercised the module, but a second startup test exposed that the application had not connected it to the HTTP listener.

The [commit history](https://github.com/hemantjawale/Event-Ticket-Booking-System/commits/main/) records the changes and AI attribution. The [prompts directory](prompts/) is reserved for original AI session exports or share links.
