# Architecture

How Graph Commerce is organized and why. Each decision record states the context, the choice, what was rejected and the cost that came with it.

## System overview

```mermaid
flowchart LR
  B["Browser<br/>React Query, Zustand"] --> P["proxy.ts<br/>verifies the JWT signature"]
  P --> S["Server Components<br/>catalog, orders, admin"]
  P --> R["Route Handlers<br/>cart, checkout, health"]
  P --> A["Server Actions<br/>auth, account, admin"]
  S --> L["lib/auth.ts<br/>session check"]
  R --> L
  A --> L
  S -->|cached reads| C["use cache<br/>tags: products, stats"]
  C --> D["lib/db.ts<br/>runQuery, runInTransaction"]
  S -->|live reads| D
  R --> D
  A --> D
  L --> D
  D --> G[("CognoDB<br/>graph")]
```

## Data model

```mermaid
flowchart LR
  Customer -->|HAS_IN_CART| Product
  Customer -->|PLACED| Order
  Order -->|CONTAINS| Product
  Product -->|BELONGS_TO| Category
  Product -->|RELATED_TO| Product
  Customer -->|HAS_SESSION| Session
  Order -->|HAS_EVENT| OrderEvent
```

## Decision records

1. [Use a graph database](#adr-001-use-a-graph-database)
2. [Server-side sessions instead of a long-lived stateless JWT](#adr-002-server-side-sessions-instead-of-a-long-lived-stateless-jwt)
3. [Cache Components and what they cost](#adr-003-cache-components-and-what-they-cost)
4. [Transactions, idempotency and conditional writes](#adr-004-transactions-idempotency-and-conditional-writes)
5. [End-to-end tests on a real database, CI without secrets](#adr-005-end-to-end-tests-on-a-real-database-ci-without-secrets)

---

## ADR-001: Use a graph database

**Status:** Accepted

**Context.** The domain is relationship-heavy: related products, per-customer carts and orders, and sales analytics that follow customer, order, product and category.

**Decision.** Model it as a graph in CognoDB, accessed with `neo4j-driver` over Bolt and queried with Cypher.

**Alternatives considered.**
- PostgreSQL: mature tooling, ORMs and migrations.
- MongoDB: products fit documents, but order analytics need lookups across collections.

**Consequences.**
- (+) Related products, top sellers and revenue per category are short traversals instead of multi-table joins.
- (+) Uniqueness rules (email, idempotency keys, session ids) are constraints on nodes.
- (-) No ORM or migration tool: queries are handwritten and constraints are created manually (documented in the README).
- (-) CognoDB speaks Bolt and Cypher but is not fully Neo4j-compatible. `epochMillis` is unsupported, so timestamps are stored as numbers from `timestamp()`, and `PROFILE` returns no plan details, so slow queries are logged by the application instead.
- (-) For a catalog this size a relational database would also have worked. The graph was chosen for fit and to learn it, not out of necessity.
- (-) The technique is specific to Neo4j-style databases and was found by running the end-to-end suite against Neo4j in CI; it is harmless but possibly unnecessary on CognoDB.

## ADR-002: Server-side sessions instead of a long-lived stateless JWT

**Status:** Accepted

**Context.** A signed JWT is valid until it expires. The first design used a 7-day token, so a copied token could not be revoked and logout only deleted the cookie.

**Decision.** Every login creates a `Session` node linked from the customer, and the JWT carries its id (`sid`). `getCurrentUser` verifies the signature, then checks that the session exists and has not expired, once per request (`React.cache`). Logout deletes the session. An account page lists a customer's sessions and ends them, and ending one by id is scoped to the signed-in customer to prevent IDOR. The admin role is read from the database, never from the token.

**Alternatives considered.**
- Stateless JWT only: rejected, no revocation.
- Short-lived access token plus rotating refresh token: deferred. Refreshing has to happen in the proxy or a Route Handler because Server Components cannot set cookies, and the proxy should stay a cheap gate that does not touch the database.

**Consequences.**
- (+) A copied token stops working immediately after logout, and an end-to-end test proves it.
- (+) "Log out other devices" is possible.
- (-) One extra database read per authenticated request, deduplicated within a request.
- (-) If the session lookup fails the user is treated as signed out (fail closed). The login rate limiter does the opposite and fails open, because it is an extra layer, not the gate.
- (-) `proxy.ts` only verifies the signature, so a revoked session can still pass the proxy. The server-side check catches it.

## ADR-003: Cache Components and what they cost

**Status:** Accepted

**Context.** Catalog and statistics are the same for everyone and change rarely. Carts, orders and the current user differ per request.

**Decision.** Enable `cacheComponents`. Public reads use `use cache` with `cacheLife` and tags (`products`, `product-<id>`, `stats`). Admin Server Actions call `updateTag` so the admin sees a change immediately. Checkout calls `revalidateTag(tag, 'max')` for statistics, because stale-while-revalidate is acceptable there. Per-user data, authentication and the admin edit form are never cached, and authorization checks stay outside cached functions. Layouts read cookies inside `Suspense` and call `connection()`.

**Alternatives considered.**
- No caching: every visit reads the database.
- Path-based revalidation: tags invalidate the data wherever it is used, paths invalidate one page at a time.

**Consequences.**
- (+) Faster repeat visits and fewer database reads.
- (-) Partial prerendering is incompatible with nonce-based CSP, so the CSP keeps `'unsafe-inline'` for scripts. Next.js hash-based SRI is still experimental. This is listed as a known limitation.
- (-) Layouts need `connection()` and `Suspense` to avoid prerender errors. This surfaced when upgrading Next.js.
- (-) The cache lives in memory and may not persist across serverless invocations, so correctness relies on tags and lifetimes, not on the cache being warm.

## ADR-004: Transactions, idempotency and conditional writes

**Status:** Accepted

**Context.** Checkout touches several records, users double-submit and retry, concurrent buyers compete for stock, and two admins can edit the same product.

**Decision.**
- Checkout runs in one managed transaction: check the cart, deduct stock, create the order and its lines, empty the cart. Side effects such as cache revalidation run after the commit because the work function can be retried.
- Stock is deducted with a conditional update (`stock IS NULL OR stock >= quantity`) in a stable id order. A missing `stock` means untracked.
- Each purchase attempt carries an `Idempotency-Key`, scoped to the customer and stored on the order under a unique constraint. A replay returns the existing order.
- Product creation uses the same idea (`MERGE` on the key). Hiding or showing a product sends the desired state instead of toggling. Product edits use optimistic locking with a `version`.
- Under read committed a conditional update is not enough: its filter runs before the write lock is taken, so a transaction that waited acts on a stale read. Stock deduction, status changes and the version check therefore lock the node first with a dummy property write that is removed again.

**Alternatives considered.**
- Disabling the button: does not survive a refresh or a retry.
- Checking stock in application code before writing: has a check-then-act race.

**Consequences.**
- (+) The race is covered by a test: two buyers competing for the last items end with one success and one conflict, and stock never goes negative.
- (-) Idempotency covers retries of the same attempt, not two tabs that generate different keys.
- (-) Stock is deducted at checkout, so items in a cart are not reserved.
- (-) An admin who loses an optimistic-locking race has to reload and redo the edit.
- (-) On Neo4j 5.26 (the CI image) a conditional update acted on a stale read after waiting for a lock, a lost update: removing the lock made the oversell test fail on its first run in CI. The same tests did not fail in 50 runs against a newer AuraDB release, with or without the lock, so a pass there proves nothing.

## ADR-005: End-to-end tests on a real database, CI on a throwaway one

**Status:** Accepted

**Context.** The production database is shared with real data and the repository is public, so credentials must not leak and tests must not touch real records.

**Decision.** Pure logic lives in side-effect-free modules covered by Vitest. Playwright drives the real app. Locally it runs against the configured CognoDB, seeding its own data with an `e2e-` prefix and deleting only data that matches it. In GitHub Actions it runs against a Neo4j service container with an ephemeral password, after `npm run db:init` creates the schema with idempotent `IF NOT EXISTS` statements. CI also runs lint, unit tests and a build with placeholder environment variables.

**Alternatives considered.**
- Mocking the database: fast, but would not prove transaction and constraint behavior.
- A separate paid test instance of CognoDB: better isolation, but paid.
- Running end-to-end tests in CI against the real database with secrets: risky on a public repository.

**Consequences.**
- (+) Concurrency claims are demonstrated by code, on every push, with no secrets.
- (+) The schema is code, so a fresh database is one command away.
- (-) Neo4j is not CognoDB. Known differences include `epochMillis` and `PROFILE`, so a green CI run does not prove identical behavior on CognoDB, and the local run stays the reference.
- (-) CI serves a production build over plain HTTP on localhost, so TLS-specific behavior such as HSTS is not covered.
- (-) Local runs write to the shared database, so cleanup is prefix-based and must stay narrow.

## ADR-006: Record order status changes as append-only events

**Status:** Accepted

**Context.** An order stores only its current status, so once it changes there is no record of who changed it or when, and a disputed cancellation cannot be reconstructed.

**Decision.** Every successful status change creates an `OrderEvent` linked to the order, in the same transaction as the change and the stock restore. The event stores the previous and new status, the actor role, the actor id and a timestamp. Events are only created, never updated. The actor's email is resolved when the history is read instead of being copied into the event.

**Alternatives considered.**
- Keep only the current status: simplest, but no history.
- Event sourcing, rebuilding state from events: more than this app needs.
- Copy the actor's email into each event: readable, but duplicates personal data and goes stale.

**Consequences.**
- (+) The change, the stock restore and the audit record commit or roll back together.
- (+) A repeated cancel is rejected before any write, so there are no duplicate events.
- (-) Append-only by convention, not by enforcement: an audit aid, not a tamper-proof ledger.
- (-) Order creation is not an event, so the history starts from the order's creation time.
- (-) Admin-only for now.

## ADR-007: Deliver notifications through a transactional outbox

**Status:** Accepted

**Context.** A status change must notify the customer. Sending inside the transaction can notify about a change that is rolled back or retried, and sending after the commit loses the notification if the send fails.

**Decision.** Write an `OutboxMessage` in the same statement as the status change and the audit event. A worker claims due messages with a lease, taking the write lock first, delivers them through a mailer interface, and records the outcome: retry with exponential backoff and jitter, fail permanently for unrecoverable messages, give up after five attempts. It runs right after the commit and from a scheduled sweep protected by a secret, and only where explicitly enabled.

**Alternatives considered.**
- Send inside the transaction: not atomic with the database, and a retried transaction sends twice.
- Send after the commit with no record: a failed send is lost.
- A managed queue: not evaluated here.

**Consequences.**
- (+) No notification for a change that did not happen, and none lost when a send fails.
- (+) Concurrent workers never claim the same message, covered by an end-to-end test.
- (-) At-least-once: the same message can be delivered twice, so the provider needs an idempotency key.
- (-) On the free plan the scheduled sweep runs daily, so retries can be delayed by up to a day.
- (-) Sent messages accumulate until a retention job exists.
- (-) The mailer is a console implementation, so no real email is sent.