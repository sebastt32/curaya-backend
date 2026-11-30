import { EXPO_PUSH_URL, ExpoPushSender } from './expo-push.sender.js';
import { PushEventNotifier } from './push-event-notifier.js';
import { bookingPushData, credentialPushData } from './push-data.js';
import { WhatsAppCloudSender } from './whatsapp-cloud.sender.js';

const ok = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200 });

describe('push data payloads', () => {
  it('routes bookings by bookingId (+url) and credentials by credentialId', () => {
    expect(bookingPushData('b1')).toEqual({
      bookingId: 'b1',
      url: '/bookings/b1',
    });
    expect(credentialPushData('c1')).toEqual({ credentialId: 'c1' });
  });
});

describe('ExpoPushSender', () => {
  it('posts title, body and the data object to the Expo push API', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({ data: { status: 'ok' } }));
    await new ExpoPushSender(true, 'expo-token', fetchMock).send(
      'ExponentPushToken[x]',
      {
        title: 'Nueva reserva',
        body: 'Carla reservó',
        data: bookingPushData('b1'),
      },
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(EXPO_PUSH_URL);
    expect(init.headers.Authorization).toBe('Bearer expo-token');
    expect(JSON.parse(init.body)).toEqual({
      to: 'ExponentPushToken[x]',
      title: 'Nueva reserva',
      body: 'Carla reservó',
      data: { bookingId: 'b1', url: '/bookings/b1' },
      sound: 'default',
    });
  });

  it('logs instead of sending when disabled', async () => {
    const fetchMock = vi.fn();
    await new ExpoPushSender(false, undefined, fetchMock).send('t', {
      title: 'x',
      body: 'y',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws when Expo rejects the ticket', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        ok({ data: { status: 'error', message: 'DeviceNotRegistered' } }),
      );
    await expect(
      new ExpoPushSender(true, undefined, fetchMock).send('t', {
        title: 'x',
        body: 'y',
      }),
    ).rejects.toThrow('DeviceNotRegistered');
  });
});

describe('WhatsAppCloudSender', () => {
  const config = {
    token: 'wa',
    phoneNumberId: '123',
    templateName: 'recordatorio_cita',
    language: 'es',
  };

  it('sends a template message and returns the message id', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(ok({ messages: [{ id: 'wamid.1' }] }));
    const id = await new WhatsAppCloudSender(config, fetchMock).sendTemplate({
      to: '+573001234567',
      parameters: ['Carla', 'mañana'],
    });
    expect(id).toBe('wamid.1');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v21.0/123/messages');
    expect(JSON.parse(init.body)).toEqual({
      messaging_product: 'whatsapp',
      to: '573001234567',
      type: 'template',
      template: {
        name: 'recordatorio_cita',
        language: { code: 'es' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: 'Carla' },
              { type: 'text', text: 'mañana' },
            ],
          },
        ],
      },
    });
  });

  it('logs instead of sending without credentials', async () => {
    const fetchMock = vi.fn();
    const sender = new WhatsAppCloudSender({ language: 'es' }, fetchMock);
    expect(sender.enabled).toBe(false);
    await expect(
      sender.sendTemplate({ to: '+573001234567', parameters: [] }),
    ).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws on API errors', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response('{}', { status: 400 }));
    await expect(
      new WhatsAppCloudSender(config, fetchMock).sendTemplate({
        to: '+57300',
        parameters: [],
      }),
    ).rejects.toThrow('400');
  });
});

describe('PushEventNotifier', () => {
  it('sends to the registered token and swallows delivery errors', async () => {
    const prisma = {
      user: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ expoPushToken: 'tok', isActive: true }),
      },
    };
    const push = { send: vi.fn().mockRejectedValue(new Error('boom')) };
    const notifier = new PushEventNotifier(prisma as any, push as any);
    await expect(
      notifier.notifyUser('u1', {
        title: 't',
        body: 'b',
        data: credentialPushData('c1'),
      }),
    ).resolves.toBeUndefined();
    expect(push.send).toHaveBeenCalledWith('tok', {
      title: 't',
      body: 'b',
      data: { credentialId: 'c1' },
    });
  });

  it('skips users without a push token', async () => {
    const prisma = {
      user: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ expoPushToken: null, isActive: true }),
      },
    };
    const push = { send: vi.fn() };
    await new PushEventNotifier(prisma as any, push as any).notifyUser('u1', {
      title: 't',
      body: 'b',
    });
    expect(push.send).not.toHaveBeenCalled();
  });
});
