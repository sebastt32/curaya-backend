import { FileUrlSigner } from './file-url-signer.js';

describe('FileUrlSigner', () => {
  const signer = new FileUrlSigner('s'.repeat(32));
  const now = new Date('2026-12-01T10:00:00Z');

  it('round-trips the key before expiry', () => {
    const token = signer.sign(
      'credentials/p1/a.pdf',
      new Date(now.getTime() + 300_000),
    );
    expect(signer.verify(token, now)).toBe('credentials/p1/a.pdf');
  });

  it('rejects expired tokens', () => {
    const token = signer.sign('k', new Date(now.getTime() - 1));
    expect(signer.verify(token, now)).toBeNull();
  });

  it('rejects tampered tokens and tokens signed with another secret', () => {
    const token = signer.sign('k', new Date(now.getTime() + 1000));
    const [payload, mac] = token.split('.');
    const forged = Buffer.from(
      JSON.stringify({ k: 'other', e: 9_999_999_999_999 }),
    ).toString('base64url');
    expect(signer.verify(`${forged}.${mac}`, now)).toBeNull();
    expect(new FileUrlSigner('x'.repeat(32)).verify(token, now)).toBeNull();
    expect(signer.verify(`${payload}`, now)).toBeNull();
    expect(signer.verify('garbage.garbage', now)).toBeNull();
  });
});
