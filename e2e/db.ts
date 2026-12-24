import neo4j from "neo4j-driver";

function driver() {
  const uri = process.env.COGNO_URI;
  const user = process.env.COGNO_USERNAME;
  const pass = process.env.COGNO_PASSWORD;
  if (!uri || !user || !pass) {
    throw new Error("Missing COGNO_* variables. Check .env.local");
  }
  return neo4j.driver(uri, neo4j.auth.basic(user, pass));
}

export async function run<T = unknown>(
  cypher: string,
  params: Record<string, unknown> = {}
): Promise<T[]> {
  const d = driver();
  const session = d.session();
  try {
    const result = await session.run(cypher, params);
    return result.records.map((r) => r.toObject() as T);
  } finally {
    await session.close();
    await d.close();
  }
}

/** Create a test product with the given stock and return its ID */
export async function createTestProduct(stock: number | null): Promise<string> {
  const name = `E2E Product ${Date.now()}`;
  const rows = await run<{ id: string }>(
    `MATCH (c:Category) WITH c LIMIT 1
     CREATE (p:Product {name: $name, description: 'e2e', price: 100, active: true, stock: $stock})
     CREATE (p)-[:BELONGS_TO]->(c)
     RETURN elementId(p) AS id`,
    { name, stock }
  );
  return rows[0].id;
}

export async function getStock(productId: string): Promise<number | null> {
  const rows = await run<{ stock: unknown }>(
    `MATCH (p:Product) WHERE elementId(p) = $id RETURN p.stock AS stock`,
    { id: productId }
  );
  const s = rows[0]?.stock;
  if (s === null || s === undefined) return null;
  return neo4j.isInt(s) ? (s as { toNumber(): number }).toNumber() : Number(s);
}

/** Delete only test data identified by test email addresses and E2E product names */
export async function cleanup(): Promise<void> {
  // Events and outbox messages hang off the order: delete them first or they are left orphaned
  for (const rel of ["HAS_EVENT", "HAS_OUTBOX"]) {
    await run(
      `MATCH (c:Customer)-[:PLACED]->(o:Order)-[:${rel}]->(x)
       WHERE c.email STARTS WITH 'e2e-' AND c.email ENDS WITH '@test.local'
       DETACH DELETE x`
    );
  }
  await run(
    `MATCH (o:Order)<-[:PLACED]-(c:Customer)
     WHERE c.email STARTS WITH 'e2e-' AND c.email ENDS WITH '@test.local'
     DETACH DELETE o`
  );
    await run(
    `MATCH (c:Customer)-[:HAS_SESSION]->(s:Session)
     WHERE c.email STARTS WITH 'e2e-' AND c.email ENDS WITH '@test.local'
     DETACH DELETE s`
  );
  await run(
    `MATCH (c:Customer)
     WHERE c.email STARTS WITH 'e2e-' AND c.email ENDS WITH '@test.local'
     DETACH DELETE c`
  );
  await run(
    `MATCH (p:Product) WHERE p.name STARTS WITH 'E2E Product' DETACH DELETE p`
  );
  await run(
    `MATCH (a:LoginAttempt)
     WHERE a.key CONTAINS 'e2e-' AND a.key CONTAINS '@test.local'
     DETACH DELETE a`
  );
  await run(`MATCH (m:OutboxMessage {type: 'e2e_probe'}) DETACH DELETE m`);
  
    await resetLocalRateLimits();
}
/**
 * Clear signup counters only for local IP addresses. The database is shared with production,
 * so never delete counters for real IP addresses.
 */
/** Resets the counters of the local IP only: the database may hold real data. */
export async function resetLocalRateLimits(): Promise<void> {
  await run(
    `MATCH (a:LoginAttempt)
     WHERE a.key IN ['signup:ip:::1', 'signup:ip:127.0.0.1', 'signup:ip:unknown',
                     'login:ip:::1', 'login:ip:127.0.0.1', 'login:ip:unknown']
     DETACH DELETE a`
  );
}

export async function makeAdmin(email: string): Promise<void> {
  await run(`MATCH (c:Customer {email: $email}) SET c.role = 'admin'`, { email });
}

export async function markPendingOrdersPaid(email: string): Promise<void> {
  await run(
    `MATCH (c:Customer {email: $email})-[:PLACED]->(o:Order)
     WHERE coalesce(o.status, 'pending') = 'pending'
     SET o.status = 'paid'`,
    { email }
  );
}

export async function getOutboxMessages(orderId: string) {
  return run<{ type: string; status: string; payload: string }>(
    `MATCH (o:Order)-[:HAS_OUTBOX]->(m:OutboxMessage) WHERE elementId(o) = $orderId
     RETURN m.type AS type, m.status AS status, m.payload AS payload
     ORDER BY m.createdAt`,
    { orderId }
  );
}

const asNumber = (value: unknown): number =>
  neo4j.isInt(value) ? (value as { toNumber(): number }).toNumber() : Number(value);

/** Messages of an unknown type: the worker fails them permanently after one claim. */
export async function createProbeMessages(count: number): Promise<string[]> {
  const ids = Array.from({ length: count }, () => `e2e-probe-${crypto.randomUUID()}`);
  await run(
    `UNWIND $ids AS id
     CREATE (:OutboxMessage {id: id, type: 'e2e_probe', payload: '{}', status: 'pending',
                             attempts: 0, nextAttemptAt: timestamp() - 1000,
                             createdAt: timestamp()})`,
    { ids }
  );
  return ids;
}

export async function getProbeMessages(ids: string[]) {
  const rows = await run<{ id: string; status: string; attempts: unknown }>(
    `MATCH (m:OutboxMessage) WHERE m.id IN $ids
     RETURN m.id AS id, m.status AS status, m.attempts AS attempts`,
    { ids }
  );
  return rows.map((r) => ({ ...r, attempts: asNumber(r.attempts) }));
}