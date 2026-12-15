import neo4j, { Driver, ManagedTransaction } from "neo4j-driver";
import { logger } from "./logger";

let driver: Driver;

export function getDriver(): Driver {
  if (!driver) {
    driver = neo4j.driver(
      process.env.COGNO_URI!,
      neo4j.auth.basic(
        process.env.COGNO_USERNAME!,
        process.env.COGNO_PASSWORD!
      )
    );
  }
  return driver;
}
  const SLOW_QUERY_MS = 500;

//eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function runQuery(cypher: string, params: Record<string, any> = {}) {
  const session = getDriver().session();
  const started = performance.now();

  try {
    const result = await session.run(cypher, params);
    return result.records;
  } finally {
    await session.close();
    
    const ms = Math.round(performance.now() - started);
  if (ms > SLOW_QUERY_MS) {
    // Log only the first query line and omit parameters, which may contain password hashes
    logger.warn({ ms, query: cypher.trim().split("\n")[0] }, "slow query");
  }
  }
}

export async function runInTransaction<T>(work: (tx: ManagedTransaction) => Promise<T>) {
  const session = getDriver().session();
  try {
    return await session.executeWrite(work);
  } finally {
    await session.close();
  }
}

export { toNum } from "./toNum";