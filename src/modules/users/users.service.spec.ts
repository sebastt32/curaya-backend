import { AppError } from '../../shared/errors/app-error.js';
import { UsersService } from './users.service.js';

const record = {
  id: 'u1',
  email: 'ana@example.com',
  role: 'professional' as const,
  firstName: 'Ana',
  lastName: 'Gómez',
  phoneWhatsapp: '+573001234567',
  whatsappOptIn: true,
  isActive: true,
  professional: { id: 'p1' },
};

function setup() {
  const prisma = { user: { findUnique: vi.fn(), update: vi.fn() } };
  const audit = { record: vi.fn() };
  return {
    service: new UsersService(prisma as any, audit as any),
    prisma,
    audit,
  };
}

describe('UsersService', () => {
  it('returns the contract User including professionalId', async () => {
    const { service, prisma } = setup();
    prisma.user.findUnique.mockResolvedValue(record);
    await expect(service.getMe('u1')).resolves.toEqual({
      id: 'u1',
      email: 'ana@example.com',
      role: 'professional',
      firstName: 'Ana',
      lastName: 'Gómez',
      phoneWhatsapp: '+573001234567',
      whatsappOptIn: true,
      professionalId: 'p1',
    });
  });

  it('fails with UNAUTHORIZED when the token user no longer exists', async () => {
    const { service, prisma } = setup();
    prisma.user.findUnique.mockResolvedValue(null);
    const error = await service.getMe('gone').catch((e: AppError) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe('UNAUTHORIZED');
  });

  it('updates only the provided fields and audits the field names (not values)', async () => {
    const { service, prisma, audit } = setup();
    prisma.user.update.mockResolvedValue({
      ...record,
      firstName: 'Anita',
      phoneWhatsapp: null,
    });

    const user = await service.updateMe(
      'u1',
      { firstName: 'Anita', phoneWhatsapp: null },
      '1.2.3.4',
    );

    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'u1' },
        data: { firstName: 'Anita', phoneWhatsapp: null },
      }),
    );
    expect(user.firstName).toBe('Anita');
    expect(audit.record).toHaveBeenCalledWith({
      action: 'user.profile_update',
      entity: 'user',
      entityId: 'u1',
      userId: 'u1',
      ip: '1.2.3.4',
      metadata: { fields: ['firstName', 'phoneWhatsapp'] },
    });
  });

  it('stores the Expo push token', async () => {
    const { service, prisma } = setup();
    prisma.user.update.mockResolvedValue(record);
    await service.setPushToken('u1', 'ExponentPushToken[abc]');
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { expoPushToken: 'ExponentPushToken[abc]' },
    });
  });
});
