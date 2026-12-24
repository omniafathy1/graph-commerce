# Graph Commerce

**Live demo:** https://graph-commerce.vercel.app (shared demo data: please do not enter real personal information)

![CI](https://github.com/omniafathy1/graph-commerce/actions/workflows/ci.yml/badge.svg)

A full-stack e-commerce app built with **Next.js 16**, **TypeScript** and a **graph database** (CognoDB, queried with Cypher over Bolt). Products, categories, carts and orders are modeled as nodes and relationships, so features like related products and sales analytics are simple graph traversals.

![Storefront](docs/screenshots/storefront.png)

## Features

- **Catalog:** category filters driven by the URL, product details, related products from graph relationships, and a quick-view modal (parallel + intercepting routes).
- **Cart and checkout:** per-user cart stored in the database, optimistic updates with React Query, toast notifications with Zustand, and an atomic, idempotent checkout that checks and deducts stock, creates the order and snapshots unit prices.
- **Authentication:** signup, login and logout with bcrypt-hashed passwords and a signed JWT in an httpOnly cookie and login rate limiting and account page to review and end active sessions. Private routes are protected in `proxy.ts`.
- **Admin dashboard:** role-based authorization (the role is read from the database, not from the token) to add, edit and hide products with idempotent writes and optimistic locking, plus sales analytics (totals, top products, revenue by category).
- **Performance:** Next.js Cache Components (`use cache`, `cacheTag`, `updateTag`), Suspense streaming, and loading, error and not-found boundaries.
- **Orders:** an explicit lifecycle (pending, paid, shipped, delivered or cancelled). Customers can cancel pending orders, admins manage statuses from a keyset-paginated list, every change is recorded in an append-only history, and cancelling restores stock in the same transaction.

For the architecture diagram and the decision records behind this project, see [docs/architecture.md](docs/architecture.md).

<p>
  <img src="docs/screenshots/product-modal.png" alt="Quick view modal" width="49%" />
  <img src="docs/screenshots/admin-stats.png" alt="Admin analytics" width="49%" />
</p>

## Tech stack

| Layer | Tools |
|---|---|
| Framework | Next.js 16 (App Router), React, TypeScript |
| Styling | Tailwind CSS (RTL Arabic UI) |
| Database | CognoDB (graph) via `neo4j-driver`, Cypher |
| Auth | `bcryptjs`, `jsonwebtoken`, `jose`, httpOnly cookies |
| State | TanStack React Query (server state), Zustand (UI state) |
| Mutations | Server Actions for forms, Route Handlers for cart and checkout |
| Validation | Zod |
| Testing | Vitest, Playwright |

## Graph model

```text
(Customer)-[:HAS_IN_CART {quantity}]->(Product)
(Customer)-[:PLACED]->(Order)-[:CONTAINS {quantity, unitPrice}]->(Product)
(Product)-[:BELONGS_TO]->(Category)
(Product)-[:RELATED_TO]->(Product)
(Customer)-[:HAS_SESSION]->(Session)
(Order)-[:HAS_EVENT]->(OrderEvent).
```

## Getting started

**Prerequisites:** Node.js 20.9 or newer and a CognoDB instance (developed against CognoDB; the driver is Neo4j-compatible).

1. Install dependencies:

   ```bash
   git clone https://github.com/omniafathy1/graph-commerce.git
   cd graph-commerce
   npm install
   ```

2. Copy `.env.example` to `.env.local` and fill in your values:

   | Variable | Description |
   |---|---|
   | `COGNO_URI` | Bolt connection URI of your instance |
   | `COGNO_USERNAME` / `COGNO_PASSWORD` | Database credentials |
   | `JWT_SECRET` | Long random string, e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
   | `CRON_SECRET` | Bearer token secret used to authorize cron requests |
   | `OUTBOX_DELIVERY` | Enables outbox delivery (`on` only in environments that can consume messages) |

3. Initialize the schema (unique constraints and two starter categories). It is safe to run repeatedly:

   ```bash
   npm run db:init
   ```

4. Start the app with `npm run dev` and open http://localhost:3000.

5. Sign up in the app, then make yourself an admin:

   ```cypher
   MATCH (c:Customer {email: 'you@example.com'}) SET c.role = 'admin'
   ```

   Add products from `/admin/new`. To link related products:

   ```cypher
   MATCH (a:Product {name: 'Product A'}), (b:Product {name: 'Product B'})
   CREATE (a)-[:RELATED_TO]->(b), (b)-[:RELATED_TO]->(a)
   ```

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm start` | Run the production build |
| `npm run lint` | Lint the code |
| `npm test` | Run the unit tests |
| `npm run test:e2e` | Run the Playwright end-to-end tests (writes and cleans up e2e- test data in the configured database) |
| `npm run db:init` | Create the unique constraints and starter categories (idempotent) |


## Testing

| Command | What it covers |
|---|---|
| `npm test` | Vitest unit tests for pure logic: validation, cursors, the order state machine, the CSP builder and more. Order status changes are tested against a fake transaction. |
| `npm run test:e2e` | Playwright against the real app and the configured database. It seeds and deletes only `e2e-` prefixed data. |

On Neo4j 5.26 (the CI image) a conditional update acted on a stale read after waiting for a lock, a lost update: removing the lock made the oversell test fail on its first run in CI. The same tests did not fail in 50 runs against a newer AuraDB release, with or without the lock, so a pass there proves nothing.


## Neo4j for end-to-end tests (AuraDB currently runs a newer Neo4j release than the `neo4j:5.26` image used in CI, so a pass there does not prove identical behavior)

The suite can run against any Neo4j 5 instance, for example a free AuraDB instance. Create a git-ignored `.env.neo4j` with `COGNO_URI`, `COGNO_USERNAME`, `COGNO_PASSWORD` and a `JWT_SECRET`, then:

```bash
npm run db:init:neo4j     # constraints and starter categories
npm run test:e2e:neo4j    # stop any running dev server first
```

Use an instance that holds no real data: the tests write and delete `e2e-` prefixed records. `PROFILE` works on Neo4j but not on CognoDB.


## Design decisions

- **Soft delete:** products are hidden with an `active` flag instead of being deleted, so past orders stay intact.
- **Price snapshot:** `unitPrice` is stored on each order line, so changing a product price never changes historical totals.
- **Role from the database:** revoking admin access takes effect immediately instead of waiting for a token to expire.
- **Authorization in every Server Action:** actions are public endpoints, so each one checks the role itself and the proxy is only a coarse gate.
- **Server state vs UI state:** React Query owns data from the server, Zustand owns UI-only state such as toasts.
- **Atomic checkout:** creating the order and emptying the cart run in one transaction, so a failure never leaves an order behind with a full cart.
- **Idempotent writes:** checkout and product creation carry a client-generated idempotency key backed by a unique constraint, so retries and double submits return the existing record instead of creating a duplicate.
- **Intent-based admin actions:** hiding or showing a product sends the desired state instead of flipping the current one, so double clicks and stale pages cannot undo each other.
- **Optimistic locking:** products carry a `version` that the edit form sends back; the update only applies when it still matches, so two admins cannot silently overwrite each other's changes.
- **Oversell protection:** stock is deducted with a conditional update (`stock >= quantity`) inside the checkout transaction, so concurrent buyers cannot drive it negative and one out-of-stock item rolls back the whole order. Products without a `stock` value are treated as unlimited.
- **Login rate limiting:** failed attempts are counted per email and per IP in a fixed 15-minute window using an atomic upsert, and the check runs before the password comparison. Attempts are recorded for unknown emails too, so the behavior never reveals which accounts exist.
- **Structured logging:** server logs are JSON lines with a route and request id, with secrets redacted and no personal data from forms, so they can be searched and correlated with the platform's request ids.
- **Crawl rules:** `robots.ts` serves a real robots.txt that keeps the admin area, API and private pages out of search indexes. This is a hint for crawlers, not access control; authorization is enforced by the proxy and the server actions.
- **Security headers:** the app sends nosniff, frame denial, a strict referrer policy and a restrictive permissions policy.
- **Server-side sessions:** each login creates a `Session` node and the JWT carries its id, which is checked on every request (deduplicated per request with `React.cache`). Logout deletes the session, so a copied token stops working immediately, and "log out everywhere" is possible. If the session lookup fails the user is treated as signed out (fail closed).
- **Session management:** each session stores a truncated user agent so users can recognize their devices, and ending a session by id is scoped to the signed-in customer's own sessions, which prevents one user from ending another user's session (IDOR).
- **Normalized emails:** addresses are trimmed and lowercased on signup and login so the same address cannot be registered twice with different casing.
- **Content-Security-Policy:** scripts, connections, forms and embedding are restricted to the same origin, and plugins and `<base>` injection are blocked. Inline scripts remain allowed because Cache Components (partial prerendering) is incompatible with nonce-based CSP, and Next.js hash-based SRI is still experimental. The policy is now active in enforcing mode.
- **Order lifecycle:** statuses follow an explicit state machine, and each change is a compare-and-set on the current status inside a transaction. Cancelling restores stock in the same transaction, a second cancel is rejected so stock cannot be restored twice, and cancelled orders are excluded from the statistics.
- **Who may change an order:** whether a transition is valid, who may perform it, and whether the order belongs to the caller are separate checks inside one transaction-aware function used by both the admin and the customer. Another customer's order id behaves exactly like a missing one, and the function is unit-tested with a fake transaction.
- **Order history:** every successful status change creates an append-only `OrderEvent` in the same transaction as the change and the stock restore, so rejected or conflicting changes leave no record and a repeated cancel cannot create duplicates. The actor's id is stored and the email is resolved when the history is read.
- **Keyset pagination for orders:** the admin orders list pages through a cursor made of the last row's creation time and id, so new orders do not shift later pages and the cost does not grow with the page number. The cursor comes from the URL, so it is validated, and an invalid one falls back to the first page. The product catalog is not paginated because it was measured at 14 products.
- **Lock before check:** On Neo4j 5.26 (the CI image) a conditional update was observed acting on a stale read after waiting for a lock, a lost update. The same concurrency tests did not fail in 50 runs against a newer AuraDB release, with or without the lock, so a pass there proves nothing. Stock deduction, order status changes and the product version check take the node's write lock first and only then evaluate their condition. The concurrency end-to-end tests run against Neo4j in CI, five times each.
- **Accessible dialog:** the quick-view modal is a labelled `role="dialog"` that moves focus in, keeps Tab inside, locks page scroll and returns focus to the card that opened it. The navigation logic is a pure function with unit tests, and Playwright checks the focus behavior and runs axe on the dialog. Automated checks cover only part of accessibility, so keyboard behavior is also tested by hand.
- **CSRF defense in depth:** the session cookie is `SameSite=Lax`, Server Actions are checked by Next.js, and the state-changing route handlers reject requests whose `Origin` does not match the host. Requests without an `Origin` header (non-browser clients) are allowed because they do not carry a victim's cookies.
- **Validation at the boundary:** form fields and JSON bodies are parsed with Zod schemas that return typed data or a message, drop unknown keys and normalize emails. Passwords are limited to the 72 bytes bcrypt uses, counted in bytes, and are never trimmed. The product form was refactored under its existing unit tests, which passed unchanged.
- **Transactional outbox:** a status change writes its outbox message in the same statement as the change and the audit event, so a rejected or conflicting change leaves no message and a double cancel yields exactly one. Delivery claims messages with a lease (taking the write lock first), retries with exponential backoff and jitter, fails unrecoverable messages at once, and is at-least-once, so the provider receives a stable idempotency key. The worker runs only where `OUTBOX_DELIVERY=on`.
- **Atomic rate limiting:** login and signup reserve an attempt with a single locked increment before the password is checked, so parallel requests cannot all pass a separate check. An end-to-end test fires 20 concurrent attempts at a limit of 5 and expects exactly 5 to be allowed. The login limiter now counts attempts, not only failures, and a successful login resets the email counter.


## Known limitations and next steps

- There is no payment provider: an admin confirms payment manually, and customers can cancel an order only while it is pending.
- Order history is visible to admins only, and events are append-only by convention, not tamper-proof.
- Order lists (admin and customer) are paginated with a keyset cursor shared through one helper; the product catalog is not, because it was measured at 14 products.
- The CSP allows `'unsafe-inline'` scripts, so it does not protect against injected inline XSS; a strict policy would require dynamic rendering.
- Idempotency covers retries of the same attempt, not two tabs that generate different keys. Stock is deducted at checkout, so carts do not reserve items.
- The locking technique is verified on Neo4j; CognoDB's isolation level is not documented here, so its behavior was only observed.
- The login limiter uses a fixed window and trusts `x-forwarded-for`, so the per-IP limit can be bypassed.
- Categories and related products are managed with Cypher, not from the UI.
- The Origin check trusts the `Origin` and `x-forwarded-host` headers as provided by the platform proxy; behind a different proxy this needs review.
- Emails are not sent: the mailer logs the send without the address. On Vercel's free plan the scheduled sweep runs once a day, so retries of failed messages can take up to a day; delivery on the first attempt happens right after the commit. Sent messages are never purged.