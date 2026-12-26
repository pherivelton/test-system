import { PasswordHasher, PasswordResetService } from '@nestjs/authentication';
import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  cookieOf,
  mailbox,
  resetApp,
  signUp,
  signUpDone,
  startApp,
} from './start-app.js';

describe('Confirmar o e-mail (e2e)', () => {
  const ana = { email: 'ana@exemplo.com', password: 'Girafa-azul-toca-7' };
  const newPassword = 'Violino-verde-corre-8';
  const invalidLink = 'token: este link não serve mais ou é de outro e-mail';
  const DAY = 24 * 60 * 60 * 1000;
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startApp();
  });

  beforeEach(() => resetApp(app));

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    await signUpDone(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const post = (path: string, body?: object) =>
    request(app.getHttpServer()).post(path).send(body);
  const sql = <T = unknown>(text: string, values?: unknown[]): Promise<T[]> =>
    app.get(DataSource).query(text, values);
  const register = async (body: object = ana) => {
    const response = await post('/auth/sign-up', body);
    await signUpDone(app);
    return response;
  };
  const lastToken = (email = ana.email) =>
    mailbox.assertSent({ to: email }).link().hash.slice(1);
  const newToken = async (body = ana) => {
    expect((await register(body)).status).toBe(202);
    return lastToken(body.email);
  };
  const recoveryToken = async () => {
    await post('/auth/forgot-password', { email: ana.email }).expect(202);
    await app.get(PasswordResetService).onModuleDestroy();
    return lastToken();
  };
  const confirm = (token: string, body: object = ana) =>
    post('/auth/confirm-email', { ...ana, ...body, token });
  const signIn = (password = ana.password) =>
    post('/auth/sign-in', { ...ana, password });
  const isConfirmed = async (email = ana.email) => {
    const [user] = await sql<{ emailVerifiedAt: Date | null }>(
      'SELECT "emailVerifiedAt" FROM users WHERE email = $1',
      [email],
    );
    return user.emailVerifiedAt !== null;
  };
  /** Roda `during` depois de a senha ser conferida e antes de o pedido seguir. */
  const afterVerify = (during: () => Promise<unknown>) => {
    const hasher = app.get(PasswordHasher);
    const verify = hasher.verify.bind(hasher);
    vi.spyOn(hasher, 'verify').mockImplementationOnce(async (...args) => {
      const valid = await verify(...args);
      await during();
      return valid;
    });
  };

  describe('cadastro', () => {
    it('cria a conta sem confirmação, e não entra nela', async () => {
      const response = await register();

      expect(response.status).toBe(202);
      expect(response.text).toBe('');
      expect(response.get('Set-Cookie')).toBeUndefined();
      expect(await isConfirmed()).toBe(false);
      await signIn().expect(401);
    });

    it('o e-mail tem texto e HTML, e o código vem depois de #', async () => {
      await register();

      const { text, html, subject } = mailbox.assertSent({ to: ana.email });
      expect(subject).toBe('Confirme seu e-mail no linkurto');
      for (const body of [text, html]) {
        expect(body).toMatch(
          /http:\/\/localhost:3000\/confirmar-email#[\w-]{43}(?![\w-])/,
        );
        expect(body).toContain('24 horas');
        expect(body).not.toContain('token');
        expect(body).not.toContain(ana.email);
      }
    });

    it('com a conta confirmada, nada muda, e chega um aviso', async () => {
      await signUp(app, ana.email);
      const before = await sql('SELECT * FROM users');
      mailbox.clear();

      await register({ email: 'ANA@exemplo.com', password: newPassword });

      expect(await sql('SELECT * FROM users')).toEqual(before);
      expect(await sql('SELECT * FROM email_tokens')).toEqual([]);
      const { text, html, subject } = mailbox.assertSent({ to: ana.email });
      expect(subject).toBe('Você já tem uma conta no linkurto');
      for (const body of [text, html]) {
        expect(body).toContain('http://localhost:3000/entrar');
        expect(body).toContain('http://localhost:3000/esqueci-a-senha');
        expect(body).not.toContain('#');
        expect(body).not.toContain(ana.email);
      }
    });

    it('sem confirmar, vale a senha do último cadastro', async () => {
      const first = await newToken();
      const second = await newToken({ ...ana, password: newPassword });

      expect(second).not.toBe(first);
      await confirm(second).expect(401);
      await confirm(second, { password: newPassword }).expect(200);
      await signIn().expect(401);
      await signIn(newPassword).expect(200);
      expect(await sql('SELECT 1 FROM users')).toHaveLength(1);
    });

    it('responde igual com a conta nova, sem confirmar e confirmada', async () => {
      // De um endereço diferente a cada vez: a resposta diz quantas tentativas restam.
      const registerFrom = async (ip: string) => {
        const response = await post('/auth/sign-up', ana).set(
          'X-Forwarded-For',
          ip,
        );
        await signUpDone(app);
        return visible(response);
      };
      const visible = ({ status, text, headers }: request.Response) => {
        const { date: _, ...rest } = headers as Record<string, string>;
        return { status, text, rest };
      };
      const created = await registerFrom('203.0.113.1');
      const pending = await registerFrom('203.0.113.2');
      await confirm(lastToken()).expect(200);
      const confirmed = await registerFrom('203.0.113.3');

      expect(pending).toEqual(created);
      expect(confirmed).toEqual(created);
      expect(mailbox.mails).toHaveLength(3);
    });

    // O tempo da resposta revelaria se a conta foi gravada.
    it('responde antes de processar a senha e gravar a conta', async () => {
      const hasher = app.get(PasswordHasher);
      const hash = hasher.hash.bind(hasher);
      let release = () => {};
      const released = new Promise<void>((resolve) => (release = resolve));
      vi.spyOn(hasher, 'hash').mockImplementationOnce(async (password) => {
        await released;
        return hash(password);
      });
      try {
        await post('/auth/sign-up', ana).expect(202);
        expect(await sql('SELECT 1 FROM users')).toEqual([]);
      } finally {
        release();
      }

      await signUpDone(app);
      await confirm(lastToken()).expect(200);
    });

    it('se o banco falhar, o motivo sai no log, sem o e-mail nem o hash', async () => {
      const log = vi.spyOn(Logger.prototype, 'error').mockReturnValue();
      const hash = vi.spyOn(app.get(PasswordHasher), 'hash');
      await sql(`CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql
        AS $$ BEGIN RAISE EXCEPTION 'falha de teste'; END $$`);
      try {
        await sql(`CREATE TRIGGER refuse BEFORE INSERT ON users
          FOR EACH ROW EXECUTE FUNCTION refuse()`);
        expect((await register()).status).toBe(202);
      } finally {
        await sql('DROP FUNCTION refuse CASCADE');
      }

      const logged = JSON.stringify(log.mock.calls);
      expect(logged).toContain('falha de teste');
      expect(logged).not.toContain(ana.email);
      expect(logged).not.toContain(await hash.mock.results[0].value);
      expect(mailbox.mails).toEqual([]);
    });

    it('o 4º cadastro do mesmo e-mail na hora é recusado, com ou sem conta', async () => {
      await signUp(app, ana.email);
      const messages: unknown[] = [];
      for (const [email, times] of [
        [ana.email, 2], // o de signUp já contou
        ['ze@exemplo.com', 3],
      ] as const) {
        for (let i = 0; i < times; i++) {
          expect((await register({ ...ana, email })).status).toBe(202);
        }
        const { status, body } = await register({ ...ana, email });
        expect(status).toBe(429);
        messages.push(body.message);
      }

      expect(messages[0]).toBe('Muitos pedidos. Espere 1 hora e tente de novo');
      expect(messages[1]).toBe(messages[0]);
      // Isso não pode impedir a pessoa de recuperar a senha.
      await post('/auth/reset-password', {
        token: await recoveryToken(),
        password: newPassword,
      }).expect(204);
    });

    it('cada endereço provoca no máximo 10 e-mails por hora, somando tudo', async () => {
      const from = (path: string, email: string) =>
        post(path, { ...ana, email }).set('X-Forwarded-For', '203.0.113.1');
      for (let i = 0; i < 5; i++) {
        await from('/auth/sign-up', `pessoa${i}@exemplo.com`).expect(202);
        await from('/auth/forgot-password', `outra${i}@exemplo.com`).expect(
          202,
        );
      }

      await from('/auth/sign-up', ana.email).expect(429);
      await from('/auth/forgot-password', ana.email).expect(429);
      await post('/auth/sign-up', ana).expect(202);
    });
  });

  describe('confirmação', () => {
    it('confirma, entra e devolve só id e e-mail', async () => {
      const token = await newToken();

      const response = await confirm(token, {
        email: ' ANA@exemplo.com ',
      }).expect(200);

      expect(response.body).toEqual({
        id: expect.any(Number),
        email: ana.email,
      });
      await request(app.getHttpServer())
        .get('/auth/me')
        .set('Cookie', cookieOf(response))
        .expect(200, response.body);
      await signIn().expect(200);
    });

    it('o link vale uma vez só, mesmo com dois usos ao mesmo tempo', async () => {
      const token = await newToken();

      const responses = await Promise.all([confirm(token), confirm(token)]);

      expect(
        responses.map(({ status }) => status).sort((a, b) => a - b),
      ).toEqual([200, 400]);
      const { body } = await confirm(token).expect(400);
      expect(body.message).toBe(invalidLink);
    });

    it('o link vale por 24 horas', async () => {
      const token = await newToken();
      const now = Date.now();
      vi.useFakeTimers({ toFake: ['Date'] });

      vi.setSystemTime(now + DAY + 1000);
      const { body } = await confirm(token).expect(400);
      expect(body.message).toBe(invalidLink);

      vi.setSystemTime(now + DAY - 60_000);
      await confirm(token).expect(200);
    });

    it('sem um link que sirva, responde 400 com a senha certa ou errada', async () => {
      await newToken();
      const fromZe = await newToken({ ...ana, email: 'ze@exemplo.com' });
      const tokens = [
        'a'.repeat(43),
        'abc',
        fromZe,
        // O da recuperação não pode confirmar sem trocar a senha.
        await recoveryToken(),
      ];

      for (const token of tokens) {
        for (const password of [ana.password, 'errada']) {
          const { body } = await confirm(token, { password }).expect(400);
          expect(body.message).toBe(invalidLink);
        }
      }

      expect(await isConfirmed()).toBe(false);
      await confirm(fromZe, { email: 'ze@exemplo.com' }).expect(200);
    });

    it('diz os campos que faltam', async () => {
      const { body } = await post('/auth/confirm-email', {}).expect(400);

      expect(body.message).toEqual([
        'email: deve ser um e-mail válido',
        'password: é obrigatória',
        'token: é obrigatório',
      ]);
    });

    it('com a senha errada, responde 401, e o link continua valendo', async () => {
      const token = await newToken();

      const { body } = await confirm(token, { password: 'errada' }).expect(401);

      expect(body.message).toBe('E-mail ou senha incorretos');
      expect(await isConfirmed()).toBe(false);
      await confirm(token).expect(200);
    });

    it('se outro cadastro mudar a senha enquanto ela é conferida, não confirma', async () => {
      const token = await newToken();
      afterVerify(() => register({ ...ana, password: newPassword }));

      const { body } = await confirm(token).expect(401);

      expect(body.message).toBe('E-mail ou senha incorretos');
      expect(await isConfirmed()).toBe(false);
      // O mesmo link serve para a senha que ficou valendo.
      await confirm(token, { password: newPassword }).expect(200);
    });

    it('se a confirmação terminar no meio de outro cadastro, a senha não muda', async () => {
      const token = await newToken();
      const hasher = app.get(PasswordHasher);
      const hash = hasher.hash.bind(hasher);
      vi.spyOn(hasher, 'hash').mockImplementationOnce(async (password) => {
        await confirm(token).expect(200);
        return hash(password);
      });

      await register({ ...ana, password: newPassword });

      await signIn(newPassword).expect(401);
      await signIn().expect(200);
      expect(mailbox.assertSent({ to: ana.email }).subject).toBe(
        'Você já tem uma conta no linkurto',
      );
    });

    it('na 11ª tentativa com o mesmo e-mail, bloqueia até a senha certa', async () => {
      const token = await newToken();
      for (let attempt = 1; attempt <= 10; attempt++) {
        await confirm(token, { password: 'errada' })
          .set('X-Forwarded-For', `203.0.113.${attempt}`)
          .expect(401);
      }

      const { body } = await confirm(token).expect(429);

      expect(body.message).toBe(
        'Muitas tentativas. Espere 15 minutos e tente de novo',
      );
    });

    it('depois de 100 tentativas do mesmo endereço, bloqueia', async () => {
      for (let i = 1; i <= 100; i++) {
        await confirm('', { email: `invalido-${i}` }).expect(400);
      }

      await confirm('', { email: 'invalido' }).expect(429);
    });
  });

  describe('recuperar a senha', () => {
    it('também confirma o e-mail', async () => {
      await register();

      await post('/auth/reset-password', {
        token: await recoveryToken(),
        password: newPassword,
      }).expect(204);

      expect(await isConfirmed()).toBe(true);
      await signIn(newPassword).expect(200);
    });

    it('repetir o cadastro não invalida o link de recuperação', async () => {
      await register();
      const token = await recoveryToken();
      const unused = await recoveryToken();
      await register({ ...ana, password: 'Tambor-roxo-pula-9' });

      await post('/auth/reset-password', {
        token,
        password: newPassword,
      }).expect(204);

      await signIn(newPassword).expect(200);
      // Com a conta confirmada, os links pedidos antes deixam de valer.
      await post('/auth/reset-password', {
        token: unused,
        password: 'Tambor-roxo-pula-9',
      }).expect(400);
    });

    it('a senha e a confirmação são gravadas juntas', async () => {
      await register();
      const token = await recoveryToken();
      // Quem repetir o cadastro logo depois da troca já encontra a confirmação.
      await sql(`CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW."emailVerifiedAt" IS NULL THEN
            RAISE EXCEPTION 'senha trocada sem confirmar';
          END IF;
          RETURN NEW;
        END $$`);
      try {
        await sql(`CREATE TRIGGER refuse BEFORE UPDATE ON users
          FOR EACH ROW EXECUTE FUNCTION refuse()`);
        await post('/auth/reset-password', {
          token,
          password: newPassword,
        }).expect(204);
      } finally {
        await sql('DROP FUNCTION refuse CASCADE');
      }
    });

    it('se um cadastro mudar a senha no meio, a recuperação não vale', async () => {
      await register();
      const token = await recoveryToken();
      const hasher = app.get(PasswordHasher);
      const hash = hasher.hash.bind(hasher);
      vi.spyOn(hasher, 'hash').mockImplementationOnce(async (password) => {
        await register({ ...ana, password: 'Tambor-roxo-pula-9' });
        return hash(password);
      });

      await post('/auth/reset-password', {
        token,
        password: newPassword,
      }).expect(400);

      expect(await isConfirmed()).toBe(false);
      await confirm(lastToken(), { password: 'Tambor-roxo-pula-9' }).expect(
        200,
      );
    });
  });

  describe('limpeza diária', () => {
    const age = (email: string, interval: string) =>
      sql(
        `UPDATE users SET "createdAt" = now() - $2::interval WHERE email = $1`,
        [email, interval],
      );
    const emails = async () =>
      (
        await sql<{ email: string }>('SELECT email FROM users ORDER BY email')
      ).map(({ email }) => email);

    it('apaga as contas com mais de 7 dias, sem confirmação e sem link', async () => {
      const account = async (name: string, interval: string) => {
        const email = `${name}@exemplo.com`;
        await register({ ...ana, email });
        await age(email, interval);
        return email;
      };
      const recent = await account('recente', '6 days 23 hours');
      await account('antiga', '7 days 1 hour');
      const withLink = await account('com-link', '30 days');
      await signUp(app, 'confirmada@exemplo.com');
      await age('confirmada@exemplo.com', '30 days');
      // Por último: cada cadastro também apaga os links vencidos.
      await sql(
        `UPDATE email_tokens SET "expiresAt" = now() WHERE email <> $1`,
        [withLink],
      );
      expect(await sql('SELECT 1 FROM email_tokens')).toHaveLength(3);

      const other = await startApp();
      try {
        await expect
          .poll(emails)
          .toEqual([withLink, 'confirmada@exemplo.com', recent]);
        // Os links vencidos também saem.
        await expect
          .poll(() => sql('SELECT email FROM email_tokens'))
          .toEqual([{ email: withLink }]);
      } finally {
        await other.close();
      }
    });
  });
});
