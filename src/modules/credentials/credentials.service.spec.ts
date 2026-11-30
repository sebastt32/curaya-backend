import { AppError } from '../../shared/errors/app-error.js';
import { CredentialsService } from './credentials.service.js';

const NOW = new Date('2026-12-01T10:00:00Z');
const credential = {
  id: 'c1',
  professionalId: 'p1',
  type: 'degree' as const,
  title: 'Médico cirujano',
  institution: 'Universidad Nacional',
  issuedYear: 2015,
  filePath: 'credentials/p1/file.pdf',
  status: 'pending' as const,
  rejectionReason: null,
  createdAt: NOW,
};
const pdf = { buffer: Buffer.from('%PDF-1.7 content'), size: 16 };
const input = {
  type: 'degree' as const,
  title: 'Médico cirujano',
  institution: 'Universidad Nacional',
  issuedYear: 2015,
};

function setup() {
  const prisma: any = {
    credential: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      delete: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    professional: { update: vi.fn(), findUnique: vi.fn() },
  };
  prisma.$transaction = vi.fn((fn: (tx: unknown) => unknown) => fn(prisma));
  const storage = { put: vi.fn(), signedUrl: vi.fn(), remove: vi.fn() };
  const profiles = {
    requireProfileId: vi.fn().mockResolvedValue('p1'),
    findProfileId: vi.fn().mockResolvedValue('p1'),
  };
  const audit = { record: vi.fn() };
  const notifier = { notifyUser: vi.fn().mockResolvedValue(undefined) };
  const clock = { now: () => NOW };
  const service = new CredentialsService(
    prisma,
    storage as any,
    profiles as any,
    audit as any,
    notifier as any,
    clock,
  );
  return { service, prisma, storage, profiles, audit, notifier };
}

const codeOf = (p: Promise<unknown>) =>
  p.then(
    () => 'resolved',
    (e: AppError) => e.code,
  );

describe('CredentialsService.upload', () => {
  it('stores the file privately, creates a pending credential and never returns the path', async () => {
    const { service, prisma, storage, audit } = setup();
    prisma.credential.create.mockResolvedValue(credential);

    const result = await service.upload('u1', input, pdf);

    expect(storage.put).toHaveBeenCalledWith(
      expect.stringMatching(/^credentials\/p1\/[\w-]+\.pdf$/),
      pdf.buffer,
      'application/pdf',
    );
    const key = storage.put.mock.calls[0][0];
    expect(prisma.credential.create).toHaveBeenCalledWith({
      data: { professionalId: 'p1', ...input, filePath: key },
    });
    expect(result).toEqual({
      id: 'c1',
      type: 'degree',
      title: 'Médico cirujano',
      institution: 'Universidad Nacional',
      issuedYear: 2015,
      status: 'pending',
      rejectionReason: null,
      createdAt: NOW.toISOString(),
    });
    expect(JSON.stringify(result)).not.toContain('credentials/p1');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'credential.upload', entityId: 'c1' }),
    );
  });

  it('fails with PROFILE_REQUIRED without profile', async () => {
    const { service, profiles } = setup();
    profiles.requireProfileId.mockRejectedValue(
      new AppError('PROFILE_REQUIRED'),
    );
    expect(await codeOf(service.upload('u1', input, pdf))).toBe(
      'PROFILE_REQUIRED',
    );
  });

  it.each([
    ['missing file', undefined],
    ['unsupported content', { buffer: Buffer.from('GIF89a'), size: 6 }],
    [
      'larger than 5 MB',
      {
        buffer: Buffer.concat([
          Buffer.from('%PDF-'),
          Buffer.alloc(5 * 1024 * 1024),
        ]),
        size: 5 * 1024 * 1024 + 5,
      },
    ],
  ])('fails with FILE_INVALID for %s', async (_label, file) => {
    const { service, storage } = setup();
    expect(await codeOf(service.upload('u1', input, file))).toBe(
      'FILE_INVALID',
    );
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('removes the stored file when the database insert fails', async () => {
    const { service, prisma, storage } = setup();
    prisma.credential.create.mockRejectedValue(new Error('db down'));
    await expect(service.upload('u1', input, pdf)).rejects.toThrow('db down');
    expect(storage.remove).toHaveBeenCalledWith(storage.put.mock.calls[0][0]);
  });
});

describe('CredentialsService.listMine / deleteMine', () => {
  it('lists own credentials newest first', async () => {
    const { service, prisma } = setup();
    prisma.credential.findMany.mockResolvedValue([credential]);
    const result = await service.listMine('u1');
    expect(prisma.credential.findMany).toHaveBeenCalledWith({
      where: { professionalId: 'p1' },
      orderBy: { createdAt: 'desc' },
    });
    expect(result).toHaveLength(1);
  });

  it('returns an empty list when the profile does not exist yet', async () => {
    const { service, profiles, prisma } = setup();
    profiles.findProfileId.mockResolvedValue(null);
    await expect(service.listMine('u1')).resolves.toEqual([]);
    expect(prisma.credential.findMany).not.toHaveBeenCalled();
  });

  it.each(['pending', 'rejected'])(
    'deletes a %s credential and its file',
    async (status) => {
      const { service, prisma, storage, audit } = setup();
      prisma.credential.findFirst.mockResolvedValue({ ...credential, status });
      await service.deleteMine('u1', 'c1');
      expect(prisma.credential.findFirst).toHaveBeenCalledWith({
        where: { id: 'c1', professionalId: 'p1' },
      });
      expect(prisma.credential.delete).toHaveBeenCalledWith({
        where: { id: 'c1' },
      });
      expect(storage.remove).toHaveBeenCalledWith('credentials/p1/file.pdf');
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'credential.delete' }),
      );
    },
  );

  it('refuses to delete an approved credential with CREDENTIAL_NOT_EDITABLE', async () => {
    const { service, prisma } = setup();
    prisma.credential.findFirst.mockResolvedValue({
      ...credential,
      status: 'approved',
    });
    expect(await codeOf(service.deleteMine('u1', 'c1'))).toBe(
      'CREDENTIAL_NOT_EDITABLE',
    );
    expect(prisma.credential.delete).not.toHaveBeenCalled();
  });

  it('answers NOT_FOUND for a credential of another professional', async () => {
    const { service, prisma } = setup();
    prisma.credential.findFirst.mockResolvedValue(null);
    expect(await codeOf(service.deleteMine('u1', 'cX'))).toBe('NOT_FOUND');
  });
});

describe('CredentialsService admin', () => {
  it('lists credentials by status, oldest first, with professional data', async () => {
    const { service, prisma } = setup();
    prisma.credential.findMany.mockResolvedValue([
      {
        ...credential,
        professional: {
          id: 'p1',
          licenseNumber: 'RM-1',
          specialty: { id: 1, name: 'Medicina general' },
          user: { firstName: 'Pedro', lastName: 'Pérez' },
        },
      },
    ]);
    prisma.credential.count.mockResolvedValue(1);

    const page = await service.adminList({
      status: 'pending',
      page: 1,
      pageSize: 20,
    });

    expect(prisma.credential.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'pending' },
        orderBy: { createdAt: 'asc' },
        skip: 0,
        take: 20,
      }),
    );
    expect(page).toEqual({
      items: [
        expect.objectContaining({
          id: 'c1',
          professional: {
            id: 'p1',
            firstName: 'Pedro',
            lastName: 'Pérez',
            licenseNumber: 'RM-1',
            specialty: { id: 1, name: 'Medicina general' },
          },
        }),
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    });
    expect(JSON.stringify(page)).not.toContain('filePath');
  });

  it('returns a signed URL valid for 5 minutes and audits the access', async () => {
    const { service, prisma, storage, audit } = setup();
    prisma.credential.findUnique.mockResolvedValue(credential);
    storage.signedUrl.mockResolvedValue('https://signed');
    await expect(service.adminFileUrl('admin1', 'c1')).resolves.toEqual({
      url: 'https://signed',
      expiresAt: new Date(NOW.getTime() + 300_000).toISOString(),
    });
    expect(storage.signedUrl).toHaveBeenCalledWith(
      'credentials/p1/file.pdf',
      300,
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'credential.file_access',
        userId: 'admin1',
      }),
    );
  });

  it('approving recomputes is_verified (true with ≥1 approved) and notifies the professional', async () => {
    const { service, prisma, audit, notifier } = setup();
    prisma.credential.findUnique.mockResolvedValue(credential);
    prisma.credential.update.mockResolvedValue({
      ...credential,
      status: 'approved',
    });
    prisma.credential.count.mockResolvedValue(1);
    prisma.professional.update.mockResolvedValue({ userId: 'u1' });

    const result = await service.review('admin1', 'c1', { status: 'approved' });

    expect(result.status).toBe('approved');
    expect(prisma.credential.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: {
        status: 'approved',
        rejectionReason: null,
        reviewedById: 'admin1',
        reviewedAt: NOW,
      },
    });
    expect(prisma.credential.count).toHaveBeenCalledWith({
      where: { professionalId: 'p1', status: 'approved' },
    });
    expect(prisma.professional.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { isVerified: true },
      select: { userId: true },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'credential.review',
        metadata: { status: 'approved' },
      }),
    );
    expect(notifier.notifyUser).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({
        title: expect.any(String),
        data: { credentialId: 'c1' },
      }),
    );
  });

  it('rejecting the last approved credential turns is_verified false', async () => {
    const { service, prisma } = setup();
    prisma.credential.findUnique.mockResolvedValue({
      ...credential,
      status: 'approved',
    });
    prisma.credential.update.mockResolvedValue({
      ...credential,
      status: 'rejected',
      rejectionReason: 'Ilegible',
    });
    prisma.credential.count.mockResolvedValue(0);
    prisma.professional.update.mockResolvedValue({ userId: 'u1' });
    const result = await service.review('admin1', 'c1', {
      status: 'rejected',
      rejectionReason: 'Ilegible',
    });
    expect(result.rejectionReason).toBe('Ilegible');
    expect(prisma.professional.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isVerified: false } }),
    );
  });

  it('answers NOT_FOUND for an unknown credential', async () => {
    const { service, prisma } = setup();
    prisma.credential.findUnique.mockResolvedValue(null);
    expect(
      await codeOf(service.review('admin1', 'zz', { status: 'approved' })),
    ).toBe('NOT_FOUND');
    expect(await codeOf(service.adminFileUrl('admin1', 'zz'))).toBe(
      'NOT_FOUND',
    );
  });
});
