/** Origin comes from the browser, so we can only trust it after comparing it against the host. */
export function isSameOrigin(
  origin: string | null,
  host: string | null
): boolean {
  // Missing Origin: non-browser client (does not ride on a victim's cookie)
  if (!origin) return true;
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    // "null" (sandbox) or malformed value
    return false;
  }
}

/** Vercel sets x-forwarded-host; locally we fall back to host. */
export function isSameOriginRequest(headers: Headers): boolean {
  return isSameOrigin(
    headers.get("origin"),
    headers.get("x-forwarded-host") ?? headers.get("host")
  );
}