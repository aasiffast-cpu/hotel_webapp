# DineIn Royal

DineIn Royal is a responsive multi-hotel food ordering and smart table reservation platform built with HTML, CSS, Bootstrap 5, Vanilla JavaScript, Node.js, Express, and PostgreSQL.

## Phase 1 structure

- `backend/app.js` - Express middleware, API routes, static frontend serving
- `backend/server.js` - HTTP server, Socket.IO setup, application startup
- `backend/config/db.js` - PostgreSQL connection and legacy-data import
- `backend/db/schema.sql` - PostgreSQL tables and indexes
- `frontend/index.html` - public homepage
- `frontend/assets/css/main.css` - DineIn Royal design system
- `frontend/assets/js/main.js` - homepage search and hotel display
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

1. Install Node.js.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and update the values.
4. Set `DEMO_MODE=false`. The default setup uses a persistent embedded PostgreSQL database.
5. Run `npm run db:migrate` to create the tables and import existing JSON records once.
6. Run `npm run dev`.
7. Open `http://localhost:5000`.

To create the super administrator:

```powershell
npm run seed:admin
```

Set a unique `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the local `.env` first. Demo seed accounts are only created when their passwords are configured with `DEMO_OWNER_PASSWORD` and `DEMO_CONSUMER_PASSWORD`; do not commit these values.

`DEMO_MODE=true` uses the local JSON store at `backend/data/demo-store.json`. With `DEMO_MODE=false`, the default `EMBEDDED_POSTGRES=true` stores PostgreSQL data under `backend/data/postgresql`. For a separately installed PostgreSQL server, set `EMBEDDED_POSTGRES=false` and configure `DATABASE_URL`. The first migration imports existing JSON records without deleting or overwriting them; the JSON file remains as a backup. Demo transactions are not real payments.

Demo data persists between server restarts. PostgreSQL stores users, hotels, menu items, tables, orders, reservations, and payments. Live merchant payment credentials and gateway callbacks are not configured in this demo.

## Optional live location sharing

At checkout, a consumer can opt in to share their location with that restaurant. The browser asks for location permission on the order-tracking page; declining permission does not affect the order. The consumer can stop sharing at any time. The owner sees a live map link only for that restaurant's order. Coordinates are kept in server memory, are not written to the demo JSON store, and sharing ends when the tracking page disconnects or the order is completed or cancelled. Browser geolocation requires a secure context (HTTPS, or localhost for local development).

## Dining extras

- **Cart feedback:** the cart badge shows the total item quantity and updates across open tabs. Adding an item shows an on-page confirmation and a short browser-generated notification tone.
- **Royal Moments:** consumers can request a Birthday, Anniversary, or Proposal package with a note while booking a table. The restaurant owner confirms or declines the package request; package charges are paid at the venue.
- **Equal-split group orders:** checkout can create a group of 2–8 people. The organizer shares the invite link; each invited consumer signs in, joins, and completes their clearly labeled sandbox share. The order is confirmed only when all members join and pay. Sandbox payments are not real charges.
- **Smart Taste Match:** menu suggestions can be narrowed by cuisine, price, preparation time, and a dish/flavor keyword. Suggestions use menu data and are not dietary or allergen guarantees.
- **Live wait estimate:** restaurant cards show a preparation-and-queue estimate, recalculated on page load and periodically refreshed. It is an estimate, not a guaranteed service time.

## AI customer support

- The customer-facing help widget uses the Google Gemini Interactions API. Set `GEMINI_API_KEY` in the server `.env`; `GEMINI_MODEL` defaults to `gemini-flash-latest`.
- The API key remains on the server. Chat requests are rate limited, and Gemini interaction storage is disabled. The widget tells customers that their messages are sent to Google Gemini and warns them not to share passwords or payment details.
- For signed-in consumers, the assistant can use only that consumer's five most recent order and reservation summaries. It does not expose another customer's records. It can answer general questions, but customers should verify important order, payment, and reservation issues in the app or use Contact.
