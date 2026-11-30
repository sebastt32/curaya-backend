import { AppError } from '../../shared/errors/app-error.js';
import { availabilitySchema } from './availability.schemas.js';
import { AvailabilityService } from './availability.service.js';

describe('availabilitySchema', () => {
  it('accepts non-overlapping blocks, including adjacent ones', () => {
    const blocks = [
      { weekday: 1, startTime: '08:00', endTime: '12:00' },
      { weekday: 1, startTime: '12:00', endTime: '14:00' },
      { weekday: 2, startTime: '08:00', endTime: '12:00' },
    ];
    expect(availabilitySchema.safeParse(blocks).success).toBe(true);
  });

  it('rejects overlapping blocks of the same weekday', () => {
    const result = availabilitySchema.safeParse([
      { weekday: 3, startTime: '08:00', endTime: '12:00' },
      { weekday: 3, startTime: '11:30', endTime: '13:00' },
    ]);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual([1]);
  });

  it.each([
    ['weekday 0', { weekday: 0, startTime: '08:00', endTime: '09:00' }],
    ['weekday 8', { weekday: 8, startTime: '08:00', endTime: '09:00' }],
    ['bad time', { weekday: 1, startTime: '8:00', endTime: '09:00' }],
    ['24:00', { weekday: 1, startTime: '08:00', endTime: '24:00' }],
    ['end before start', { weekday: 1, startTime: '10:00', endTime: '09:00' }],
    ['empty block', { weekday: 1, startTime: '10:00', endTime: '10:00' }],
  ])('rejects %s', (_label, block) => {
    expect(availabilitySchema.safeParse([block]).success).toBe(false);
  });

  it('accepts an empty list (no availability)', () => {
    expect(availabilitySchema.safeParse([]).success).toBe(true);
  });
});

describe('AvailabilityService', () => {
  function setup() {
    const prisma: any = {
      availabilitySchedule: {
        findMany: vi.fn(),
        deleteMany: vi.fn(),
        createMany: vi.fn(),
      },
    };
    prisma.$transaction = vi.fn((fn: (tx: unknown) => unknown) => fn(prisma));
    const profiles = {
      requireProfileId: vi.fn().mockResolvedValue('p1'),
      findProfileId: vi.fn().mockResolvedValue('p1'),
    };
    return {
      service: new AvailabilityService(prisma, profiles as any),
      prisma,
      profiles,
    };
  }

  const row = (weekday: number, start: string, end: string) => ({
    weekday,
    startTime: new Date(`1970-01-01T${start}:00.000Z`),
    endTime: new Date(`1970-01-01T${end}:00.000Z`),
  });

  it('returns blocks as HH:mm sorted by weekday and start', async () => {
    const { service, prisma } = setup();
    prisma.availabilitySchedule.findMany.mockResolvedValue([
      row(1, '08:00', '12:00'),
      row(5, '14:30', '18:00'),
    ]);
    await expect(service.getMine('u1')).resolves.toEqual([
      { weekday: 1, startTime: '08:00', endTime: '12:00' },
      { weekday: 5, startTime: '14:30', endTime: '18:00' },
    ]);
    expect(prisma.availabilitySchedule.findMany).toHaveBeenCalledWith({
      where: { professionalId: 'p1' },
      orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
    });
  });

  it('replaces all blocks in one transaction', async () => {
    const { service, prisma } = setup();
    prisma.availabilitySchedule.findMany.mockResolvedValue([
      row(2, '09:00', '10:00'),
    ]);
    const result = await service.replaceMine('u1', [
      { weekday: 2, startTime: '09:00', endTime: '10:00' },
    ]);
    expect(prisma.availabilitySchedule.deleteMany).toHaveBeenCalledWith({
      where: { professionalId: 'p1' },
    });
    expect(prisma.availabilitySchedule.createMany).toHaveBeenCalledWith({
      data: [
        {
          professionalId: 'p1',
          weekday: 2,
          startTime: new Date('1970-01-01T09:00:00.000Z'),
          endTime: new Date('1970-01-01T10:00:00.000Z'),
        },
      ],
    });
    expect(result).toEqual([
      { weekday: 2, startTime: '09:00', endTime: '10:00' },
    ]);
  });

  it('requires a profile to set availability', async () => {
    const { service, profiles } = setup();
    profiles.requireProfileId.mockRejectedValue(
      new AppError('PROFILE_REQUIRED'),
    );
    await expect(service.replaceMine('u1', [])).rejects.toMatchObject({
      code: 'PROFILE_REQUIRED',
    });
  });

  it('returns an empty list without profile', async () => {
    const { service, profiles } = setup();
    profiles.findProfileId.mockResolvedValue(null);
    await expect(service.getMine('u1')).resolves.toEqual([]);
  });
});
