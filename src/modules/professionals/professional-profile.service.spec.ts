import { AppError } from '../../shared/errors/app-error.js';
import { ProfessionalProfileService } from './professional-profile.service.js';

const profile = {
  id: 'p1',
  userId: 'u1',
  specialty: { id: 3, name: 'Fisioterapia' },
  licenseNumber: 'RM-123',
  city: 'Bogotá',
  bio: null,
  photoUrl: null,
  isVerified: false,
};

function setup() {
  const prisma = {
    professional: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    specialty: {
      findUnique: vi.fn().mockResolvedValue({ id: 3, name: 'Fisioterapia' }),
    },
  };
  const audit = { record: vi.fn() };
  return {
    service: new ProfessionalProfileService(prisma as any, audit as any),
    prisma,
    audit,
  };
}

const codeOf = (p: Promise<unknown>) =>
  p.then(
    () => 'resolved',
    (e: AppError) => e.code,
  );

describe('ProfessionalProfileService', () => {
  it('creates the profile and returns the contract shape', async () => {
    const { service, prisma, audit } = setup();
    prisma.professional.findUnique.mockResolvedValue(null);
    prisma.professional.create.mockResolvedValue(profile);

    const result = await service.create('u1', {
      specialtyId: 3,
      licenseNumber: 'RM-123',
      city: 'Bogotá',
    });

    expect(result).toEqual({
      id: 'p1',
      specialty: { id: 3, name: 'Fisioterapia' },
      licenseNumber: 'RM-123',
      city: 'Bogotá',
      bio: null,
      photoUrl: null,
      isVerified: false,
    });
    expect(prisma.professional.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'u1',
          specialtyId: 3,
          bio: null,
        }),
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'professional.profile_create',
        entityId: 'p1',
      }),
    );
  });

  it('fails with PROFILE_EXISTS when the profile was already created', async () => {
    const { service, prisma } = setup();
    prisma.professional.findUnique.mockResolvedValue(profile);
    expect(
      await codeOf(
        service.create('u1', { specialtyId: 3, licenseNumber: 'x', city: 'y' }),
      ),
    ).toBe('PROFILE_EXISTS');
  });

  it('maps a concurrent duplicate insert to PROFILE_EXISTS', async () => {
    const { service, prisma } = setup();
    prisma.professional.findUnique.mockResolvedValue(null);
    prisma.professional.create.mockRejectedValue(
      Object.assign(new Error('dup'), { code: 'P2002' }),
    );
    expect(
      await codeOf(
        service.create('u1', { specialtyId: 3, licenseNumber: 'x', city: 'y' }),
      ),
    ).toBe('PROFILE_EXISTS');
  });

  it('rejects an unknown specialty with VALIDATION_ERROR on specialtyId', async () => {
    const { service, prisma } = setup();
    prisma.professional.findUnique.mockResolvedValue(null);
    prisma.specialty.findUnique.mockResolvedValue(null);
    const error = (await service
      .create('u1', { specialtyId: 99, licenseNumber: 'x', city: 'y' })
      .catch((e) => e)) as AppError;
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details).toEqual({
      fields: { specialtyId: expect.any(String) },
    });
  });

  it('returns NOT_FOUND when reading a profile that does not exist yet', async () => {
    const { service, prisma } = setup();
    prisma.professional.findUnique.mockResolvedValue(null);
    expect(await codeOf(service.getMine('u1'))).toBe('NOT_FOUND');
  });

  it('updates only the provided fields and audits them', async () => {
    const { service, prisma, audit } = setup();
    prisma.professional.findUnique.mockResolvedValue(profile);
    prisma.professional.update.mockResolvedValue({
      ...profile,
      city: 'Medellín',
    });
    const result = await service.update('u1', { city: 'Medellín' });
    expect(result.city).toBe('Medellín');
    expect(prisma.professional.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'p1' },
        data: { city: 'Medellín' },
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'professional.profile_update',
        metadata: { fields: ['city'] },
      }),
    );
  });

  it('requireProfileId fails with PROFILE_REQUIRED without profile', async () => {
    const { service, prisma } = setup();
    prisma.professional.findUnique.mockResolvedValue(null);
    expect(await codeOf(service.requireProfileId('u1'))).toBe(
      'PROFILE_REQUIRED',
    );
  });
});
