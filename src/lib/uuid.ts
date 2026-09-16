// crypto.randomUUID only exists in a secure context (HTTPS, or localhost).
// The app is reachable in production over plain HTTP via a bare IP address,
// which the browser does not treat as secure, so crypto.randomUUID is
// undefined there — calling it throws "crypto.randomUUID is not a function".
// Falls back to crypto.getRandomValues (available without a secure context)
// to assemble a random v4 UUID by hand.
export function generateId(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
