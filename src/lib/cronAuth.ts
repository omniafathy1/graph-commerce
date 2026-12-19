import { timingSafeEqual } from "node:crypto";

/** Checks `Authorization: Bearer <secret>`. With no secret configured nothing is authorized. */
export function isAuthorizedCron(
  authorization: string | null,
  secret: string | undefined
): boolean {
  if (!secret) return false;
  if (!authorization?.startsWith("Bearer ")) return false;

  const given = Buffer.from(authorization.slice("Bearer ".length));
  const expected = Buffer.from(secret);
  // timingSafeEqual throws on different lengths, and a plain === leaks timing
  return given.length === expected.length && timingSafeEqual(given, expected);
}