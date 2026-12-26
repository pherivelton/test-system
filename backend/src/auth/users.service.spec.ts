import { PasswordHasher } from '@nestjs/authentication';
import { inspect } from 'node:util';
import { QueryFailedError, type Repository } from 'typeorm';
import type { User } from './user.entity.js';
import { UsersService } from './users.service.js';

describe('UsersService', () => {
  it('se o banco falhar no cadastro, o erro não leva o hash da senha para o log', async () => {
    let passwordHash = '';
    const repository = {
      query: (_: string, parameters: string[]) => {
        passwordHash = parameters[1];
        throw new QueryFailedError('INSERT', parameters, new Error('caiu'));
      },
    };
    const users = new UsersService(
      repository as unknown as Repository<User>,
      new PasswordHasher({ logN: 10 }),
    );

    const error: unknown = await users
      .register('ana@exemplo.com', 'senha-da-ana')
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(QueryFailedError);
    expect(passwordHash).not.toBe('');
    // inspect é o que o log do Nest mostra.
    expect(inspect(error)).not.toContain(passwordHash);
  });

  it('nem na confirmação do e-mail', async () => {
    const repository = {
      update: ({ passwordHash }: Partial<User>) => {
        const parameters = [1, passwordHash];
        throw new QueryFailedError('UPDATE', parameters, new Error('caiu'));
      },
    };
    const users = new UsersService(
      repository as unknown as Repository<User>,
      new PasswordHasher({ logN: 10 }),
    );

    const error: unknown = await users
      .confirmEmail(1, 'hash-da-ana')
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(QueryFailedError);
    expect(inspect(error)).not.toContain('hash-da-ana');
  });

  it('nem na troca de senha', async () => {
    const hasher = new PasswordHasher({ logN: 10 });
    const hashes = [await hasher.hash('senha-da-ana')];
    const repository = {
      findOne: () => ({ id: 1, passwordHash: hashes[0] }),
      manager: {
        transaction: (run: (manager: object) => Promise<boolean>) =>
          run({
            update: (
              _: unknown,
              where: Partial<User>,
              change: Partial<User>,
            ) => {
              hashes.push(change.passwordHash!);
              const parameters = [change.passwordHash, where.passwordHash];
              throw new QueryFailedError(
                'UPDATE',
                parameters,
                new Error('caiu'),
              );
            },
          }),
      },
    };
    const users = new UsersService(
      repository as unknown as Repository<User>,
      hasher,
    );

    const error: unknown = await users
      .changePassword(1, 'senha-da-ana', 'senha-nova-da-ana')
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(QueryFailedError);
    expect(hashes).toHaveLength(2);
    for (const hash of hashes) expect(inspect(error)).not.toContain(hash);
  });
});
