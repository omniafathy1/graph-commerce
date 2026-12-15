/** Origin comes from the browser, so trust it only after comparing it against the host */
export function isSameOrigin(
  origin: string | null,
  host: string | null
): boolean {
  // Non-browser clients do not automatically send a victim's cookies, so allow a missing Origin
  if (!origin) return true;
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    // "null" (sandbox) or malformed value
    return false;
  }
}

/** Vercel sets x-forwarded-host; locally we fall back to host */
export function isSameOriginRequest(headers: Headers): boolean {
  return isSameOrigin(
    headers.get("origin"),
    headers.get("x-forwarded-host") ?? headers.get("host")
  );
}