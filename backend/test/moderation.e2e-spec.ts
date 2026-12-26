import { PasswordHasher, PasswordResetService } from '@nestjs/authentication';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { UsersService } from '../src/auth/users.service.js';
import type { Link } from '../src/links/link.entity.js';
import {
  cookieOf,
  mailbox,
  resetApp,
  signUp,
  signUpDone,
  startApp,
} from './start-app.js';

describe('Controle de abuso (e2e)', () => {
  const ana = { email: 'ana@exemplo.com', password: 'Girafa-azul-toca-7' };
  const newPassword = 'Violino-verde-corre-8';
  const BLOCKED = 'Esta conta foi bloqueada';
  let app: NestExpressApplication;
  let cookie: string;
  let link: Link;

  beforeAll(async () => {
    app = await startApp({ WEB_URL: 'https://linkurto.exemplo' });
  });

  beforeEach(async () => {
    await resetApp(app);
    cookie = await signUp(app, ana.email);
    link = await createLink('golpe');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const post = (path: string, body?: object, as = '') =>
    http().post(path).set('Cookie', as).send(body);
  const createLink = async (code: string, as = cookie): Promise<Link> => {
    const url = 'https://nestjs.com';
    const { body } = await post('/links', { url, code }, as).expect(201);
    return body as Link;
  };
  const links = async (as = cookie): Promise<Link[]> => {
    const { body } = await http().get('/links').set('Cookie', as).expect(200);
    return body as Link[];
  };
  const edit = (id = link.id, as = cookie) =>
    http()
      .patch(`/links/${id}`)
      .set('Cookie', as)
      .send({ url: 'https://inocente.com' });
  const remove = (id = link.id, as = cookie) =>
    http().delete(`/links/${id}`).set('Cookie', as);
  const open = (code = link.code) => http().get(`/${code}`);
  const signIn = (password = ana.password) =>
    post('/auth/sign-in', { ...ana, password });
  const deleteAccount = (as = cookie) =>
    post('/auth/delete-account', { password: ana.password }, as);
  const sql = <T = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<T[]> => app.get(DataSource).query(text, values);
  const register = async (body: object) => {
    await post('/auth/sign-up', body).expect(202);
    await signUpDone(app);
  };
  const forgot = async () => {
    await post('/auth/forgot-password', { email: ana.email }).expect(202);
    await app.get(PasswordResetService).onModuleDestroy();
  };
  const lastToken = () =>
    mailbox.assertSent({ to: ana.email }).link().hash.slice(1);

  /** Roda o comando como o terminal: devolve o que ele escreve e se deu certo. */
  const moderate = async (...args: string[]) => {
    const lines: string[] = [];
    const write = (text: string) => void lines.push(text);
    const log = vi.spyOn(console, 'log').mockImplementation(write);
    const error = vi.spyOn(console, 'error').mockImplementation(write);
    const { argv, exitCode } = process;
    process.argv = ['node', 'moderate', ...args];
    process.exitCode = undefined;
    try {
      vi.resetModules();
      await import('../src/moderate.js');
      return { ok: process.exitCode === undefined, output: lines.join('\n') };
    } finally {
      process.argv = argv;
      process.exitCode = exitCode;
      log.mockRestore();
      error.mockRestore();
    }
  };
  const run = async (command: string, target: string) => {
    const { ok, output } = await moderate(command, target);
    expect({ ok, output }).toEqual({ ok: true, output: expect.any(String) });
    return output;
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

  /** Faz o pedido com a mudança ainda aberta no banco, e só depois a grava. */
  const duringChange = async (
    change: string,
    send: () => PromiseLike<request.Response>,
  ): Promise<request.Response> => {
    const blocker = app.get(DataSource).createQueryRunner();
    await blocker.startTransaction();
    try {
      await blocker.query(change);
      const response = Promise.resolve(send());
      await vi.waitFor(async () => {
        const waiting = await sql(`SELECT 1 FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`);
        expect(waiting).toHaveLength(1);
      }, 5000);
      await blocker.commitTransaction();
      return await response;
    } finally {
      if (blocker.isTransactionActive) await blocker.rollbackTransaction();
      await blocker.release();
    }
  };

  describe('link desativado', () => {
    const DISABLE = 'UPDATE links SET "disabledAt" = now()';

    it('responde 410, sem redirecionar, contar nem registrar', async () => {
      await open().expect(302);
      await run('disable-link', link.code);

      const response = await open()
        .expect(410)
        .expect('Cache-Control', 'no-store')
        .expect({
          statusCode: 410,
          message: 'Link desativado',
          error: 'Gone',
        });
      expect(response.get('Location')).toBeUndefined();
      expect(response.get('Set-Cookie')).toBeUndefined();
      const head = await http().head(`/${link.code}`).expect(410);
      expect(head.get('Location')).toBeUndefined();

      expect(await sql('SELECT clicks FROM links')).toEqual([{ clicks: 1 }]);
      expect(await sql('SELECT 1 FROM clicks')).toHaveLength(1);
      expect(await sql('SELECT 1 FROM link_devices')).toHaveLength(1);
      expect(await sql('SELECT 1 FROM click_failures')).toEqual([]);
    });

    it('o navegador mostra uma página que leva à denúncia, sem o destino', async () => {
      await run('disable-link', link.code);

      const { text } = await open()
        .set('Accept', 'text/html')
        .expect(410)
        .expect('Content-Type', /^text\/html; charset=utf-8/);

      expect(text).toContain('Este link foi desativado');
      expect(text).toContain('href="https://linkurto.exemplo/denunciar"');
      expect(text).not.toContain('nestjs.com');
    });

    it('a dona o vê desativado, mas não o edita nem exclui', async () => {
      await run('disable-link', link.code);
      const message =
        'Este link foi desativado por quem administra o linkurto e não pode ser editado nem excluído';

      expect((await edit().expect(409)).body.message).toBe(message);
      expect((await remove().expect(409)).body.message).toBe(message);

      expect(await links()).toEqual([
        { ...link, disabledAt: expect.any(String) },
      ]);
      const ze = await signUp(app, 'ze@exemplo.com');
      await edit(link.id, ze).expect(404);
      await remove(link.id, ze).expect(404);
    });

    it.each([
      ['editar', () => edit()],
      ['excluir', () => remove()],
    ])(
      '%s no instante em que ele é desativado responde 409',
      async (_, send) => {
        const { status } = await duringChange(DISABLE, send);

        expect(status).toBe(409);
        expect(await links()).toEqual([
          { ...link, disabledAt: expect.any(String) },
        ]);
      },
    );

    it('um clique que chega no instante em que ele é desativado não conta', async () => {
      const { status } = await duringChange(DISABLE, () => open());

      expect(status).toBe(410);
      expect(await links()).toEqual([expect.objectContaining({ clicks: 0 })]);
    });

    it('mesmo expirado, aparece como desativado', async () => {
      await run('disable-link', link.code);
      await sql('UPDATE links SET "expiresAt" = now()');

      const { body } = await open().expect(410);

      expect(body.message).toBe('Link desativado');
    });

    it('sem a conta, sobram só o código, a URL e as datas, e o código continua preso', async () => {
      await open().expect(302);
      await createLink('comum');
      await edit().expect(200);
      await sql(`INSERT INTO click_failures ("linkCode", message)
        VALUES ('golpe', 'falhou')`);
      await run('disable-link', link.code);
      const [before] = await sql('SELECT * FROM links WHERE code = $1', [
        link.code,
      ]);

      await deleteAccount().expect(204);

      expect(await sql('SELECT * FROM links')).toEqual([
        { ...before, clicks: 0, userId: null },
      ]);
      for (const table of ['clicks', 'link_devices', 'click_failures']) {
        expect(await sql(`SELECT 1 FROM ${table}`)).toEqual([]);
      }
      await open().expect(410);
      const ze = await signUp(app, 'ze@exemplo.com');
      const again = { url: 'https://a.com', code: link.code };
      await post('/links', again, ze).expect(409);
      expect(await moderate('enable-link', link.code)).toEqual({
        ok: false,
        output:
          'O link golpe não tem dono, porque a conta foi excluída ou é de antes do login, e não pode ser reativado.',
      });
      await open().expect(410);
    });

    it('desativado no meio da exclusão da conta, ele fica', async () => {
      await createLink('comum');

      const { status } = await duringChange(
        `${DISABLE} WHERE code = 'golpe'`,
        () => deleteAccount(),
      );

      expect(status).toBe(204);
      expect(await sql('SELECT code, "userId" FROM links')).toEqual([
        { code: 'golpe', userId: null },
      ]);
    });

    it('reativado no meio da exclusão da conta, ele não volta ao ar', async () => {
      await run('disable-link', link.code);

      const { status } = await duringChange(
        `UPDATE links SET "disabledAt" = NULL;
          INSERT INTO clicks ("linkId") VALUES (${link.id})`,
        () => deleteAccount(),
      );

      expect(status).toBe(204);
      await open().expect(410);
      // Nem o clique que chegou nesse meio tempo fica guardado.
      expect(await sql('SELECT 1 FROM clicks')).toEqual([]);
    });

    it('reativado, volta como estava', async () => {
      await open().expect(302);
      const before = await links();
      await run('disable-link', link.code);

      await run('enable-link', link.code);

      expect(await links()).toEqual(before);
      await open().expect(302);
      await edit().expect(200);
      await remove().expect(204);
    });
  });

  describe('conta bloqueada', () => {
    const disable = () => run('disable-account', ana.email);

    it('a sessão cai, e só a senha certa mostra o bloqueio', async () => {
      const other = cookieOf(await signIn().expect(200));

      await disable();

      expect(await sql('SELECT 1 FROM sessions')).toEqual([]);
      for (const session of [cookie, other]) {
        await http().get('/links').set('Cookie', session).expect(401);
      }
      const response = await signIn().expect(403);
      expect(response.body.message).toBe(BLOCKED);
      expect(response.get('Set-Cookie')).toBeUndefined();
      const wrong = await signIn('errada').expect(401);
      const unknown = await post('/auth/sign-in', {
        ...ana,
        email: 'ninguem@exemplo.com',
      }).expect(401);
      expect(wrong.body).toEqual(unknown.body);
    });

    it('os links dela respondem 410, e os dos outros não', async () => {
      const ze = await signUp(app, 'ze@exemplo.com');
      await createLink('do-ze', ze);
      await sql(
        `INSERT INTO links (code, url) VALUES ('antigo', 'https://a.com')`,
      );

      await disable();

      const { body } = await open().expect(410);
      expect(body.message).toBe('Link desativado');
      await http().head(`/${link.code}`).expect(410);
      expect(await sql('SELECT 1 FROM clicks')).toEqual([]);
      await open('do-ze').expect(302);
      await open('antigo').expect(302);
    });

    it('desbloqueada, tem os links de volta, menos os desativados um a um', async () => {
      await createLink('comum');
      await run('disable-link', link.code);
      await disable();
      await open('comum').expect(410);

      await run('enable-account', ana.email);

      await open('comum').expect(302);
      await open().expect(410);
      await http().get('/links').set('Cookie', cookie).expect(401);
      expect(await links(cookieOf(await signIn().expect(200)))).toHaveLength(2);
    });

    it.each([
      ['enquanto dura', async () => {}],
      ['nem depois do desbloqueio', () => run('enable-account', ana.email)],
    ])(
      'uma entrada em andamento no bloqueio não vale %s',
      async (_, before) => {
        afterVerify(disable);
        const session = cookieOf(await signIn().expect(200));
        // Foi gravada depois de o bloqueio apagar as outras.
        expect(await sql('SELECT 1 FROM sessions')).toHaveLength(1);

        await before();

        await http().get('/auth/me').set('Cookie', session).expect(401);
      },
    );

    it.each([
      ['editar', () => edit()],
      ['excluir', () => remove()],
    ])('%s um link em andamento no bloqueio não muda nada', async (_, send) => {
      // O bloqueio chega depois de a sessão ser lida e antes de o link mudar.
      const users = app.get(UsersService);
      const findById = users.findById.bind(users);
      vi.spyOn(users, 'findById').mockImplementationOnce(async (id) => {
        const account = await findById(id);
        await disable();
        return account;
      });

      await send().expect(409);

      expect(await sql('SELECT code, url FROM links')).toEqual([
        { code: link.code, url: link.url },
      ]);
    });

    it.each([
      ['trocar a senha', '/auth/change-password'],
      ['excluir a conta', '/auth/delete-account'],
    ])('%s em andamento no bloqueio não faz nada', async (_, path) => {
      const everything = async () => [
        await sql('SELECT email, "passwordHash" FROM users'),
        await sql('SELECT code, "userId" FROM links'),
      ];
      const before = await everything();
      afterVerify(disable);

      const { status } = await post(
        path,
        {
          password: ana.password,
          currentPassword: ana.password,
          newPassword,
        },
        cookie,
      );

      expect(status).toBeGreaterThanOrEqual(400);
      expect(status).toBeLessThan(500);
      expect(await everything()).toEqual(before);
    });

    it('recuperar a senha responde igual, sem enviar e-mail nem trocar a senha', async () => {
      await forgot();
      const token = lastToken();
      mailbox.clear();
      await disable();

      await forgot();
      await post('/auth/reset-password', {
        token,
        password: newPassword,
      }).expect(400);

      expect(mailbox.mails).toEqual([]);
      await signIn().expect(403);
      await signIn(newPassword).expect(401);
    });

    it('uma recuperação em andamento no bloqueio não troca a senha', async () => {
      await forgot();
      const token = lastToken();
      const hasher = app.get(PasswordHasher);
      const hash = hasher.hash.bind(hasher);
      vi.spyOn(hasher, 'hash').mockImplementationOnce(async (password) => {
        await disable();
        return hash(password);
      });

      await post('/auth/reset-password', {
        token,
        password: newPassword,
      }).expect(400);

      await signIn(newPassword).expect(401);
    });

    describe('sem o e-mail confirmado', () => {
      beforeEach(async () => {
        await resetApp(app);
        await register(ana);
      });

      const confirm = (token: string) =>
        post('/auth/confirm-email', { ...ana, token });
      const account = () =>
        sql('SELECT "passwordHash", "emailVerifiedAt" FROM users');

      it('nem o link nem outro cadastro dão acesso, e a senha certa mostra o bloqueio', async () => {
        const token = lastToken();
        const before = await account();
        await disable();
        mailbox.clear();

        const { body } = await confirm(token).expect(403);
        expect(body.message).toBe(BLOCKED);
        await register({ ...ana, password: newPassword });

        // Chega só o aviso de que a conta existe.
        expect(mailbox.mails.map(({ subject }) => subject)).toEqual([
          'Você já tem uma conta no linkurto',
        ]);
        expect(await account()).toEqual(before);
        await signIn().expect(403);
        await signIn(newPassword).expect(401);
      });

      it('uma confirmação em andamento no bloqueio não vale', async () => {
        const token = lastToken();
        const before = await account();
        afterVerify(disable);

        await confirm(token).expect(401);

        expect(await account()).toEqual(before);
      });

      it('a limpeza não apaga a conta, para o e-mail não ficar livre', async () => {
        await register({ ...ana, email: 'ze@exemplo.com' });
        await disable();
        await sql(`UPDATE users SET "createdAt" = now() - interval '30 days'`);
        await sql('DELETE FROM email_tokens');

        const other = await startApp();
        try {
          await expect
            .poll(() => sql('SELECT email FROM users'))
            .toEqual([{ email: ana.email }]);
        } finally {
          await other.close();
        }
      });
    });
  });

  describe('comandos', () => {
    const state = async () => [
      await sql('SELECT * FROM links ORDER BY id'),
      await sql('SELECT * FROM users ORDER BY id'),
      await sql('SELECT * FROM sessions ORDER BY id'),
    ];

    it('show-link mostra o link e a conta, sem mudar nada', async () => {
      await open().expect(302);
      await sql(`UPDATE links SET "createdAt" = '2026-12-01T03:00:00Z'`);
      const before = await state();

      expect((await run('show-link', link.code)).split('\n')).toEqual([
        'URL: https://nestjs.com',
        'Site que abre: nestjs.com',
        'Criado em: 01/12/2026, 00:00:00',
        'URL trocada em: nunca',
        'Cliques: 1',
        'Link desativado em: não está',
        'Conta: ana@exemplo.com',
        'Conta bloqueada em: não está',
      ]);
      expect(await state()).toEqual(before);
    });

    it.each([
      ['https://www.b\u0430nco.com.br/conta', 'www.xn--bnco-53d.com.br'],
      ['https://golpe.com\\@banco.com.br/', 'golpe.com'],
      ['https://banco.com.br\u2044conta@golpe.com/', 'golpe.com'],
    ])('show-link de %s mostra o site que abre: %s', async (url, host) => {
      await sql('UPDATE links SET url = $1', [url]);

      const lines = (await run('show-link', link.code)).split('\n');

      expect(lines[1]).toBe(`Site que abre: ${host}`);
    });

    it('show-link mostra a troca da URL e os bloqueios', async () => {
      await sql(`UPDATE links SET "urlChangedAt" = '2026-12-02T03:00:00Z',
        "disabledAt" = '2026-12-03T03:00:00Z'`);
      await sql(`UPDATE users SET "disabledAt" = '2026-12-04T03:00:00Z'`);

      expect((await run('show-link', link.code)).split('\n')).toEqual(
        expect.arrayContaining([
          'URL trocada em: 02/12/2026, 00:00:00',
          'Link desativado em: 03/12/2026, 00:00:00',
          'Conta bloqueada em: 04/12/2026, 00:00:00',
        ]),
      );
    });

    it('show-link de um link sem dono diz que ele não tem conta', async () => {
      await sql('UPDATE links SET "userId" = NULL');

      const lines = (await run('show-link', link.code)).split('\n');

      expect(lines.at(-1)).toBe('Conta: nenhuma');
    });

    it('os caracteres que mexem no terminal ou escondem texto aparecem escritos', async () => {
      const url = 'https://a.com/\x1b[2J\r\x9b1m\u202emoc.\u200bé';
      await sql('UPDATE links SET url = $1', [url]);

      const [line] = (await run('show-link', link.code)).split('\n');

      expect(line).toBe(
        'URL: https://a.com/\\u{1b}[2J\\u{d}\\u{9b}1m\\u{202e}moc.\\u{200b}é',
      );
      // O código e o e-mail também podem vir colados de uma denúncia.
      for (const command of ['show-link', 'enable-account']) {
        const { output } = await moderate(command, '\x1b[2J');
        expect(output).toMatch(/ \\u\{1b\}\[2J\.$/);
      }
    });

    it.each([
      ['disable-link', 'enable-link', 'golpe', 'links'],
      ['disable-account', 'enable-account', 'ANA@exemplo.com', 'users'],
    ])(
      '%s e %s dizem o resultado, e repetir não muda a data',
      async (disable, enable, target, table) => {
        const disabledAt = async () =>
          (await sql(`SELECT "disabledAt" FROM ${table}`))[0].disabledAt;

        const first = await run(disable, target);
        const date = await disabledAt();
        expect(date).toBeInstanceOf(Date);
        expect(first).toMatch(/desde \d\d\/\d\d\/\d{4}, \d\d:\d\d:\d\d\.$/);
        expect(await run(disable, target)).toBe(first);
        expect(await disabledAt()).toEqual(date);

        const enabled = await run(enable, target);
        expect(await run(enable, target)).toBe(enabled);
        expect(await disabledAt()).toBeNull();
      },
    );

    it('enable-link avisa quando a conta continua bloqueada', async () => {
      await run('disable-link', link.code);
      await run('disable-account', ana.email);

      expect(await run('enable-link', link.code)).toBe(
        'O link golpe não está desativado, mas continua fora do ar: a conta dele está bloqueada.',
      );
    });

    it.each([
      ['show-link', 'nada', 'Não existe um link com o código nada.'],
      ['disable-link', 'GOLPE', 'Não existe um link com o código GOLPE.'],
      ['enable-link', 'nada', 'Não existe um link com o código nada.'],
      ['disable-account', 'x@a.com', 'Não existe uma conta com x@a.com.'],
      ['enable-account', 'x@a.com', 'Não existe uma conta com x@a.com.'],
    ])('%s %s diz que não existe, e nada muda', async (...args) => {
      const before = await state();

      expect(await moderate(args[0], args[1])).toEqual({
        ok: false,
        output: args[2],
      });

      expect(await state()).toEqual(before);
    });

    it.each([
      ['nenhum comando', []],
      ['um comando que não existe', ['apagar', 'golpe']],
      ['um nome que todo objeto tem', ['constructor', 'golpe']],
      ['falta o código', ['disable-link']],
      ['argumento a mais', ['disable-link', 'golpe', 'comum']],
    ])('com %s, mostra como usar, e nada muda', async (_, args) => {
      const before = await state();

      const { ok, output } = await moderate(...args);

      expect(ok).toBe(false);
      expect(output).toContain('npm run moderate -- show-link <código>');
      expect(await state()).toEqual(before);
    });
  });
});
