import { FileStorage } from './file-storage.port.js';

type FetchFn = typeof fetch;

/** Production adapter: Supabase Storage REST API on a private bucket. */
export class SupabaseStorage extends FileStorage {
  private readonly baseUrl: string;

  constructor(
    supabaseUrl: string,
    private readonly serviceRoleKey: string,
    private readonly bucket: string,
    private readonly fetchFn: FetchFn = fetch,
  ) {
    super();
    this.baseUrl = `${supabaseUrl.replace(/\/+$/, '')}/storage/v1`;
  }

  async put(key: string, content: Buffer, contentType: string): Promise<void> {
    await this.request(`/object/${this.bucket}/${this.encodeKey(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': contentType, 'x-upsert': 'false' },
      body: new Uint8Array(content),
    });
  }

  async signedUrl(key: string, expiresInSeconds: number): Promise<string> {
    const response = await this.request(
      `/object/sign/${this.bucket}/${this.encodeKey(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn: expiresInSeconds }),
      },
    );
    const { signedURL } = (await response.json()) as { signedURL?: string };
    if (!signedURL)
      throw new Error('Supabase Storage did not return a signed URL');
    return `${this.baseUrl}${signedURL}`;
  }

  async remove(key: string): Promise<void> {
    await this.request(`/object/${this.bucket}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: [key] }),
    });
  }

  private encodeKey(key: string): string {
    return key.split('/').map(encodeURIComponent).join('/');
  }

  private async request(
    path: string,
    init: { method: string; headers: Record<string, string>; body: BodyInit },
  ): Promise<Response> {
    const response = await this.fetchFn(`${this.baseUrl}${path}`, {
      method: init.method,
      body: init.body,
      headers: {
        ...init.headers,
        Authorization: `Bearer ${this.serviceRoleKey}`,
        apikey: this.serviceRoleKey,
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      throw new Error(
        `Supabase Storage request failed with status ${response.status}`,
      );
    }
    return response;
  }
}
