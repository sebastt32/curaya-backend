/**
 * Private object storage for credential files. Files are never public: they
 * are only reachable through short-lived signed URLs handed to admins.
 */
export abstract class FileStorage {
  abstract put(
    key: string,
    content: Buffer,
    contentType: string,
  ): Promise<void>;
  abstract signedUrl(key: string, expiresInSeconds: number): Promise<string>;
  abstract remove(key: string): Promise<void>;
}
