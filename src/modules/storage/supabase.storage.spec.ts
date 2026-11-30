import { SupabaseStorage } from './supabase.storage.js';

describe('SupabaseStorage', () => {
  const fetchMock = vi.fn();
  const storage = new SupabaseStorage(
    'https://abc.supabase.co/',
    'service-key',
    'credentials',
    fetchMock as any,
  );

  beforeEach(() => fetchMock.mockReset());

  it('uploads to the private bucket with the service role key', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    await storage.put(
      'credentials/p1/a.pdf',
      Buffer.from('%PDF'),
      'application/pdf',
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://abc.supabase.co/storage/v1/object/credentials/credentials/p1/a.pdf',
    );
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer service-key',
      'Content-Type': 'application/pdf',
      'x-upsert': 'false',
    });
  });

  it('creates a signed URL that expires in the requested seconds', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ signedURL: '/object/sign/credentials/k.pdf?token=t' }),
        { status: 200 },
      ),
    );
    const url = await storage.signedUrl('k.pdf', 300);
    expect(url).toBe(
      'https://abc.supabase.co/storage/v1/object/sign/credentials/k.pdf?token=t',
    );
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({ expiresIn: 300 });
  });

  it('throws without leaking the key when Supabase answers an error', async () => {
    fetchMock.mockResolvedValue(new Response('nope', { status: 403 }));
    const error = await storage
      .put('k', Buffer.from('x'), 'image/png')
      .catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain('service-key');
  });

  it('removes objects by prefix', async () => {
    fetchMock.mockResolvedValue(new Response('[]', { status: 200 }));
    await storage.remove('credentials/p1/a.pdf');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://abc.supabase.co/storage/v1/object/credentials');
    expect(init.method).toBe('DELETE');
    expect(JSON.parse(init.body)).toEqual({
      prefixes: ['credentials/p1/a.pdf'],
    });
  });
});
