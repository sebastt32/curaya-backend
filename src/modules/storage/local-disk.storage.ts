import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Clock } from '../../shared/time/clock.js';
import { FileStorage } from './file-storage.port.js';
import type { FileUrlSigner } from './file-url-signer.js';

/** Development/test adapter: files on local disk, signed URLs served by GET /files/:token. */
export class LocalDiskStorage extends FileStorage {
  private readonly root: string;

  constructor(
    root: string,
    private readonly publicBaseUrl: string,
    private readonly signer: FileUrlSigner,
    private readonly clock: Clock,
  ) {
    super();
    this.root = path.resolve(root);
  }

  async put(
    key: string,
    content: Buffer,
    _contentType?: string,
  ): Promise<void> {
    const target = this.resolve(key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content, { flag: 'wx' });
  }

  signedUrl(key: string, expiresInSeconds: number): Promise<string> {
    this.resolve(key);
    const expiresAt = new Date(
      this.clock.now().getTime() + expiresInSeconds * 1000,
    );
    const base = this.publicBaseUrl.replace(/\/+$/, '');
    return Promise.resolve(
      `${base}/api/v1/files/${this.signer.sign(key, expiresAt)}`,
    );
  }

  async remove(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }

  read(key: string): Promise<Buffer> {
    try {
      return readFile(this.resolve(key));
    } catch (error) {
      return Promise.reject(
        error instanceof Error ? error : new Error(String(error)),
      );
    }
  }

  private resolve(key: string): string {
    const target = path.resolve(this.root, key);
    if (!target.startsWith(this.root + path.sep))
      throw new Error('Invalid storage key');
    return target;
  }
}
