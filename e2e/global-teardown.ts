import { cleanup } from "./db";

// Runs once after all tests, also when some of them failed
export default async function globalTeardown() {
  await cleanup();
}