# Deploy Gatefold on Render

Deploy **one Node Web Service** and **one Static Site** from [the same GitHub repository](https://github.com/hemantjawale/Event-Ticket-Booking-System). Connect GitHub in the [Render Dashboard](https://dashboard.render.com/) and grant access to this repository. Choose one setup method below. If you already created the services manually, update their settings in place.

## 1. Choose a setup method

### Blueprint

1. Select **New → Blueprint**, connect the repository on `main` and use [render.yaml](../render.yaml) at the repository root.
2. Review the free API instance in Singapore and the static site. The Blueprint generates a JWT secret. Supply your Atlas URI and the two origins when prompted. If you don't yet know the public URLs, use `https://pending.invalid` for both origin fields temporarily.
3. Apply the Blueprint, then complete steps 2–4 below. The first API deployment may fail until Atlas allows Render's outbound IPs. The frontend must be rebuilt after setting the final API URL.

### Manual dashboard setup

From **New → Web Service**, choose the repository and enter the API column. Set the API environment variables in step 2. Then use **New → Static Site** with the same repository and the frontend column.

| Setting | Web Service | Static Site |
| --- | --- | --- |
| Suggested name | gatefold-api | gatefold |
| Branch | main | main |
| Root Directory (case-sensitive) | `Backend` | `Frontend` |
| Runtime | Node | Static Site |
| Build Command | `npm ci --include=dev && npm run build` | `npm ci --include=dev && npm run build` |
| Start Command | `npm start` | None |
| Publish Directory | None | `./dist` |
| Health Check Path | `/health` | None |
| Auto-Deploy | After CI Checks Pass | After CI Checks Pass |

Choose a backend region near your database. The build includes TypeScript and Vite development dependencies. Render runs each command inside its root directory. For the static site add a **Redirects/Rewrites** rule with source `/*`, destination `/index.html` and action **Rewrite**. API requests use the backend's own origin.

## 2. Configure the Web Service

Under **Environment**, set these values. Keep all secrets in Render. Never commit a real environment file.

| Key | Value |
| --- | --- |
| `NODE_VERSION` | `26` |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | Atlas driver URI with credentials and `/event_booking` before the query string. Use a dedicated user with read/write access to this database. |
| `JWT_SECRET` | Use Render's generated secret, or a fresh random secret at least 32 characters long. Keep it stable across deployments. |
| `FRONTEND_URL` | Exact HTTPS origin of the Static Site, with no path. Replace any temporary value in step 4. |

Leave `PORT` to Render. Leave `MONGODB_TEST_URI` unset. The server waits for MongoDB before listening. For a manual JWT secret, run this locally once and paste the output privately into Render.

~~~sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
~~~

## 3. Allow the backend through MongoDB Atlas

1. Open the Web Service and select **Connect → Outbound**. Copy every displayed CIDR range.
2. In the project's Atlas **Network Access / IP Access List**, add those ranges individually. Keep your own development IP if you also run locally. Avoid opening access to all IP addresses.
3. Once Atlas applies the rules, use **Manual Deploy → Deploy latest commit** if the first attempt failed. Check the service logs.
4. Open the API's actual assigned URL with `/health` appended. Expect HTTP 200 and `{"status":"ok"}`. The API root may return `Cannot GET /`. Use the Static Site URL for the app.

The ranges may be shared by other Render services. Keep database authentication enabled. See [Render outbound IPs](https://render.com/docs/outbound-ip-addresses) and [Atlas IP access lists](https://www.mongodb.com/docs/atlas/security/ip-access-list/).

## 4. Connect the two public URLs

Render can add a suffix to service names. Copy the URLs from the dashboard. The following values are examples.

| Where | Key | Example |
| --- | --- | --- |
| Static Site | `NODE_VERSION` | `26` |
| Static Site | `SKIP_INSTALL_DEPS` | `true` |
| Static Site | `VITE_API_URL` | `https://gatefold-api.onrender.com` |
| Web Service | `FRONTEND_URL` | `https://gatefold.onrender.com` |

The public API URL must omit `/api`. The client adds it and also uses the same origin for Socket.IO. Save and **rebuild the Static Site** after changing the Vite variable. Redeploy the Web Service after changing its allowed origin. On a custom domain use the final public origin users actually open. Local Vite uses its existing proxy when the variable is blank.

## 5. Optional Razorpay Test Mode

Leave both payment keys unset for the direct booking assessment flow. To test paid checkout, set these variables **only on the Web Service**.

- `RAZORPAY_KEY_ID` — the Test Mode key beginning with `rzp_test_`.
- `RAZORPAY_KEY_SECRET` — its matching secret.
- `RAZORPAY_WEBHOOK_SECRET` — a separate random value shared with the webhook configuration.

In the [Razorpay Test Mode dashboard](https://dashboard.razorpay.com/), open Webhooks, add the real API origin followed by `/api/payments/webhook`, enter the same webhook secret and subscribe to `payment.captured`. Save and redeploy the API. Check webhook delivery in Razorpay during a simulated checkout. The browser receives the public checkout key with the reservation. Never add secrets to Vite variables. See [Razorpay webhooks](https://razorpay.com/docs/webhooks/setup-edit-payments/).

## 6. Verify the deployment

1. Register at the Static Site. For an admin, promote the registered email from a trusted development machine connected to the same Atlas database using `npm --prefix Backend run admin -- your-email@example.com`. Sign out and back in.
2. Publish a future event with two seats. Sign in as a different attendee in a private browser window.
3. Hold both tickets. Verify the other window shows sold out, then release or confirm and cancel. Both sessions should update automatically.
4. If login returns HTML or a JSON parsing error, check the static site's build-time URL. If the browser reports CORS or a rejected socket, compare the actual site origin with `FRONTEND_URL`. Check that the WebSocket request targets the API domain.
5. A free web service can sleep after 15 minutes without inbound traffic. The first request may be slow and background cleanup and refunds pause during sleep. Wake the API before a demonstration. Use an always-on instance for reliable background processing.

See [Blueprint specification](https://render.com/docs/blueprint-spec), [monorepo settings](https://render.com/docs/monorepo-support), [Web Services](https://render.com/docs/web-services), [Static Sites](https://render.com/docs/static-sites), [CI-based deployments](https://render.com/docs/deploys), [WebSockets](https://render.com/docs/websocket), [free service limits](https://render.com/docs/free).
