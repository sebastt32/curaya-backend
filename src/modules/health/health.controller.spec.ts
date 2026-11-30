import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  const ping = vi.fn<() => Promise<void>>();
  let controller: HealthController;

  beforeEach(async () => {
    ping.mockReset();
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: PrismaService, useValue: { ping } }],
    }).compile();
    controller = moduleRef.get(HealthController);
  });

  it('reports liveness without touching the database', () => {
    expect(controller.liveness()).toEqual({ status: 'ok' });
    expect(ping).not.toHaveBeenCalled();
  });

  it('reports ready when the database answers', async () => {
    ping.mockResolvedValue();
    await expect(controller.readiness()).resolves.toEqual({
      status: 'ok',
      database: 'up',
    });
  });

  it('fails with 503 when the database is unreachable', async () => {
    ping.mockRejectedValue(new Error('connection refused'));
    await expect(controller.readiness()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
