import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError } from 'typeorm';
import { DevicesService } from './devices.service.js';
import { Link } from './link.entity.js';
import { LinksService } from './links.service.js';

const url = 'https://nestjs.com';
const duplicatedCode = new QueryFailedError(
  'INSERT',
  [],
  Object.assign(new Error('duplicate key'), { code: '23505' }),
);

describe('LinksService', () => {
  const repository = {
    create: vi.fn(),
    save: vi.fn(),
    delete: vi.fn(),
    existsBy: vi.fn(),
  };
  let service: LinksService;

  beforeEach(async () => {
    vi.resetAllMocks();
    repository.create.mockImplementation((link: Partial<Link>) => link);
    const moduleRef = await Test.createTestingModule({
      providers: [
        LinksService,
        { provide: DevicesService, useValue: {} },
        { provide: getRepositoryToken(Link), useValue: repository },
      ],
    }).compile();
    service = moduleRef.get(LinksService);
  });

  it('sorteia outro código quando o primeiro já existe', async () => {
    repository.save
      .mockRejectedValueOnce(duplicatedCode)
      .mockImplementationOnce((link: Link) => Promise.resolve(link));

    const link = await service.create({ url }, 1);

    const codes = repository.create.mock.calls.map(([l]) => (l as Link).code);
    expect(codes).toHaveLength(2);
    expect(codes[0]).not.toBe(codes[1]);
    expect(link).toEqual({ url, code: codes[1], expiresAt: null });
  });

  it('desiste depois de 5 códigos repetidos', async () => {
    repository.save.mockRejectedValue(duplicatedCode);

    await expect(service.create({ url }, 1)).rejects.toBe(duplicatedCode);
    expect(repository.save).toHaveBeenCalledTimes(5);
  });

  it('não troca por outro um código escolhido que já existe', async () => {
    repository.save.mockRejectedValue(duplicatedCode);

    await expect(service.create({ url, code: 'promo' }, 1)).rejects.toThrow(
      new ConflictException('code: já está em uso'),
    );
    expect(repository.save).toHaveBeenCalledTimes(1);
  });

  it('não tenta de novo quando o erro é outro', async () => {
    const error = new Error('banco fora do ar');
    repository.save.mockRejectedValue(error);

    await expect(service.create({ url }, 1)).rejects.toBe(error);
    expect(repository.save).toHaveBeenCalledTimes(1);
  });

  it('responde 404 ao excluir um link que não existe', async () => {
    repository.delete.mockResolvedValue({ affected: 0 });
    repository.existsBy.mockResolvedValue(false);

    await expect(service.remove(1, 1)).rejects.toThrow(NotFoundException);
  });
});
