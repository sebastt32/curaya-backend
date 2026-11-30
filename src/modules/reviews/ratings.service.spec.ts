import { toRating } from '../professionals/professional.presenter.js';
import { RatingsService } from './ratings.service.js';

describe('toRating', () => {
  it('rounds the average to one decimal', () => {
    expect(toRating(4.666666, 3)).toEqual({ average: 4.7, count: 3 });
    expect(toRating(4.25, 4)).toEqual({ average: 4.3, count: 4 });
  });

  it('is null without reviews', () => {
    expect(toRating(null, 0)).toEqual({ average: null, count: 0 });
  });
});

describe('RatingsService', () => {
  it('aggregates per professional and defaults to no rating', async () => {
    const prisma = {
      review: {
        groupBy: vi
          .fn()
          .mockResolvedValue([
            {
              professionalId: 'p1',
              _avg: { rating: 4.5 },
              _count: { _all: 2 },
            },
          ]),
      },
    };
    const ratings = await new RatingsService(prisma as any).forProfessionals([
      'p1',
      'p2',
      'p1',
    ]);
    expect(ratings.get('p1')).toEqual({ average: 4.5, count: 2 });
    expect(ratings.get('p2')).toEqual({ average: null, count: 0 });
    expect(prisma.review.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { professionalId: { in: ['p1', 'p2'] } },
      }),
    );
  });
});
