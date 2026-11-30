import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { FileUrlSigner } from './file-url-signer.js';
import { LocalDiskStorage } from './local-disk.storage.js';

describe('LocalDiskStorage', () => {
  let dir: string;
  const signer = new FileUrlSigner('s'.repeat(32));
  const clock = { now: () => new Date('2026-12-01T10:00:00Z') };

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'curaya-storage-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('stores, signs (served by GET /files/:token) and removes files', async () => {
    const storage = new LocalDiskStorage(dir, 'http://api.test', signer, clock);
    await storage.put(
      'credentials/p1/a.pdf',
      Buffer.from('%PDF-1'),
      'application/pdf',
    );
    expect(await readFile(path.join(dir, 'credentials/p1/a.pdf'), 'utf8')).toBe(
      '%PDF-1',
    );

    const url = await storage.signedUrl('credentials/p1/a.pdf', 300);
    expect(url).toMatch(/^http:\/\/api\.test\/api\/v1\/files\/[\w-]+\.[\w-]+$/);
    const token = url.split('/').pop()!;
    expect(signer.verify(token, clock.now())).toBe('credentials/p1/a.pdf');

    expect((await storage.read('credentials/p1/a.pdf')).toString()).toBe(
      '%PDF-1',
    );
    await storage.remove('credentials/p1/a.pdf');
    await expect(storage.read('credentials/p1/a.pdf')).rejects.toThrow();
  });

  it('refuses keys that escape the storage directory', async () => {
    const storage = new LocalDiskStorage(dir, 'http://api.test', signer, clock);
    await expect(
      storage.put('../evil.txt', Buffer.from('x'), 'text/plain'),
    ).rejects.toThrow();
    await expect(storage.read('../../etc/passwd')).rejects.toThrow();
  });
});
