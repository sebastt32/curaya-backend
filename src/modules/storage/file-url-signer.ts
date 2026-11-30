import { createHmac, timingSafeEqual } from 'node:crypto';

/** HMAC-SHA256 signed, expiring tokens for local-disk file URLs. */
export class FileUrlSigner {
  constructor(private readonly secret: string) {}

  sign(key: string, expiresAt: Date): string {
    const payload = Buffer.from(
      JSON.stringify({ k: key, e: expiresAt.getTime() }),
    ).toString('base64url');
    return `${payload}.${this.mac(payload)}`;
  }

  /** Returns the file key, or null when the token is invalid or expired. */
  verify(token: string, now: Date): string | null {
    const [payload, mac, extra] = token.split('.');
    if (!payload || !mac || extra !== undefined) return null;
    const expected = Buffer.from(this.mac(payload));
    const given = Buffer.from(mac);
    if (expected.length !== given.length || !timingSafeEqual(expected, given))
      return null;
    try {
      const { k, e } = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      ) as { k: unknown; e: unknown };
      if (typeof k !== 'string' || typeof e !== 'number' || e <= now.getTime())
        return null;
      return k;
    } catch {
      return null;
    }
  }

  private mac(payload: string): string {
    return createHmac('sha256', this.secret)
      .update(payload)
      .digest('base64url');
  }
}
