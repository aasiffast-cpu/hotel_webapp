# Dineora

Dineora is a responsive multi-hotel food ordering and smart table reservation platform built with React, HTML, CSS, Bootstrap 5, Node.js, Express, and selectable PostgreSQL or MongoDB storage.

## Phase 1 structure

- `backend/app.js` - Express middleware, API routes, static frontend serving
- `backend/server.js` - local HTTP server and application startup
- `api/index.js` - Vercel serverless API entry point
- `backend/config/db.js` - database provider selection and PostgreSQL/MongoDB connections
- `backend/db/schema.sql` - PostgreSQL tables and indexes
- `frontend/index.html` - React application entry point
- `frontend/src/main.jsx` - React page renderer for the existing frontend routes
- `frontend/src/page-templates/home.html` - homepage template rendered by React
- `frontend/assets/css/main.css` - Dineora design system
- `frontend/pages/` - templates for the existing public, consumer, owner, and admin routes
- `scripts/createAdmin.js` - secure super-admin seed script

Core relationships:

- `User` owns one or more hotel records through `ownerId`.
- `Hotel` contains documents and is linked to menu categories, menu items, tables, orders, payments, reservations, and notifications.
- `MenuItem` belongs to a hotel and category.
- `Table` belongs to one hotel and may reference an active order.
- `Order` belongs to a consumer and hotel, contains embedded order items, and may reference a table.
- `Payment` records a verified or pending advance payment for an order.
- `Reservation` belongs to a consumer, hotel, table, and optional order.
- `AdminLog` records privileged super-admin actions.

## Setup

1. Install Node.js 26.x.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and update the values.
4. For local development, set `NODE_ENV=development`, `DEMO_MODE=false`, `EMBEDDED_POSTGRES=true`, and a unique `JWT_SECRET` of at least 32 characters. Production must use a managed database and HTTPS.
5. Run `npm run db:migrate` to initialize and verify the selected database provider.
6. Run `npm run dev`.
7. Open `http://localhost:5173`. The React dev server proxies API requests to Express on port 5000.

Run `npm start` for a production-style local server at `http://localhost:5000`; it builds the React app before starting Express.

The existing page URLs are rendered by React while the current page scripts continue to power their established forms and interactions. This preserves current routes and workflows during the move to React.

To create the super administrator:

```powershell
npm run seed:admin
```

Set a unique `ADMIN_EMAIL` and a strong `ADMIN_PASSWORD` (16–72 bytes, at least three character types) in `.env` before running the script. It rejects placeholder/common passwords. Do not commit credentials. Demo fixture seeding is disabled unless `SEED_DEMO_DATA=true` is explicitly set for local-only previews.

`DEMO_MODE=true` is for local demonstrations only and uses a JSON store at `backend/data/demo-store.json`; the legacy JSON dataset is no longer included in the repository. With `DEMO_MODE=false`, `DB_PROVIDER=postgres` uses persistent embedded PostgreSQL only for local development; set `EMBEDDED_POSTGRES_PATH` to use another local database directory, or set `EMBEDDED_POSTGRES=false` and configure `DATABASE_URL` to use a managed PostgreSQL server. Production startup rejects demo mode, fixture seeding, embedded PostgreSQL, weak JWT secrets, and missing database/HTTPS origin configuration.

To use MongoDB instead, set `DB_PROVIDER=mongodb`, configure `MONGODB_URI` with your MongoDB connection string, and set `MONGODB_DATABASE` to the database name. Collections are created as needed, and the unique user-email index is ensured on startup. MongoDB stores application records, uploaded hotel documents, and active order locations. Run `npm run db:migrate` after setting these values; this initializes the selected provider but does not copy data from PostgreSQL. Database startup never imports `backend/data/demo-store.json`; review and migrate legacy data explicitly after backing it up. Switching from an already-used PostgreSQL database does not automatically copy PostgreSQL data to MongoDB. Demo transactions are not real payments.

The admin hotel list and detail pages include a permanent delete action restricted by the server to `SUPER_ADMIN`. Deleting a hotel removes its menu items and tables but retains historical orders, reservations, payments, and support tickets. To remove the two built-in demo listings from the active database, first run `npm run db:remove-demo-listings` to preview the exact seeded IDs; only `npm run db:remove-demo-listings -- --apply` performs the deletion.

Data persists between server restarts in the selected store. PostgreSQL and MongoDB store users, hotels, menu items and stock, tables, orders, reservations and waitlists, payments, support tickets, uploaded hotel documents, and active order locations. Live merchant payment credentials and gateway callbacks are not configured in this demo.

## Vercel deployment

The Vercel project builds the React app into `frontend/dist/`, serves it as static output, and routes `/api/*` to the Express function in `api/index.js`. Before the first production deploy, add these variables under the Vercel project's **Settings → Environment Variables** for the Production environment:

| Variable | Required value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DB_PROVIDER` | `mongodb` |
| `MONGODB_URI` | Atlas connection URI; enter it only in Vercel's private environment settings |
| `MONGODB_DATABASE` | `dinein_royal` |
| `DEMO_MODE` | `false` |
| `SEED_DEMO_DATA` | `false` |
| `EMBEDDED_POSTGRES` | `false` |
| `JWT_SECRET` | Unique random secret, at least 32 bytes |
| `CLIENT_URL` | Exact HTTPS origin for the deployed site, without a trailing path |

`GEMINI_API_KEY` is optional and only needed for AI customer support. Create a super-admin account separately after the production database is configured. Do not commit `.env` files or paste database credentials into source code.

Atlas Network Access must permit connections from the Vercel Function. Prefer Vercel static egress or private networking where available; do not allow all IP addresses (`0.0.0.0/0`) unless you have explicitly accepted that exposure. If the deployed domain changes, update `CLIENT_URL`.

Run `npm run build` or `vercel build --prod` to verify the production output without deploying. Once the Vercel environment variables and Atlas network access are configured, run `vercel --prod` from the project root. API requests load data from the selected database; hotel documents and live locations are stored there rather than in the function's temporary filesystem. Document uploads are limited to 4 MB total per request on Vercel.

### Free Vercel frontend with a Render API

Vercel Hobby does not provide static function egress IPs, which MongoDB Atlas IP access lists require. The optional `render.yaml` Blueprint runs the Express API as a free Render web service in Singapore while Vercel continues to serve the frontend. Render free services use shared regional outbound IP ranges, sleep after 15 minutes without traffic, and can take about a minute to wake; this setup is intended for hobby/demo use, not production reliability.

Create the Blueprint from this repository in Render, provide `MONGODB_URI` and a unique `JWT_SECRET` as private service environment variables, and add every outbound IP range shown for the Render service to the Atlas project's IP access list. Do not allow all IP addresses. Set the Render service's `CLIENT_URL` to the exact Vercel production origin. After Render provides the service URL, route Vercel's `/api/*` requests to that origin and redeploy the Vercel frontend. Never commit `.env` files or secret values.

## Optional live location sharing

At checkout, a consumer can opt in to share their location with that restaurant. The browser asks for location permission on the order-tracking page; declining permission does not affect the order. The consumer can stop sharing at any time. The owner sees a live map link only for that restaurant's order. On Vercel, coordinates are stored in the selected database and order/location updates are polled every five seconds; locations older than 30 seconds are hidden. Sharing stops when the consumer revokes it or the order is completed or cancelled. Browser geolocation requires a secure context (HTTPS, or localhost for local development).

## Delivery address map

Consumers can search an address and preview its map pin on the home page, restaurant search, dashboard, registration, and profile pages. Restaurant results are filtered to the selected city and refresh periodically. Address search uses the Photon geocoding service; the map uses the OpenFreeMap Liberty vector style with MapLibre GL JS, with data attribution to OpenMapTiles and OpenStreetMap. Browser GPS is requested only after the user presses the location button; a selected address is saved to the signed-in consumer profile, or to local browser storage until sign-in.

## Dining extras

- **Cart feedback:** the cart badge shows the total item quantity and updates across open tabs. Adding an item shows an on-page confirmation and a short browser-generated notification tone.
- **Royal Moments:** consumers can request a Birthday, Anniversary, or Proposal package with a note while booking a table. The restaurant owner confirms or declines the package request; package charges are paid at the venue.
- **Equal-split group orders:** checkout can create a group of 2–8 people. The organizer shares the invite link; each invited consumer signs in, joins, and completes their clearly labeled sandbox share. The order is confirmed only when all members join and pay. Sandbox payments are not real charges.
- **Smart Taste Match:** menu suggestions can be narrowed by cuisine, price, preparation time, and a dish/flavor keyword. Suggestions use menu data and are not dietary or allergen guarantees.
- **Live wait estimate:** restaurant cards show a preparation-and-queue estimate, recalculated on page load and periodically refreshed. It is an estimate, not a guaranteed service time.
- **Delivery rider tracking:** customers can choose home delivery and enter an address. Hotel owners assign a rider; the app generates a private, revocable-on-reassignment link for the rider to share GPS while an order is out for delivery. Location is only shared with the customer and restaurant and requires rider permission in a secure browser context.
- **Menu stock:** owners can set an item quantity or leave it unlimited. Orders validate and reserve available stock; unpaid orders expire after 15 minutes, while cancellation returns reserved stock.
- **Reservation waitlist and reminders:** customers can cancel upcoming reservations or join a waitlist; a suitable table cancellation promotes the next matching party. Reservations within 24 hours show an in-app reminder on the reservations page.
- **Support and disputes:** customers can open general support tickets or dispute one of their orders, reply in the conversation, and review ticket status. Hotel owners can respond to tickets associated with their hotel; administrators can manage all tickets.
- **Urdu and English:** every HTML page includes a language toggle. Core navigation and common reservation, delivery, stock, and support wording are translated; restaurant-provided descriptions and customer-written content remain as entered.

## AI customer support

- The customer-facing help widget uses the Google Gemini Interactions API. Set `GEMINI_API_KEY` in the server `.env`; `GEMINI_MODEL` defaults to `gemini-flash-latest`.
- The API key remains on the server. Chat requests are rate limited, and Gemini interaction storage is disabled. The widget tells customers that their messages are sent to Google Gemini and warns them not to share passwords or payment details.
- For signed-in consumers, the assistant can use only that consumer's five most recent order and reservation summaries. It does not expose another customer's records. It can answer general questions, but customers should verify important order, payment, and reservation issues in the app or use Contact.
