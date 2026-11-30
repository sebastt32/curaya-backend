import { ReminderDeliveryService } from './reminder-delivery.service.js';

const NOW = new Date('2026-12-06T13:00:00Z');
const START = new Date('2026-12-07T13:00:00Z');

const reminder = (
  overrides: Record<string, unknown> = {},
  booking: Record<string, unknown> = {},
) => ({
  id: 'r1',
  type: 'h24',
  scheduledFor: new Date('2026-12-06T13:00:00Z'),
  status: 'pending',
  attempts: 0,
  booking: {
    id: 'b1',
    status: 'scheduled',
    startAt: START,
    service: { title: 'Consulta' },
    professional: { user: { firstName: 'Pedro', lastName: 'Pérez' } },
    client: {
      id: 'c1',
      firstName: 'Carla',
      phoneWhatsapp: '+573001234567',
      whatsappOptIn: true,
      expoPushToken: 'tok',
      isActive: true,
    },
    ...booking,
  },
  ...overrides,
});

function setup(found: unknown = reminder()) {
  const prisma = {
    reminder: { findUnique: vi.fn().mockResolvedValue(found), update: vi.fn() },
  };
  const whatsapp = { sendTemplate: vi.fn().mockResolvedValue('wamid.1') };
  const push = { send: vi.fn().mockResolvedValue(undefined) };
  const clock = { now: () => NOW };
  return {
    service: new ReminderDeliveryService(
      prisma as any,
      whatsapp as any,
      push as any,
      clock,
    ),
    prisma,
    whatsapp,
    push,
  };
}

describe('ReminderDeliveryService.deliver', () => {
  it('sends WhatsApp (opt-in + phone) and push, then marks the reminder sent', async () => {
    const { service, prisma, whatsapp, push } = setup();
    await expect(service.deliver('r1', 1, 3)).resolves.toBe('sent');
    expect(whatsapp.sendTemplate).toHaveBeenCalledWith({
      to: '+573001234567',
      parameters: [
        'Carla',
        'Consulta',
        'Pedro Pérez',
        'lunes 7 de diciembre, 8:00 a. m.',
      ],
    });
    expect(push.send).toHaveBeenCalledWith(
      'tok',
      expect.objectContaining({
        data: { bookingId: 'b1', url: '/bookings/b1' },
      }),
    );
    expect(prisma.reminder.update).toHaveBeenCalledWith({
      where: { id: 'r1' },
      data: {
        status: 'sent',
        attempts: 1,
        sentAt: NOW,
        whatsappMessageId: 'wamid.1',
        errorMessage: null,
      },
    });
  });

  it('does not use WhatsApp without opt-in or phone', async () => {
    const { service, whatsapp, push } = setup(
      reminder(
        {},
        {
          client: {
            id: 'c1',
            firstName: 'Carla',
            phoneWhatsapp: '+573001234567',
            whatsappOptIn: false,
            expoPushToken: 'tok',
            isActive: true,
          },
        },
      ),
    );
    await service.deliver('r1', 1, 3);
    expect(whatsapp.sendTemplate).not.toHaveBeenCalled();
    expect(push.send).toHaveBeenCalled();
  });

  it('skips when the booking was cancelled', async () => {
    const { service, prisma, whatsapp } = setup(
      reminder({}, { status: 'cancelled' }),
    );
    await expect(service.deliver('r1', 1, 3)).resolves.toBe('skipped');
    expect(whatsapp.sendTemplate).not.toHaveBeenCalled();
    expect(prisma.reminder.update).toHaveBeenCalledWith({
      where: { id: 'r1' },
      data: { status: 'skipped' },
    });
  });

  it('skips when startAt changed since the reminder was planned', async () => {
    const { service } = setup(
      reminder({}, { startAt: new Date('2026-12-08T13:00:00Z') }),
    );
    await expect(service.deliver('r1', 1, 3)).resolves.toBe('skipped');
  });

  it('skips a late reminder whose appointment already started (e.g. after a Redis outage)', async () => {
    const { service } = setup(
      reminder(
        { type: 'h2', scheduledFor: new Date('2026-12-06T11:00:00Z') },
        { startAt: new Date('2026-12-06T13:00:00Z') },
      ),
    );
    await expect(service.deliver('r1', 1, 3)).resolves.toBe('skipped');
  });

  it('does nothing for reminders that are no longer pending or missing', async () => {
    const { service, prisma } = setup(reminder({ status: 'sent' }));
    await expect(service.deliver('r1', 1, 3)).resolves.toBe('noop');
    prisma.reminder.findUnique.mockResolvedValue(null);
    await expect(service.deliver('r1', 1, 3)).resolves.toBe('noop');
    expect(prisma.reminder.update).not.toHaveBeenCalled();
  });

  it('records the attempt and rethrows so the queue retries; the last attempt marks it failed', async () => {
    const { service, prisma, whatsapp } = setup();
    whatsapp.sendTemplate.mockRejectedValue(
      new Error('WhatsApp send failed with status 500'),
    );
    await expect(service.deliver('r1', 1, 3)).rejects.toThrow('500');
    expect(prisma.reminder.update).toHaveBeenLastCalledWith({
      where: { id: 'r1' },
      data: {
        attempts: 1,
        errorMessage: 'WhatsApp send failed with status 500',
      },
    });
    await expect(service.deliver('r1', 3, 3)).rejects.toThrow();
    expect(prisma.reminder.update).toHaveBeenLastCalledWith({
      where: { id: 'r1' },
      data: {
        attempts: 3,
        errorMessage: 'WhatsApp send failed with status 500',
        status: 'failed',
      },
    });
  });
});
