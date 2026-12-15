export function describeUserAgent(ua: string | null | undefined): string {
  if (!ua) return "جهاز غير معروف";

  // Edge and Opera include "Chrome", and Chrome includes "Safari", so check in this order
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
    ? "Opera"
    : /Firefox\//.test(ua)
    ? "Firefox"
    : /Chrome\//.test(ua)
    ? "Chrome"
    : /Safari\//.test(ua)
    ? "Safari"
    : "متصفح";

  // Check mobile platforms first: iPhone includes "Mac OS X" and Android includes "Linux"
  const os = /iPhone|iPad/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
    ? "Android"
    : /Windows/.test(ua)
    ? "Windows"
    : /Mac OS X/.test(ua)
    ? "macOS"
    : /Linux/.test(ua)
    ? "Linux"
    : "نظام غير معروف";

  return `${browser} على ${os}`;
}