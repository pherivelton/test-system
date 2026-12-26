import { PasswordHasher } from '@nestjs/authentication';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { UsersService } from '../src/auth/users.service.js';
import {
  cookieOf,
  mailbox,
  resetApp,
  signUp,
  signUpDone,
  startApp,
} from './start-app.js';

describe('Login (e2e)', () => {
  const ana = { email: 'ana@exemplo.com', password: 'Girafa-azul-toca-7' };
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startApp();
  });

  beforeEach(async () => {
    await resetApp(app);
  });

  afterAll(async () => {
    await app.close();
  });

  const post = (path: string, body?: object) =>
    request(app.getHttpServer()).post(path).send(body);
  const me = (cookie: string) =>
    request(app.getHttpServer()).get('/auth/me').set('Cookie', cookie);

  it('entra e devolve só id e e-mail', async () => {
    await signUp(app, ana.email);

    const response = await post('/auth/sign-in', ana).expect(200);

    expect(response.body).toEqual({
      id: expect.any(Number),
      email: 'ana@exemplo.com',
    });
    expect(response.get('Set-Cookie')).toEqual([
      expect.stringMatching(
        /^__Host-sid=\S+; Max-Age=604800; Path=\/; HttpOnly; Secure; SameSite=Lax$/,
      ),
    ]);
    await me(cookieOf(response)).expect(200).expect(response.body);
  });

  it.each([
    [
      'e-mail inválido',
      { ...ana, email: 'ana' },
      'email: deve ser um e-mail válido',
    ],
    [
      '11 caracteres',
      { ...ana, password: 'x7K!p2m#Qz9' },
      'password: deve ter de 12 a 128 caracteres',
    ],
    [
      '129 caracteres',
      { ...ana, password: 'x7K!'.padEnd(129, 'praia verde') },
      'password: deve ter de 12 a 128 caracteres',
    ],
    [
      'sem maiúscula',
      { ...ana, password: 'girafa-azul-toca-7' },
      'password: precisa de uma letra maiúscula',
    ],
    [
      'sem minúscula',
      { ...ana, password: 'GIRAFA-AZUL-TOCA-7' },
      'password: precisa de uma letra minúscula',
    ],
    [
      'sem número',
      { ...ana, password: 'Girafa-azul-toca' },
      'password: precisa de um número',
    ],
    [
      'sem caractere especial',
      { ...ana, password: 'Girafa azul toca 7' },
      'password: precisa de um caractere especial, como ! ou @',
    ],
    [
      'com parte do e-mail',
      { ...ana, password: 'Girafa-ANA-azul-7' },
      'password: não pode ter partes do seu e-mail',
    ],
    [
      'muito comum',
      { ...ana, password: 'Senha@123456' },
      'password: é fácil de adivinhar, escolha uma menos comum',
    ],
    [
      'sem senha',
      { email: ana.email },
      'password: deve ter de 12 a 128 caracteres',
    ],
  ])('recusa o cadastro com 400: %s', async (_, body, message) => {
    const response = await post('/auth/sign-up', body).expect(400);

    expect(response.body.message).toEqual([message]);
    if ('password' in body) expect(response.text).not.toContain(body.password);
  });

  it('a senha pode ter espaços, e eles fazem parte dela', async () => {
    const password = ' Praia verde  mesa 7! ';
    await signUp(app, ana.email, password);

    await post('/auth/sign-in', { ...ana, password }).expect(200);
    await post('/auth/sign-in', {
      ...ana,
      password: 'Praia verde mesa 7!',
    }).expect(401);
  });

  it('diz de uma vez tudo o que falta na senha', async () => {
    const { body } = await post('/auth/sign-up', {
      ...ana,
      password: 'curta',
    }).expect(400);

    expect(body.message).toEqual([
      'password: deve ter de 12 a 128 caracteres',
      'password: precisa de uma letra maiúscula',
      'password: precisa de um número',
      'password: precisa de um caractere especial, como ! ou @',
    ]);
  });

  it('um e-mail gigante é recusado sem travar a API', async () => {
    const parts = Array.from({ length: 9000 }, (_, i) => `q${i + 1000}`);
    const start = performance.now();

    const { body } = await post('/auth/sign-up', {
      email: `${parts.join('.')}@x.co`,
      password: `A1!${'qa'.repeat(18_000)}`,
    }).expect(400);

    // Sem o corte, leva segundos; com ele, poucos milésimos.
    expect(performance.now() - start).toBeLessThan(500);
    expect(body.message).toEqual([
      'email: deve ter no máximo 254 caracteres',
      'password: deve ter de 12 a 128 caracteres',
    ]);
  });

  it.each([12, 128])('aceita senha com %i caracteres', async (length) => {
    await post('/auth/sign-up', {
      ...ana,
      password: 'x7K!p2m#Qz9$'.padEnd(length, ' girafa azul toca violino'),
    }).expect(202);

    await signUpDone(app);
    expect(mailbox.assertSent({ to: ana.email }).subject).toMatch(/^Confirme/);
  });

  it('entra com a senha certa, sem diferenciar maiúsculas no e-mail', async () => {
    await signUp(app, ana.email);

    const response = await post('/auth/sign-in', {
      ...ana,
      email: ' Ana@Exemplo.com ',
    }).expect(200);

    expect(response.body.email).toBe(ana.email);
    await me(cookieOf(response)).expect(200);
  });

  it('recusa com 400 a entrada sem senha', async () => {
    const { body } = await post('/auth/sign-in', {
      ...ana,
      password: '',
    }).expect(400);

    expect(body.message).toEqual(['password: é obrigatória']);
  });

  it('dá a mesma resposta sem conta, com a senha errada e sem confirmar', async () => {
    await signUp(app, ana.email);
    const ze = { ...ana, email: 'ze@exemplo.com' };
    await post('/auth/sign-up', ze).expect(202);
    await signUpDone(app);
    mailbox.clear();

    const wrongPassword = await post('/auth/sign-in', {
      ...ana,
      password: 'senha-errada',
    }).expect(401);
    const others = [
      await post('/auth/sign-in', { ...ana, email: 'ninguem@exemplo.com' }),
      await post('/auth/sign-in', ze),
      await post('/auth/sign-in', { ...ze, password: 'senha-errada' }),
    ];

    expect(wrongPassword.body.message).toBe(
      'Não foi possível entrar. Confira o e-mail e a senha. Se você acabou de criar a conta, abra antes o link que enviamos para o seu e-mail',
    );
    for (const response of others) {
      expect(response.status).toBe(401);
      expect(response.body).toEqual(wrongPassword.body);
      expect(response.get('Set-Cookie')).toBeUndefined();
    }
    expect(mailbox.mails).toEqual([]);
  });

  it('na 11ª tentativa com o mesmo e-mail, bloqueia até a senha certa', async () => {
    const cookie = await signUp(app, ana.email);
    for (let attempt = 1; attempt <= 10; attempt++) {
      const email = attempt % 2 ? ana.email : ' ANA@exemplo.com ';
      await post('/auth/sign-in', { email, password: 'errada' }).expect(401);
    }

    const { body } = await post('/auth/sign-in', ana).expect(429);

    expect(body.message).toBe(
      'Muitas tentativas. Espere 15 minutos e tente de novo',
    );
    // Quem já tinha entrado continua, e os outros e-mails também.
    await me(cookie).expect(200);
    await post('/auth/sign-in', {
      ...ana,
      email: 'ze@exemplo.com',
    }).expect(401);
  });

  it('ignora o endereço informado por quem está fora de TRUST_PROXY', async () => {
    await app.close();
    app = await startApp({ TRUST_PROXY: ['203.0.113.7'] });
    try {
      const from = (ip: string) =>
        post('/auth/sign-up', { email: 'invalido' }).set('X-Forwarded-For', ip);
      for (let i = 1; i <= 100; i++) await from(`198.51.100.${i}`).expect(400);

      await from('198.51.100.101').expect(429);
    } finally {
      await app.close();
      app = await startApp();
    }
  });

  it.each(['/auth/sign-up', '/auth/sign-in'])(
    '%s: depois de 100 pedidos do mesmo endereço, bloqueia só ele',
    async (path) => {
      const from = (ip: string, email: string) =>
        post(path, { email }).set('X-Forwarded-For', ip);
      for (let i = 1; i <= 100; i++) {
        await from('203.0.113.1', `invalido-${i}`).expect(400);
      }

      await from('203.0.113.1', 'invalido').expect(429);
      await from('203.0.113.2', 'invalido').expect(400);
    },
  );

  it('depois de sair, o cookie antigo deixa de funcionar', async () => {
    const cookie = await signUp(app, ana.email);
    const other = cookieOf(await post('/auth/sign-in', ana));

    await post('/auth/sign-out').set('Cookie', cookie).expect(204);

    await me(cookie).expect(401);
    await me(other).expect(200); // a sessão de outro navegador continua
  });

  it('sem login, "quem sou eu" e sair respondem 401', async () => {
    await me('').expect(401);
    await me('__Host-sid=inventado').expect(401);
    await post('/auth/sign-out').expect(401);
  });

  it.each([
    ['Origin', 'https://outro-site.com'],
    ['Sec-Fetch-Site', 'cross-site'],
  ])('outro site não consegue criar conta: %s', async (header, value) => {
    await post('/auth/sign-up', ana).set(header, value).expect(403);

    await signUpDone(app);
    expect(await app.get(DataSource).query('SELECT 1 FROM users')).toEqual([]);
    expect(mailbox.mails).toEqual([]);
  });

  it('entrar numa conta antiga não exige senha forte', async () => {
    await app.get(UsersService).register(ana.email, '12345678');
    await app
      .get(DataSource)
      .query('UPDATE users SET "emailVerifiedAt" = now()');

    await post('/auth/sign-in', { ...ana, password: '12345678' }).expect(200);
  });

  it('recusa um pedido feito por outro site, e a sessão continua', async () => {
    const cookie = await signUp(app, ana.email);

    await post('/auth/sign-out')
      .set('Cookie', cookie)
      .set('Origin', 'https://outro-site.com')
      .expect(403);

    await me(cookie).expect(200);
  });

  it('a sessão dura 7 dias, mesmo sem uso, e nem um segundo a mais', async () => {
    const cookie = await signUp(app, ana.email);
    const age = (interval: string) =>
      app.get(DataSource).query(
        `UPDATE sessions SET "createdAt" = "createdAt" - $1::interval,
          "lastActiveAt" = "lastActiveAt" - $1::interval,
          "expiresAt" = "expiresAt" - $1::interval`,
        [interval],
      );

    await age('6 days 23 hours');
    await me(cookie).expect(200);
    await age('1 hour');
    await me(cookie).expect(401);
  });

  it('a sessão continua válida quando o backend reinicia', async () => {
    const cookie = await signUp(app, ana.email);

    await app.close();
    app = await startApp();

    await me(cookie).expect(200);
  });

  it('se a conta deixar de existir, a sessão não vale mais', async () => {
    const cookie = await signUp(app, ana.email);
    await app.get(DataSource).query('DELETE FROM users');

    await me(cookie).expect(401);
  });

  describe('trocar a senha', () => {
    const newPassword = 'Violino-verde-corre-8';
    const change = (cookie: string, body: object) =>
      post('/auth/change-password', body).set('Cookie', cookie);
    const right = { currentPassword: ana.password, newPassword };

    it('a senha nova passa a valer, e a antiga não entra mais', async () => {
      const cookie = await signUp(app, ana.email);

      const response = await change(cookie, right).expect(204);

      expect(response.text).toBe('');
      await post('/auth/sign-in', ana).expect(401);
      await post('/auth/sign-in', { ...ana, password: newPassword }).expect(
        200,
      );
    });

    it('quem trocou continua com um cookie novo, e todos os outros caem', async () => {
      const cookie = await signUp(app, ana.email);
      const other = cookieOf(await post('/auth/sign-in', ana));
      const ze = { ...ana, email: 'ze@exemplo.com' };
      const fromZe = await signUp(app, ze.email);

      const response = await change(cookie, right).expect(204);

      await me(cookieOf(response)).expect(200);
      await me(cookie).expect(401);
      await me(other).expect(401);
      await me(fromZe).expect(200);
      await post('/auth/sign-in', ze).expect(200);
    });

    it.each([
      [
        'senha atual errada',
        { ...right, currentPassword: 'Girafa-azul-toca-8' },
        ['currentPassword: está incorreta'],
      ],
      [
        'senha atual gigante',
        { ...right, currentPassword: 'a'.repeat(129) },
        ['currentPassword: está incorreta'],
      ],
      [
        'sem a senha atual',
        { newPassword },
        ['currentPassword: é obrigatória'],
      ],
      [
        'senha nova igual à atual',
        { ...right, newPassword: ana.password },
        ['newPassword: deve ser diferente da atual'],
      ],
      [
        'sem a senha nova',
        { currentPassword: ana.password },
        ['newPassword: é obrigatória'],
      ],
      [
        'tudo o que falta na senha nova',
        { ...right, newPassword: 'ana' },
        [
          'newPassword: deve ter de 12 a 128 caracteres',
          'newPassword: precisa de uma letra maiúscula',
          'newPassword: precisa de um número',
          'newPassword: precisa de um caractere especial, como ! ou @',
          'newPassword: não pode ter partes do seu e-mail',
        ],
      ],
      [
        'senha nova muito comum',
        { ...right, newPassword: 'Senha@123456' },
        ['newPassword: é fácil de adivinhar, escolha uma menos comum'],
      ],
    ])('recusa com 400, e nada muda: %s', async (_, body, message) => {
      const cookie = await signUp(app, ana.email);

      const response = await change(cookie, body).expect(400);

      expect([response.body.message].flat()).toEqual(message);
      expect(response.get('Set-Cookie')).toBeUndefined();
      await me(cookie).expect(200);
      await post('/auth/sign-in', ana).expect(200);
    });

    it('de duas trocas ao mesmo tempo, só uma vale', async () => {
      const cookie = await signUp(app, ana.email);
      const invader = cookieOf(await post('/auth/sign-in', ana));
      const hasher = app.get(PasswordHasher);
      const hash = hasher.hash.bind(hasher);
      // A segunda troca passa inteira depois de a primeira conferir a senha.
      vi.spyOn(hasher, 'hash').mockImplementationOnce(async (password) => {
        await change(cookie, right).expect(204);
        return hash(password);
      });

      const { body } = await change(invader, {
        ...right,
        newPassword: 'Tambor-roxo-pula-9',
      }).expect(400);

      expect(body.message).toBe('currentPassword: está incorreta');
      await post('/auth/sign-in', { ...ana, password: newPassword }).expect(
        200,
      );
    });

    it('se a pessoa sair no meio da troca, só a sessão nova vale', async () => {
      const cookie = await signUp(app, ana.email);
      const other = cookieOf(await post('/auth/sign-in', ana));
      const hasher = app.get(PasswordHasher);
      const hash = hasher.hash.bind(hasher);
      vi.spyOn(hasher, 'hash').mockImplementationOnce(async (password) => {
        await post('/auth/sign-out').set('Cookie', cookie).expect(204);
        return hash(password);
      });

      const response = await change(cookie, right).expect(204);

      await me(cookieOf(response)).expect(200);
      await me(cookie).expect(401);
      await me(other).expect(401);
      await post('/auth/sign-in', { ...ana, password: newPassword }).expect(
        200,
      );
    });

    it('se não der para encerrar as sessões, a senha não muda', async () => {
      const cookie = await signUp(app, ana.email);
      const sql = (text: string) => app.get(DataSource).query(text);
      await sql(`CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql
        AS $$ BEGIN RAISE EXCEPTION 'falha de teste'; END $$`);
      try {
        await sql(`CREATE TRIGGER refuse BEFORE DELETE ON sessions
          FOR EACH ROW EXECUTE FUNCTION refuse()`);

        await change(cookie, right).expect(500);
      } finally {
        await sql('DROP FUNCTION refuse CASCADE');
      }

      await me(cookie).expect(200);
      await post('/auth/sign-in', ana).expect(200);
    });

    it('conferir as regras da senha nova também tem limite', async () => {
      const cookie = await signUp(app, ana.email);
      for (let attempt = 1; attempt <= 100; attempt++) {
        await change(cookie, { ...right, newPassword: 'curta' }).expect(400);
      }

      await change(cookie, right).expect(429);
    });

    it('na 11ª tentativa da conta, bloqueia até a senha certa', async () => {
      const cookie = await signUp(app, ana.email);
      const wrong = { ...right, currentPassword: 'errada' };
      // Uma senha nova fora das regras não serve para adivinhar: não conta.
      await change(cookie, { ...wrong, newPassword: 'curta' }).expect(400);
      for (let attempt = 1; attempt <= 10; attempt++) {
        // Trocar de aparelho ou de endereço não zera a contagem.
        await change(cookie, wrong)
          .set('X-Forwarded-For', `203.0.113.${attempt}`)
          .expect(400);
      }
      const other = cookieOf(await post('/auth/sign-in', ana).expect(200));

      const { body } = await change(other, right).expect(429);

      expect(body.message).toBe(
        'Muitas tentativas. Espere 15 minutos e tente de novo',
      );
      await me(cookie).expect(200);
      const ze = { ...ana, email: 'ze@exemplo.com' };
      const fromZe = await signUp(app, ze.email);
      await change(fromZe, right).expect(204);
    });

    it('sem login ou a partir de outro site, nada muda', async () => {
      const cookie = await signUp(app, ana.email);

      await post('/auth/change-password', right).expect(401);
      await change(cookie, right)
        .set('Origin', 'https://outro-site.com')
        .expect(403);

      await post('/auth/sign-in', ana).expect(200);
    });
  });

  describe('excluir a conta', () => {
    const ze = { ...ana, email: 'ze@exemplo.com' };
    const remove = (
      cookie: string,
      body: object = { password: ana.password },
    ) => post('/auth/delete-account', body).set('Cookie', cookie);
    const createLink = (cookie: string, code: string) =>
      post('/links', { url: 'https://a.com', code }).set('Cookie', cookie);
    const open = (code: string) => request(app.getHttpServer()).get(`/${code}`);
    const sql = (text: string) => app.get(DataSource).query(text);
    /** Quantas linhas cada tabela tem, e de quem são os links. */
    const everything = async () => ({
      users: await sql('SELECT email FROM users ORDER BY id'),
      sessions: await sql('SELECT "userId" FROM sessions ORDER BY id'),
      links: await sql('SELECT code, "userId", clicks FROM links ORDER BY id'),
      clicks: await sql('SELECT "linkId" FROM clicks ORDER BY id'),
      devices: await sql('SELECT "linkId" FROM link_devices ORDER BY id'),
      failures: await sql('SELECT "linkCode" FROM click_failures ORDER BY id'),
      emailTokens: await sql('SELECT email FROM email_tokens ORDER BY id'),
    });

    const createEmailToken = (email: string) =>
      sql(`INSERT INTO email_tokens
          (id, purpose, "userId", email, "createdAt", "expiresAt")
        SELECT email, 'password-reset', id, email, now(), now() + interval '1 hour'
        FROM users WHERE email = '${email}'`);

    it('apaga tudo o que é da conta, e nada dos outros', async () => {
      const fromZe = await signUp(app, ze.email);
      await createLink(fromZe, 'do-ze').expect(201);
      await sql(
        `INSERT INTO links (code, url) VALUES ('antigo', 'https://a.com')`,
      );
      await open('do-ze').expect(302);
      await open('antigo').expect(302);
      await sql(`INSERT INTO click_failures ("linkCode", message)
        VALUES ('do-ze', 'falhou')`);
      await createEmailToken(ze.email);
      const before = await everything();
      const cookie = await signUp(app, ana.email);
      const other = cookieOf(await post('/auth/sign-in', ana));
      await createLink(cookie, 'da-ana').expect(201);
      await open('da-ana').expect(302);
      await sql(`INSERT INTO click_failures ("linkCode", message)
        VALUES ('da-ana', 'falhou')`);
      await createEmailToken(ana.email);

      const response = await remove(cookie).expect(204);

      expect(response.text).toBe('');
      expect(await everything()).toEqual(before);
      await me(cookie).expect(401);
      await me(other).expect(401);
      await me(fromZe).expect(200);
      await open('da-ana').expect(404);
      await open('do-ze').expect(302);
      await open('antigo').expect(302);
    });

    it('o mesmo e-mail pode criar uma conta nova, vazia', async () => {
      const cookie = await signUp(app, ana.email);
      await createLink(cookie, 'da-ana').expect(201);
      await remove(cookie).expect(204);
      await post('/auth/sign-in', ana).expect(401);

      const again = await signUp(app, ana.email);

      await request(app.getHttpServer())
        .get('/links')
        .set('Cookie', again)
        .expect(200, []);
    });

    it.each([
      ['errada', { password: 'errada' }, 'está incorreta'],
      ['gigante', { password: 'a'.repeat(129) }, 'está incorreta'],
      ['ausente', {}, 'é obrigatória'],
    ])('senha %s: 400, e nada é apagado', async (_, body, message) => {
      const cookie = await signUp(app, ana.email);
      await createLink(cookie, 'da-ana').expect(201);
      const before = await everything();

      const response = await remove(cookie, body).expect(400);

      expect([response.body.message].flat()).toEqual([`password: ${message}`]);
      expect(await everything()).toEqual(before);
    });

    it('se uma parte falhar, nada é apagado', async () => {
      const cookie = await signUp(app, ana.email);
      await createLink(cookie, 'da-ana').expect(201);
      await open('da-ana').expect(302);
      const before = await everything();
      await sql(`CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql
        AS $$ BEGIN RAISE EXCEPTION 'falha de teste'; END $$`);
      try {
        // A conta é a última a ser apagada.
        await sql(`CREATE TRIGGER refuse BEFORE DELETE ON users
          FOR EACH ROW EXECUTE FUNCTION refuse()`);

        await remove(cookie).expect(500);
      } finally {
        await sql('DROP FUNCTION refuse CASCADE');
      }

      expect(await everything()).toEqual(before);
      await me(cookie).expect(200);
    });

    it('um link criado no meio da exclusão não sobra', async () => {
      const cookie = await signUp(app, ana.email);
      await createLink(cookie, 'da-ana').expect(201);
      const waiting = (count: number) =>
        vi.waitFor(async () => {
          const rows = await sql(`SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`);
          expect(rows).toHaveLength(count);
        }, 5000);
      // Prende o link da Ana: a exclusão começa e para no meio.
      const blocker = app.get(DataSource).createQueryRunner();
      await blocker.startTransaction();
      let requests: Promise<request.Response>[];
      try {
        await blocker.query('SELECT 1 FROM links FOR UPDATE');
        const deletion = remove(cookie).then((response) => response);
        await waiting(1);
        const creation = createLink(cookie, 'novo').then(
          (response) => response,
        );
        requests = [deletion, creation];
        await waiting(2);
      } finally {
        await blocker.rollbackTransaction();
        await blocker.release();
      }

      const [deletion, creation] = await Promise.all(requests);

      expect(deletion.status).toBe(204);
      expect(creation.status).toBe(401);
      expect((await everything()).links).toEqual([]);
    });

    it('se a senha mudar enquanto é conferida, nada é apagado', async () => {
      const cookie = await signUp(app, ana.email);
      const invader = cookieOf(await post('/auth/sign-in', ana));
      const newPassword = 'Violino-verde-corre-8';
      const hasher = app.get(PasswordHasher);
      const verify = hasher.verify.bind(hasher);
      vi.spyOn(hasher, 'verify').mockImplementationOnce(async (...args) => {
        const valid = await verify(...args);
        await post('/auth/change-password', {
          currentPassword: ana.password,
          newPassword,
        })
          .set('Cookie', cookie)
          .expect(204);
        return valid;
      });

      await remove(invader).expect(400);

      await post('/auth/sign-in', { ...ana, password: newPassword }).expect(
        200,
      );
    });

    it('as tentativas somam com as da troca de senha', async () => {
      const cookie = await signUp(app, ana.email);
      for (let attempt = 1; attempt <= 5; attempt++) {
        await remove(cookie, { password: 'errada' }).expect(400);
        await post('/auth/change-password', {
          currentPassword: 'errada',
          newPassword: 'Violino-verde-corre-8',
        })
          .set('Cookie', cookie)
          .expect(400);
      }

      await remove(cookie).expect(429);

      await me(cookie).expect(200);
    });

    it('sem login ou a partir de outro site, nada é apagado', async () => {
      const cookie = await signUp(app, ana.email);

      await post('/auth/delete-account', { password: ana.password }).expect(
        401,
      );
      await remove(cookie).set('Origin', 'https://outro-site.com').expect(403);

      await me(cookie).expect(200);
    });
  });

  it('os links curtos continuam públicos', async () => {
    await app
      .get(DataSource)
      .query(`INSERT INTO links (code, url) VALUES ('abc', 'https://a.com')`);

    await request(app.getHttpServer()).get('/abc').expect(302);
    await request(app.getHttpServer()).head('/abc').expect(302);
  });
});
