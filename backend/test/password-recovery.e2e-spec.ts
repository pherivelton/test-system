import { PasswordHasher, PasswordResetService } from '@nestjs/authentication';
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

describe('Recuperar a senha (e2e)', () => {
  const ana = { email: 'ana@exemplo.com', password: 'Girafa-azul-toca-7' };
  const ze = { ...ana, email: 'ze@exemplo.com' };
  const newPassword = 'Violino-verde-corre-8';
  const invalidLink = 'token: este link não serve mais, peça outro';
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await startApp();
  });

  beforeEach(async () => {
    await resetApp(app);
    await signUp(app, ana.email);
    mailbox.clear();
  });

  afterEach(async () => {
    await sending();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  afterAll(async () => {
    await app.close();
  });

  const post = (path: string, body?: object) =>
    request(app.getHttpServer()).post(path).send(body);
  const me = (cookie: string) =>
    request(app.getHttpServer()).get('/auth/me').set('Cookie', cookie);
  const signIn = async (account: object) =>
    cookieOf(await post('/auth/sign-in', account).expect(200));
  /** O envio acontece depois da resposta. */
  const sending = () => app.get(PasswordResetService).onModuleDestroy();
  const forgot = async (email: string) => {
    const response = await post('/auth/forgot-password', { email });
    await sending();
    return response;
  };
  const newToken = async (email = ana.email) => {
    await forgot(email);
    return mailbox.assertSent({ to: email }).link().hash.slice(1);
  };
  const reset = (token: string, password = newPassword) =>
    post('/auth/reset-password', { token, password });

  it('o link do e-mail troca a senha e encerra todas as sessões', async () => {
    const sessions = [await signIn(ana), await signIn(ana)];
    const fromZe = await signUp(app, ze.email);
    const confirmedAt = () =>
      app
        .get(DataSource)
        .query('SELECT id, "emailVerifiedAt" FROM users ORDER BY id');
    const before = await confirmedAt();

    const response = await reset(await newToken()).expect(204);

    expect(await confirmedAt()).toEqual(before);
    expect(response.text).toBe('');
    expect(response.get('Set-Cookie')).toBeUndefined();
    for (const cookie of sessions) await me(cookie).expect(401);
    await me(fromZe).expect(200);
    await post('/auth/sign-in', ana).expect(401);
    await signIn({ ...ana, password: newPassword });
    await signIn(ze);
  });

  it('o e-mail tem texto e HTML, e o código vem depois de #', async () => {
    await forgot(ana.email);

    const { text, html, subject } = mailbox.assertSent({ to: ana.email });
    expect(subject).toBe('Crie outra senha no linkurto');
    for (const body of [text, html]) {
      expect(body).toMatch(
        /http:\/\/localhost:3000\/nova-senha#[\w-]{43}(?![\w-])/,
      );
      expect(body).toContain('1 hora');
      expect(body).not.toContain('token');
      expect(body).not.toContain(ana.email);
    }
  });

  it('responde igual com ou sem conta, e só quem tem recebe', async () => {
    const [known, unknown] = [
      await forgot(ana.email),
      await forgot('ninguem@exemplo.com'),
    ];

    const visible = ({ status, text, headers }: request.Response) => {
      const { date: _, ...rest } = headers as Record<string, string>;
      return { status, text, rest };
    };
    expect(known.status).toBe(202);
    expect(known.text).toBe('');
    expect(visible(unknown)).toEqual(visible(known));
    expect(mailbox.mails).toHaveLength(1);
  });

  it('não diferencia maiúsculas, e envia para o e-mail da conta', async () => {
    await forgot(' ANA@Exemplo.com ');
    mailbox.assertSent({ to: ana.email });
  });

  it('o link vale uma vez só, mesmo com dois usos ao mesmo tempo', async () => {
    const token = await newToken();

    const responses = await Promise.all([reset(token), reset(token)]);

    expect(responses.map(({ status }) => status).sort((a, b) => a - b)).toEqual(
      [204, 400],
    );
    const { body } = await reset(token).expect(400);
    expect(body.message).toBe(invalidLink);
  });

  it('o link vale por 1 hora', async () => {
    const [first, second] = [await newToken(), await newToken()];
    const now = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });

    vi.setSystemTime(now + 60 * 60 * 1000 + 1000);
    const { body } = await reset(first).expect(400);
    expect(body.message).toBe(invalidLink);

    vi.setSystemTime(now + 59 * 60 * 1000);
    await reset(second).expect(204);
  });

  it.each([
    ['curta', 'Girafa-7', 'deve ter de 12 a 128 caracteres'],
    [
      'gigante',
      'Girafa-7'.padEnd(5000, 'praia verde'),
      'deve ter de 12 a 128 caracteres',
    ],
    [
      'com parte do e-mail',
      'Girafa-ANA-azul-7',
      'não pode ter partes do seu e-mail',
    ],
    [
      'muito comum',
      'Senha@123456',
      'é fácil de adivinhar, escolha uma menos comum',
    ],
  ])('senha %s: 400, e o link continua valendo', async (_, bad, message) => {
    const token = await newToken();
    const cookie = await signIn(ana);

    const { body } = await reset(token, bad).expect(400);

    expect(body.message).toEqual([`password: ${message}`]);
    await me(cookie).expect(200);
    await signIn(ana);
    await reset(token).expect(204);
  });

  it.each([
    ['inventado', { token: 'a'.repeat(43) }, invalidLink],
    ['fora do formato', { token: 'abc' }, invalidLink],
    ['vazio', { token: '' }, 'token: é obrigatório'],
    ['ausente', {}, 'token: é obrigatório'],
  ])('link %s: 400, e nada muda', async (_, body, message) => {
    const response = await post('/auth/reset-password', {
      ...body,
      password: newPassword,
    }).expect(400);

    expect([response.body.message].flat()).toEqual([message]);
    await signIn(ana);
  });

  it('o link de confirmar o e-mail não serve para trocar a senha', async () => {
    await post('/auth/sign-up', ze).expect(202);
    await signUpDone(app);
    const token = mailbox.assertSent({ to: ze.email }).link().hash.slice(1);

    const { body } = await reset(token).expect(400);

    expect(body.message).toBe(invalidLink);
    // E ele continua valendo para confirmar.
    await post('/auth/confirm-email', { ...ze, token }).expect(200);
  });

  it('recusa com 400 um pedido com e-mail inválido', async () => {
    const response = await forgot('ana');
    expect(response.status).toBe(400);
    expect(response.body.message).toEqual(['email: deve ser um e-mail válido']);
  });

  it('no banco fica só o hash do código', async () => {
    const token = await newToken();

    const rows = await app
      .get(DataSource)
      .query<object[]>('SELECT * FROM email_tokens');

    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it('trocar a senha invalida os links pedidos antes', async () => {
    const [first, second] = [await newToken(), await newToken()];
    await reset(second).expect(204);
    await reset(first, 'Tambor-roxo-pula-9').expect(400);

    const third = await newToken();
    await post('/auth/change-password', {
      currentPassword: newPassword,
      newPassword: ana.password,
    })
      .set('Cookie', await signIn({ ...ana, password: newPassword }))
      .expect(204);
    const { body } = await reset(third).expect(400);

    expect(body.message).toBe(invalidLink);
    await signIn(ana);
  });

  it('se a senha mudar enquanto o link é usado, vale a outra troca', async () => {
    const [first, second] = [await newToken(), await newToken()];
    const hasher = app.get(PasswordHasher);
    const hash = hasher.hash.bind(hasher);
    // A outra troca passa inteira depois de o link ser conferido.
    vi.spyOn(hasher, 'hash').mockImplementationOnce(async (password) => {
      await reset(second).expect(204);
      return hash(password);
    });

    const { body } = await reset(first, 'Tambor-roxo-pula-9').expect(400);

    expect(body.message).toBe(invalidLink);
    await signIn({ ...ana, password: newPassword });
  });

  it('o 4º pedido do mesmo e-mail na hora é recusado, com ou sem conta', async () => {
    const messages: unknown[] = [];
    for (const email of [ana.email, 'ninguem@exemplo.com']) {
      for (let i = 0; i < 3; i++) {
        expect((await forgot(email)).status).toBe(202);
      }
      const { status, body } = await forgot(email);
      expect(status).toBe(429);
      messages.push(body.message);
    }

    expect(messages[0]).toBe('Muitos pedidos. Espere 1 hora e tente de novo');
    expect(messages[1]).toBe(messages[0]);
    expect(mailbox.mails).toHaveLength(3);
  });

  it('cada endereço faz no máximo 10 pedidos por hora', async () => {
    const forgotFrom = (ip: string, email: string) =>
      post('/auth/forgot-password', { email }).set('X-Forwarded-For', ip);
    for (let i = 0; i < 10; i++) {
      await forgotFrom('203.0.113.1', `pessoa${i}@exemplo.com`).expect(202);
    }

    await forgotFrom('203.0.113.1', ana.email).expect(429);
    await forgotFrom('203.0.113.2', ana.email).expect(202);
  });

  it('gravar a senha nova tem limite por endereço', async () => {
    for (let i = 0; i < 100; i++) await reset('').expect(400);
    await reset('').expect(429);
  });
});
