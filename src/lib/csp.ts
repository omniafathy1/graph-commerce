type CspOptions = {
  isDev: boolean;
  // Report-only mode ignores upgrade-insecure-requests
  enforce?: boolean;
};

export function buildCsp({ isDev, enforce = false }: CspOptions): string {
  const directives = [
    "default-src 'self'",
    // Next injects inline hydration scripts; Cache Components does not support nonces
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    // Next and inline style props on the statistics page require inline styles
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    // WebSocket connections are needed for development HMR only
    `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];

  if (enforce && !isDev) directives.push("upgrade-insecure-requests");

  return directives.join("; ");
}
