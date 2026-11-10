// The client login form never sends the email/password as plain text: both
// are encrypted with the backend's public key (RSA-OAEP, SHA-256) and sent
// base64. WebCrypto does it where the page is a secure context (HTTPS or
// localhost); a plain-HTTP deployment has no `crypto.subtle`, so node-forge
// does the same encryption there.

function pemToDer(pem: string): ArrayBuffer {
  const base64 = pem.replace(/-----(BEGIN|END) PUBLIC KEY-----/g, '').replace(/\s+/g, '');
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return bytes.buffer;
}

function toBase64(buffer: ArrayBuffer): string {
  let binary = '';
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Encrypts each value with the PEM public key; returns base64 ciphertexts in the same order. */
export async function encryptForLogin(publicKeyPem: string, values: string[]): Promise<string[]> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle !== undefined) {
    const key = await subtle.importKey(
      'spki',
      pemToDer(publicKeyPem),
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      false,
      ['encrypt'],
    );
    return Promise.all(
      values.map(async (value) =>
        toBase64(await subtle.encrypt({ name: 'RSA-OAEP' }, key, new TextEncoder().encode(value))),
      ),
    );
  }

  const forge = (await import('node-forge')).default;
  const key = forge.pki.publicKeyFromPem(publicKeyPem);
  return values.map((value) =>
    forge.util.encode64(
      key.encrypt(forge.util.encodeUtf8(value), 'RSA-OAEP', {
        md: forge.md.sha256.create(),
        mgf1: { md: forge.md.sha256.create() },
      }),
    ),
  );
}
