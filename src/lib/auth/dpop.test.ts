// Spec: ancilebackend/.ai-context/specs/dpop-session-security.spec.md — "DPoP"

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createDpopProof,
  dpopHtu,
  dpopSupported,
  rememberDpopNonce,
  resetDpopStateForTests,
} from './dpop';

function decodePart(part: string): Record<string, unknown> {
  const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as Record<
    string,
    unknown
  >;
}

function fromBase64Url(part: string): Uint8Array<ArrayBuffer> {
  const binary = atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function sha256Base64Url(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('DPoP proofs (RFC 9449)', () => {
  beforeEach(() => {
    resetDpopStateForTests();
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
  });

  afterEach(() => vi.restoreAllMocks());

  it('is only available in a secure context with Web Crypto (not on the plain-HTTP dev server)', () => {
    expect(dpopSupported()).toBe(true);
    Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true });
    expect(dpopSupported()).toBe(false);
  });

  it('signs a dpop+jwt ES256 proof with jti/htm/htu/iat/ath, verifiable with the embedded public key', async () => {
    const proof = await createDpopProof({
      method: 'get',
      url: 'https://uat.bm-api.example.com/api/v1/form-templates?page=2#top',
      accessToken: 'the.access.token',
    });

    const [headerPart, payloadPart, signaturePart] = proof.split('.') as [string, string, string];
    const header = decodePart(headerPart);
    const payload = decodePart(payloadPart);
    expect(header).toMatchObject({ typ: 'dpop+jwt', alg: 'ES256' });
    expect(Object.keys(header.jwk as object).sort()).toEqual(['crv', 'kty', 'x', 'y']); // no private `d`
    expect(payload).toMatchObject({
      htm: 'GET',
      htu: 'https://uat.bm-api.example.com/api/v1/form-templates', // no query, no fragment
      ath: await sha256Base64Url('the.access.token'),
    });
    expect(typeof payload.jti).toBe('string');
    expect(Math.abs((payload.iat as number) - Date.now() / 1000)).toBeLessThan(5);

    const publicKey = await crypto.subtle.importKey(
      'jwk',
      header.jwk as JsonWebKey,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      fromBase64Url(signaturePart),
      new TextEncoder().encode(`${headerPart}.${payloadPart}`),
    );
    expect(valid).toBe(true);
  });

  it('generates the key pair non-extractable and reuses it for every proof', async () => {
    const generate = vi.spyOn(crypto.subtle, 'generateKey');

    const first = await createDpopProof({ method: 'GET', url: 'https://api.example.com/a' });
    const second = await createDpopProof({ method: 'POST', url: 'https://api.example.com/b' });

    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0]?.[1]).toBe(false); // extractable: false
    const pair = (await generate.mock.results[0]?.value) as CryptoKeyPair;
    expect(pair.privateKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('jwk', pair.privateKey)).rejects.toThrow();
    expect(decodePart(first.split('.')[0]!).jwk).toEqual(decodePart(second.split('.')[0]!).jwk);
    expect(decodePart(first.split('.')[1]!).jti).not.toBe(decodePart(second.split('.')[1]!).jti);
  });

  it('puts the latest server nonce into proofs', async () => {
    rememberDpopNonce(new Headers({ 'DPoP-Nonce': 'server-nonce-1' }));

    const proof = await createDpopProof({ method: 'GET', url: 'https://api.example.com/a' });

    expect(decodePart(proof.split('.')[1]!).nonce).toBe('server-nonce-1');
  });

  it('resolves a relative URL against the page for htu', () => {
    expect(dpopHtu('/api/v1/auth/refresh?x=1')).toBe(`${window.location.origin}/api/v1/auth/refresh`);
  });
});
