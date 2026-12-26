import {
  AuthenticationStorage,
  PasswordHasher,
  type EmailTokenStore,
} from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { DataSource } from 'typeorm';
import { EmailToken } from '../src/auth/email-token.entity.js';
import { TypeOrmEmailTokenStore } from '../src/auth/email-token.store.js';
import { Session } from '../src/auth/session.entity.js';
import { TypeOrmSessionStore } from '../src/auth/session.store.js';
import { User } from '../src/auth/user.entity.js';
import { UsersService } from '../src/auth/users.service.js';
import { AddEmailVerifiedAtToUsers1798290000000 } from '../src/database/migrations/1798290000000-AddEmailVerifiedAtToUsers.js';
import { AddDisabledAtToLinksAndUsers1798309040713 } from '../src/database/migrations/1798309040713-AddDisabledAtToLinksAndUsers.js';
import { migrations } from '../src/database/migrations/index.js';

describe('Contas e sessões no banco (e2e)', () => {
  const dataSource = new DataSource({
    type: 'postgres',
    url: process.env.DATABASE_URL,
    entities: [User, Session, EmailToken],
    migrations,
    migrationsRun: true,
  });

  beforeAll(async () => {
    await dataSource.initialize();
  });

  beforeEach(async () => {
    await dataSource.query(
      'TRUNCATE users, sessions, links, clicks, link_devices, email_tokens',
    );
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  describe('contrato de sessões do @nestjs/authentication', () => {
    const cases = authenticationStoreContract(
      () => ({
        sessions: new TypeOrmSessionStore(
          dataSource.getRepository(Session),
          new AuthenticationStorage(),
        ),
      }),
      { contracts: ['sessions'], concurrent: true },
    );

    it.each(cases)('$name', (contract) => contract.run());
  });

  describe('contrato de links por e-mail do @nestjs/authentication', () => {
    const cases = authenticationStoreContract(
      () => ({ emailTokens: withRealUsers() }),
      { contracts: ['emailTokens'], concurrent: true },
    );

    it.each(cases)('$name', (contract) => contract.run());

    /** O contrato inventa contas com id em texto; aqui, elas precisam existir. */
    function withRealUsers(): EmailTokenStore {
      const store = new TypeOrmEmailTokenStore(
        dataSource.getRepository(EmailToken),
        new AuthenticationStorage(),
      );
      const users = dataSource.getRepository(User);
      const emailOf = (userId: string) => `${userId}@contrato.com`;
      const realId = async (userId: string) => {
        await users.upsert(
          { email: emailOf(userId), passwordHash: 'hash' },
          { conflictPaths: ['email'] },
        );
        const { id } = await users.findOneByOrFail({ email: emailOf(userId) });
        return String(id);
      };
      return {
        async saveEmailToken(record) {
          const userId = await realId(record.userId);
          await store.saveEmailToken({ ...record, userId });
        },
        async consumeEmailToken(id, purpose) {
          const record = await store.consumeEmailToken(id, purpose);
          if (!record) return undefined;
          const { email } = await users.findOneByOrFail({
            id: Number(record.userId),
          });
          return { ...record, userId: email.replace('@contrato.com', '') };
        },
        async deleteUserEmailTokens(userId, purpose) {
          await store.deleteUserEmailTokens(await realId(userId), purpose);
        },
      };
    }
  });

  describe('contas', () => {
    const users = () =>
      new UsersService(
        dataSource.getRepository(User),
        new PasswordHasher({ logN: 10 }),
      );

    it('guarda só o hash da senha', async () => {
      const user = await users().register('ana@exemplo.com', 'senha-da-ana');

      expect(user).toEqual({
        id: expect.any(Number),
        email: 'ana@exemplo.com',
      });
      const [row] = await dataSource.query<object[]>('SELECT * FROM users');
      expect(row).toMatchObject({ passwordHash: expect.any(String) });
      expect(JSON.stringify(row)).not.toContain('senha-da-ana');
    });

    it('cadastros simultâneos com o mesmo e-mail criam uma conta só', async () => {
      const results = await Promise.all(
        ['ana@exemplo.com', 'ANA@exemplo.com', 'Ana@Exemplo.com'].map((email) =>
          users().register(email, 'senha-da-ana'),
        ),
      );

      expect(await dataSource.getRepository(User).count()).toBe(1);
      const [{ id }] = await dataSource.getRepository(User).find();
      expect(results).toEqual(
        results.map(() => ({ id, email: 'ana@exemplo.com' })),
      );
    });

    it('reconhece só a senha certa', async () => {
      const { id } = (await users().register(
        'ana@exemplo.com',
        'senha-da-ana',
      ))!;
      await dataSource.query('UPDATE users SET "emailVerifiedAt" = now()');

      const verify = (email: string, password: string) =>
        users().verify(email, password);
      expect(await verify('Ana@exemplo.com', 'senha-da-ana')).toEqual({
        id,
        email: 'ana@exemplo.com',
      });
      expect(await verify('ana@exemplo.com', 'senha-errada')).toBeNull();
      expect(await verify('ze@exemplo.com', 'senha-da-ana')).toBeNull();
    });

    it('as contas de antes da confirmação passam a valer como confirmadas', async () => {
      const migration = new AddEmailVerifiedAtToUsers1798290000000();
      const runner = dataSource.createQueryRunner();
      await runner.startTransaction();
      try {
        // Sem a coluna, uma conta que ninguém confirmou passaria a entrar.
        await runner.query(
          `INSERT INTO users (email, "passwordHash") VALUES ('ze@exemplo.com', 'x')`,
        );
        await migration.down(runner);
        await runner.query(
          `INSERT INTO users (email, "passwordHash") VALUES ('ana@exemplo.com', 'x')`,
        );
        await migration.up(runner);

        const [user, ...others] = await runner.query(
          'SELECT "emailVerifiedAt", "createdAt" FROM users',
        );
        expect(others).toEqual([]);
        expect(user.emailVerifiedAt).toEqual(user.createdAt);
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
      }
    });

    it('desfazer a migration dos bloqueios não devolve os links bloqueados', async () => {
      const runner = dataSource.createQueryRunner();
      await runner.startTransaction();
      try {
        await runner.query(`INSERT INTO users (id, email, "passwordHash", "disabledAt")
          VALUES (1, 'ana@exemplo.com', 'x', NULL), (2, 'ze@exemplo.com', 'x', now())`);
        await runner.query(`INSERT INTO links (code, url, "userId", "disabledAt")
          VALUES ('comum', 'https://a.com', 1, NULL),
            ('desativado', 'https://a.com', 1, now()),
            ('da-conta', 'https://a.com', 2, NULL)`);

        await new AddDisabledAtToLinksAndUsers1798309040713().down(runner);

        expect(
          await runner.query(`SELECT code, "userId", "expiresAt" <= now() AS expired
            FROM links ORDER BY code`),
        ).toEqual([
          { code: 'comum', userId: 1, expired: null },
          { code: 'da-conta', userId: null, expired: true },
          { code: 'desativado', userId: null, expired: true },
        ]);
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
      }
    });
  });
});
