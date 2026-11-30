// utils/safeUrl.js
// Validates URLs before they are rendered as clickable hrefs in the app.
// Blocks dangerous protocols (javascript:, data:, vbscript:, file:, etc.)
// and optionally rejects known malicious domains.

const ALLOWED_PROTOCOLS = ["https:", "http:"];

// Domains that should never be linked (phishing, malware, etc.).
// Add to this list as threats are identified.
const BLOCKED_DOMAINS = new Set([
  // example: "evil.example.com",
]);

const DANGEROUS_PROTOCOL_REGEX = /^(javascript|vbscript|data|file|ftp|ws|wss|mailto|tel):/i;

export function safeUrl(url) {
  if (url == null) return null;
  const input = String(url).trim();
  if (!input) return null;

  // Reject dangerous protocols outright.
  if (DANGEROUS_PROTOCOL_REGEX.test(input)) return null;

  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return null;
  }

  // Only allow http/https.
  if (!ALLOWED_PROTOCOLS.includes(parsed.protocol.toLowerCase())) return null;

  // Reject blocked domains.
  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_DOMAINS.has(host)) return null;
  // Also block subdomains of blocked domains.
  for (const blocked of BLOCKED_DOMAINS) {
    if (host === blocked || host.endsWith(`.${blocked}`)) return null;
  }

  return input;
}

export function isSafeUrl(url) {
  return safeUrl(url) !== null;
}
