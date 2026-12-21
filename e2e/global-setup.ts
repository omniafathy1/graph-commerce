import { cleanup } from "./db";

// Removes leftovers from an interrupted earlier run so the suite starts from a known state
export default async function globalSetup() {
  await cleanup();
}