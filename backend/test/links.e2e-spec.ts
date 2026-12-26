import { GoneException, Logger, NotFoundException } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { getRepositoryToken } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, type Repository } from 'typeorm';
import { Link } from '../src/links/link.entity.js';
import { LinksService } from '../src/links/links.service.js';
import { resetApp, signUp, startApp } from './start-app.js';

describe('Links (e2e)', () => {
  let app: NestExpressApplication;
  // Duas pessoas logadas, cada uma com o próprio cookie.
  let ana: ReturnType<typeof request.agent>;
  let ze: ReturnType<typeof request.agent>;

  beforeAll(async () => {
    app = await startApp();
  });

  beforeEach(async () => {
    await resetApp(app);
    ana = await signIn('ana@exemplo.com');
    ze = await signIn('ze@exemplo.com');
  });

  afterAll(async () => {
    await app.close();
  });

  const signIn = async (email: string) => {
    const cookie = await signUp(app, email);
    expect(cookie).not.toBe('');
    return request.agent(app.getHttpServer()).set('Cookie', cookie);
  };

  const createLink = async (url: string, person = ana): Promise<Link> => {
    const { body } = await person.post('/links').send({ url }).expect(201);
    return body as Link;
  };

  it.each(['/links', '/nada12', '/'])(
    'GET %s leva os cabeçalhos de segurança e não revela o framework',
    async (path) => {
      const response = await request(app.getHttpServer())
        .get(path)
        .set('Accept', 'text/html');

      expect(response.get('Content-Security-Policy')).toContain(
        "frame-ancestors 'none'",
      );
      expect(response.get('X-Content-Type-Options')).toBe('nosniff');
      expect(response.get('X-Powered-By')).toBeUndefined();
    },
  );

  it('cria um link com código curto', async () => {
    const link = await createLink('https://nestjs.com/docs?a=1');

    expect(link).toEqual({
      id: expect.any(Number),
      code: expect.stringMatching(/^[A-Za-z0-9]{6}$/),
      url: 'https://nestjs.com/docs?a=1',
      clicks: 0,
      createdAt: expect.any(String),
      expiresAt: null,
      urlChangedAt: null,
      disabledAt: null,
    });
  });

  it.each([
    ['sem url', {}],
    ['texto que não é URL', { url: 'nestjs' }],
    ['protocolo perigoso', { url: 'javascript:alert(1)' }],
    ['URL longa demais', { url: `https://a.com/${'a'.repeat(2048)}` }],
    ['caractere nulo', { url: 'https://a.com/\0' }],
  ])('rejeita com 400: %s', async (_, body) => {
    await ana.post('/links').send(body).expect(400);
  });

  describe('limite de criação', () => {
    const create = (body: object = { url: 'https://nestjs.com' }) =>
      ana.post('/links').send(body);

    afterEach(() => {
      vi.useRealTimers();
    });

    it('de 40 pedidos ao mesmo tempo, cria 30, e só essa conta espera', async () => {
      // Um pedido inválido não gasta o limite.
      for (const body of [{}, { url: 'nestjs' }])
        await create(body).expect(400);

      const responses = await Promise.all(
        Array.from({ length: 40 }, () => create()),
      );

      const refused = responses.filter(({ status }) => status === 429);
      expect(refused).toHaveLength(10);
      expect(refused[0].body.message).toBe(
        'Você já criou 30 links na última hora. Espere um pouco e tente de novo',
      );
      const { body: links } = await ana.get('/links').expect(200);
      expect(links).toHaveLength(30);
      const { id, code } = (links as Link[])[0];
      await ana
        .patch(`/links/${id}`)
        .send({ url: 'https://a.com' })
        .expect(200);
      await request(app.getHttpServer()).get(`/${code}`).expect(302);
      await ana.delete(`/links/${id}`).expect(204);
      // Excluir não devolve a vez.
      await create().expect(429);
      await createLink('https://nestjs.com', ze);
    });

    it('um código já usado conta, e uma hora depois dá para criar de novo', async () => {
      const taken = { url: 'https://nestjs.com', code: 'promo' };
      await create(taken).expect(201);
      for (let i = 1; i < 30; i++) await create(taken).expect(409);
      await create().expect(429);

      const now = Date.now();
      vi.useFakeTimers({ toFake: ['Date'], now: now + 59 * 60_000 });
      await create().expect(429);
      vi.setSystemTime(now + 60 * 60_000);
      await create().expect(201);
    });
  });

  describe('código próprio', () => {
    const create = (code: unknown, person = ana) =>
      person.post('/links').send({ url: 'https://nestjs.com', code });

    it.each(['abc', 'meu-curso', '2026', 'a--b', 'a'.repeat(30)])(
      'cria o link com o código escolhido, que redireciona: %s',
      async (code) => {
        const { body } = await create(code).expect(201);

        expect(body.code).toBe(code);
        await request(app.getHttpServer())
          .get(`/${code}`)
          .expect(302)
          .expect('Location', 'https://nestjs.com');
      },
    );

    it.each([
      ['curto demais', 'ab'],
      ['longo demais', 'a'.repeat(31)],
      ['com maiúscula', 'Promo'],
      ['com acento', 'promoção'],
      ['com espaço', 'meu curso'],
      ['com barra', 'meu/curso'],
      ['com ponto', 'favicon.ico'],
      ['com quebra de linha no fim', 'promo\n'],
      ['com hífen no começo', '-promo'],
      ['com hífen no fim', 'promo-'],
      ['vazio', ''],
      ['que não é texto', 123],
    ])('recusa com 400 um código %s', async (_, code) => {
      const { body } = await create(code).expect(400);

      expect(body.message).toEqual([expect.stringMatching(/^code: /)]);
    });

    it('recusa com 400 todo nome usado por uma rota da API', async () => {
      const { stack } = app.getHttpAdapter().getInstance().router as {
        stack: { route?: { path: string } }[];
      };
      const names = new Set(
        stack.map(({ route }) => /^\/([\w-]+)/.exec(route?.path ?? '')?.[1]),
      );
      names.delete(undefined);
      expect([...names]).toEqual(expect.arrayContaining(['auth', 'links']));

      for (const name of names) await create(name).expect(400);
    });

    it.each([
      'admin',
      'api',
      'confirmar-email',
      'conta',
      'criar-conta',
      'denunciar',
      'entrar',
      'esqueci-a-senha',
      'login',
      'nova-senha',
      'privacidade',
      'senha',
      'suporte',
    ])(
      'recusa com 400 um nome que parece página do sistema: %s',
      async (name) => {
        await create(name).expect(400);
      },
    );

    it('recusa com 409 um código em uso, sem trocar por outro', async () => {
      await create('promo', ana).expect(201);

      await create('promo', ze).expect(409);

      await ze.get('/links').expect(200).expect([]);
    });

    it('com pedidos simultâneos do mesmo código, só um cria', async () => {
      const responses = await Promise.all(
        Array.from({ length: 10 }, () => create('promo')),
      );

      const count = (status: number) =>
        responses.filter((response) => response.status === status).length;
      expect(count(201)).toBe(1);
      expect(count(409)).toBe(9);
    });

    it('excluir o link libera o código', async () => {
      const { body } = await create('promo').expect(201);
      await ana.delete(`/links/${body.id}`).expect(204);

      await create('promo', ze).expect(201);
    });
  });

  describe('validade', () => {
    const create = (expiresAt: unknown) =>
      ana.post('/links').send({ url: 'https://nestjs.com', expiresAt });

    // A API não aceita uma validade no passado.
    const createExpired = async (): Promise<Link> => {
      const link = await createLink('https://nestjs.com');
      link.expiresAt = new Date(Date.now() - 1000);
      await app
        .get<Repository<Link>>(getRepositoryToken(Link))
        .update(link.id, { expiresAt: link.expiresAt });
      return link;
    };

    it('guarda a validade no fuso informado e redireciona até lá', async () => {
      const { body } = await create('2999-12-31T22:00:00-03:00').expect(201);

      expect(body.expiresAt).toBe('3000-01-01T01:00:00.000Z');
      const list = await ana.get('/links').expect(200);
      expect(list.body).toEqual([body]);
      await request(app.getHttpServer()).get(`/${body.code}`).expect(302);
      await request(app.getHttpServer()).head(`/${body.code}`).expect(302);
    });

    it.each([
      ['no passado', '2020-01-01T00:00:00Z'],
      ['sem fuso', '2999-12-31T22:00:00'],
      ['só com a data', '2999-12-31'],
      ['com um dia que não existe', '2999-02-30T00:00:00Z'],
      ['que não é data', 'amanhã'],
      ['que não é texto', 32_503_680_000_000],
      ['vazia', ''],
    ])('recusa com 400 uma validade %s', async (_, expiresAt) => {
      const { body } = await create(expiresAt).expect(400);

      expect(body.message).toEqual([expect.stringMatching(/^expiresAt: /)]);
    });

    it('depois da validade responde 410, sem redirecionar nem contar', async () => {
      const link = await createExpired();

      const response = await request(app.getHttpServer())
        .get(`/${link.code}`)
        .expect(410)
        .expect('Cache-Control', 'no-store')
        .expect({ statusCode: 410, message: 'Link expirado', error: 'Gone' });
      expect(response.get('Location')).toBeUndefined();
      const head = await request(app.getHttpServer())
        .head(`/${link.code}`)
        .expect(410);
      expect(head.get('Location')).toBeUndefined();

      const { body } = await ana.get('/links').expect(200);
      expect(body).toEqual([
        expect.objectContaining({
          id: link.id,
          clicks: 0,
          expiresAt: link.expiresAt?.toISOString(),
        }),
      ]);
    });

    it('mostra uma página ao navegador quando o link expirou', async () => {
      const { code } = await createExpired();

      const response = await request(app.getHttpServer())
        .get(`/${code}`)
        .set('Accept', 'text/html')
        .expect(410)
        .expect('Content-Type', /^text\/html; charset=utf-8/)
        .expect('Vary', /Accept/)
        .expect('Cache-Control', 'no-store');

      expect(response.text).toContain('<html lang="pt-BR">');
      expect(response.text).toContain('Este link expirou');
    });

    it('o link expirado mantém o código ocupado até ser excluído', async () => {
      const { id } = await createExpired();
      await app
        .get<Repository<Link>>(getRepositoryToken(Link))
        .update(id, { code: 'promo' });
      const reuse = () =>
        ze.post('/links').send({ url: 'https://nestjs.com', code: 'promo' });

      await reuse().expect(409);
      await ana.delete(`/links/${id}`).expect(204);
      await reuse().expect(201);
    });
  });

  describe('edição', () => {
    const FUTURE = '2999-12-31T22:00:00.000Z';
    const edit = (id: number, body: object | string, person = ana) =>
      person
        .patch(`/links/${id}`)
        .set('Content-Type', 'application/json')
        .send(body);
    const open = (code: string) =>
      request(app.getHttpServer())
        .get(`/${code}`)
        .set('Referer', 'https://a.com');
    const saved = async (id: number): Promise<Link> => {
      const { body } = await ana.get('/links').expect(200);
      return (body as Link[]).find((link) => link.id === id)!;
    };
    const setExpiry = (id: number, expiresAt: Date) =>
      app
        .get<Repository<Link>>(getRepositoryToken(Link))
        .update(id, { expiresAt });

    it('muda só a URL, e o próximo acesso já vai para a nova', async () => {
      const link = await createLink('https://nestjs.com');
      const other = await createLink('https://nextjs.org');
      await setExpiry(link.id, new Date(FUTURE));
      await open(link.code).expect('Location', 'https://nestjs.com');

      const { body } = await edit(link.id, { url: 'https://a.com/b' }).expect(
        200,
      );

      expect(body).toEqual({
        ...link,
        url: 'https://a.com/b',
        clicks: 1,
        expiresAt: FUTURE,
        urlChangedAt: expect.any(String),
      });
      const age = Date.now() - new Date(body.urlChangedAt).getTime();
      expect(Math.abs(age)).toBeLessThan(60_000);
      expect(await saved(link.id)).toEqual(body);
      expect(await saved(other.id)).toEqual(other);
      await open(link.code).expect(302).expect('Location', 'https://a.com/b');
    });

    it('muda só a validade, no fuso informado', async () => {
      const link = await createLink('https://nestjs.com');

      const { body } = await edit(link.id, {
        expiresAt: '2999-12-31T19:00:00-03:00',
      }).expect(200);

      expect(body).toEqual({ ...link, expiresAt: FUTURE });
      expect(await saved(link.id)).toEqual(body);
    });

    it('muda os dois de uma vez', async () => {
      const { id } = await createLink('https://nestjs.com');

      const { body } = await edit(id, {
        url: 'https://a.com',
        expiresAt: FUTURE,
      }).expect(200);

      expect(body).toMatchObject({ url: 'https://a.com', expiresAt: FUTURE });
    });

    it('null tira a validade', async () => {
      const link = await createLink('https://nestjs.com');
      await setExpiry(link.id, new Date(FUTURE));

      await edit(link.id, { expiresAt: null }).expect(200).expect(link);

      expect(await saved(link.id)).toEqual(link);
    });

    it('um link expirado aceita outra URL e só volta com outra validade', async () => {
      const { id, code } = await createLink('https://nestjs.com');
      await setExpiry(id, new Date(Date.now() - 1000));

      await edit(id, { url: 'https://a.com' }).expect(200);
      await open(code).expect(410);
      await edit(id, { expiresAt: FUTURE }).expect(200);

      await open(code).expect(302).expect('Location', 'https://a.com');
    });

    it('a data da troca só muda quando a URL fica diferente', async () => {
      const { id } = await createLink('https://nestjs.com');

      const same = await edit(id, { url: 'https://nestjs.com' }).expect(200);
      expect(same.body.urlChangedAt).toBeNull();

      const first = await edit(id, { url: 'https://a.com' }).expect(200);
      const again = await edit(id, {
        url: 'https://a.com',
        expiresAt: FUTURE,
      }).expect(200);
      expect(again.body.urlChangedAt).toBe(first.body.urlChangedAt);

      const second = await edit(id, { url: 'https://b.com' }).expect(200);
      expect(new Date(second.body.urlChangedAt).getTime()).toBeGreaterThan(
        new Date(first.body.urlChangedAt).getTime(),
      );
    });

    it('não mexe nos cliques, nas origens nem nos aparelhos', async () => {
      const { id, code } = await createLink('https://nestjs.com');
      await open(code).expect(302);
      await open(code).expect(302);
      const read = async () => {
        const stats = await ana.get(`/links/${id}/stats`).expect(200);
        const devices = await ana.get(`/links/${id}/devices`).expect(200);
        const { url: _, ...numbers } = stats.body;
        const { url: __, ...visitors } = devices.body;
        return { numbers, visitors };
      };
      const before = await read();
      expect(before.numbers.total).toBe(2);
      expect(before.visitors.devices).not.toHaveLength(0);

      await edit(id, { url: 'https://a.com', expiresAt: FUTURE }).expect(200);

      expect(await read()).toEqual(before);
    });

    it.each([
      ['sem nenhum campo', {}],
      ['que não é um objeto', '[]'],
      ['com o código', { url: 'https://a.com', code: 'outro' }],
      ['com os cliques', { url: 'https://a.com', clicks: 999 }],
      ['com outra pessoa dona', { url: 'https://a.com', userId: 1 }],
      ['com um protocolo perigoso', { url: 'javascript:alert(1)' }],
      ['com a URL longa demais', { url: `https://a.com/${'a'.repeat(2048)}` }],
      ['com caractere nulo na URL', { url: 'https://a.com/\0' }],
      ['com a URL nula', { url: null }],
      ['com a validade no passado', { expiresAt: '2020-01-01T00:00:00Z' }],
      ['com a validade sem fuso', { expiresAt: '2999-12-31T22:00:00' }],
      ['com a validade vazia', { expiresAt: '' }],
      [
        'com só um dos campos errado',
        { url: 'https://a.com', expiresAt: 'amanhã' },
      ],
    ])('recusa com 400 um pedido %s, e nada muda', async (_, body) => {
      const link = await createLink('https://nestjs.com');

      await edit(link.id, body).expect(400);

      expect(await saved(link.id)).toEqual(link);
    });

    it.each([
      [{}, 'envie url, expiresAt ou os dois'],
      [
        { url: 'https://a.com', code: 'outro' },
        'só url e expiresAt podem ser mudados',
      ],
      [{ url: 'nestjs' }, 'url: deve ser uma URL http ou https válida'],
      [
        { expiresAt: '2020-01-01T00:00:00Z' },
        'expiresAt: deve ser uma data no futuro',
      ],
    ])('diz só o que %j tem de errado', async (body, message) => {
      const { id } = await createLink('https://nestjs.com');

      const response = await edit(id, body).expect(400);

      expect(response.body.message).toEqual([message]);
    });

    it('o link de outra pessoa responde como se não existisse', async () => {
      const link = await createLink('https://nestjs.com', ana);
      const body = { url: 'https://golpe.com' };

      const other = await edit(link.id, body, ze).expect(404);
      const missing = await edit(2_147_483_647, body, ze).expect(404);

      expect(other.body).toEqual(missing.body);
      expect(await saved(link.id)).toEqual(link);
    });

    it('sem login responde 401, e nada muda', async () => {
      const link = await createLink('https://nestjs.com');

      await request(app.getHttpServer())
        .patch(`/links/${link.id}`)
        .send({ url: 'https://golpe.com' })
        .expect(401);

      expect(await saved(link.id)).toEqual(link);
    });

    it('um link sem dono não pode ser editado', async () => {
      const links = app.get<Repository<Link>>(getRepositoryToken(Link));
      const { id } = await links.save({ code: 'antigo', url: 'https://a.com' });

      await edit(id, { url: 'https://golpe.com' }).expect(404);

      await open('antigo').expect('Location', 'https://a.com');
    });
  });

  describe('registro de cliques', () => {
    const open = (code: string, referer?: string) => {
      const visit = request(app.getHttpServer()).get(`/${code}`);
      return referer === undefined ? visit : visit.set('Referer', referer);
    };
    const savedClicks = (): Promise<{ linkId: number; referrer: string }[]> =>
      app
        .get(DataSource)
        .query('SELECT "linkId", referrer FROM clicks ORDER BY id');
    const total = async () => {
      const { body } = await ana.get('/links').expect(200);
      return (body as Link[])[0]?.clicks;
    };

    it('guarda a data e só o domínio de origem', async () => {
      const { id, code } = await createLink('https://nestjs.com');

      await open(code, 'https://github.com/nestjs?email=ana@x.com').expect(302);
      await open(code).expect(302);
      await open(code, "'); DROP TABLE clicks;--").expect(302);

      expect(await savedClicks()).toEqual([
        { linkId: id, referrer: 'github.com' },
        { linkId: id, referrer: null },
        { linkId: id, referrer: null },
      ]);
      expect(await total()).toBe(3);
      const [{ recent }] = await app
        .get(DataSource)
        .query(
          `SELECT bool_and("createdAt" > now() - interval '1 minute') AS recent FROM clicks`,
        );
      expect(recent).toBe(true);
    });

    it('registra todos os acessos simultâneos', async () => {
      const { code } = await createLink('https://nestjs.com');

      await Promise.all(
        Array.from({ length: 30 }, () => open(code).expect(302)),
      );

      expect(await savedClicks()).toHaveLength(30);
      expect(await total()).toBe(30);
    });

    it('do mesmo endereço, conta 60 acessos por minuto a cada link', async () => {
      const link = await createLink('https://nestjs.com');
      const other = await createLink('https://nextjs.org');
      const openFrom = (ip: string, code = link.code) =>
        open(code).set('X-Forwarded-For', ip).expect(302);
      await Promise.all(
        Array.from({ length: 60 }, () => openFrom('203.0.113.1')),
      );

      await openFrom('203.0.113.1').expect('Location', 'https://nestjs.com');
      expect(await savedClicks()).toHaveLength(60);

      await openFrom('203.0.113.2');
      await openFrom('203.0.113.1', other.code);
      expect(await savedClicks()).toHaveLength(62);
      const { body } = await ana.get('/links').expect(200);
      expect((body as Link[]).map(({ clicks }) => clicks)).toEqual([1, 61]);
    });

    it('do mesmo endereço, conta 300 acessos por minuto somando os links', async () => {
      const links = await Promise.all(
        Array.from({ length: 6 }, (_, i) => createLink(`https://a.com/${i}`)),
      );
      const openAll = async (ip: string, times: number) => {
        for (const { code } of links) {
          await Promise.all(
            Array.from({ length: times }, () =>
              open(code).set('X-Forwarded-For', ip).expect(302),
            ),
          );
        }
      };

      await openAll('203.0.113.1', 51);
      expect(await savedClicks()).toHaveLength(300);

      await openAll('203.0.113.2', 1);
      expect(await savedClicks()).toHaveLength(306);
    }, 20_000); // São 312 acessos de verdade.

    it('um endereço em formato estranho não escapa do limite', async () => {
      const { code } = await createLink('https://nestjs.com');

      await Promise.all(
        Array.from({ length: 61 }, (_, i) =>
          open(code)
            .set('X-Forwarded-For', `203.0.113.1:${50_000 + i}`)
            .expect(302),
        ),
      );

      expect(await savedClicks()).toHaveLength(60);
    });

    it('um bloco IPv6, que é de uma pessoa só, conta como um endereço', async () => {
      const { code } = await createLink('https://nestjs.com');
      const openFrom = (ip: string) =>
        open(code).set('X-Forwarded-For', ip).expect(302);
      await Promise.all(
        Array.from({ length: 61 }, (_, i) => openFrom(`2001:db8::1:${i}`)),
      );

      expect(await savedClicks()).toHaveLength(60);

      await openFrom('2001:db8:0:1::1');
      expect(await savedClicks()).toHaveLength(61);
    });

    describe('se o registro falhar', () => {
      const savedFailures = () =>
        app
          .get(DataSource)
          .query('SELECT "linkCode", "errorCode", message FROM click_failures');

      /** Faz o banco recusar o clique que vem de falha.com. */
      const whileFailing = async (run: () => Promise<void>) => {
        const db = app.get(DataSource);
        await db.query(
          `ALTER TABLE clicks ADD CONSTRAINT falha CHECK (referrer <> 'falha.com')`,
        );
        try {
          await run();
        } finally {
          await db.query('ALTER TABLE clicks DROP CONSTRAINT falha');
        }
      };

      it('o link abre, o total não muda e o motivo fica guardado', async () => {
        const { code } = await createLink('https://nestjs.com');

        await whileFailing(async () => {
          await open(code, 'https://falha.com/')
            .expect(302)
            .expect('Location', 'https://nestjs.com');
        });

        expect(await savedClicks()).toEqual([]);
        expect(await total()).toBe(0);
        expect(await savedFailures()).toEqual([
          {
            linkCode: code,
            errorCode: '23514',
            message:
              'new row for relation "clicks" violates check constraint "falha"',
          },
        ]);
      });

      it('o link abre mesmo se nem o motivo puder ser guardado', async () => {
        const { code } = await createLink('https://nestjs.com');
        const db = app.get(DataSource);
        const log = vi.spyOn(Logger.prototype, 'error').mockReturnValue();

        await whileFailing(async () => {
          await db.query('ALTER TABLE click_failures RENAME TO fora');
          try {
            await open(code, 'https://falha.com/').expect(302);
          } finally {
            await db.query('ALTER TABLE fora RENAME TO click_failures');
          }
        });

        expect(await savedClicks()).toEqual([]);
        const messages = log.mock.calls.map(([message]) => String(message));
        log.mockRestore();
        expect(messages).toContainEqual(expect.stringContaining('23514'));
      });

      it('o link abre mesmo se outra operação prender a gravação', async () => {
        const { id, code } = await createLink('https://nestjs.com');
        const other = app.get(DataSource).createQueryRunner();
        await other.startTransaction();
        await other.query('SELECT id FROM links WHERE id = $1 FOR UPDATE', [
          id,
        ]);
        try {
          await open(code).expect(302);
        } finally {
          await other.rollbackTransaction();
          await other.release();
        }

        expect(await savedClicks()).toEqual([]);
        expect(await savedFailures()).toEqual([
          expect.objectContaining({ linkCode: code, errorCode: '55P03' }),
        ]);
      });

      it('um link que expira ou some na hora do clique não é uma falha', async () => {
        const { id, code } = await createLink('https://nestjs.com');
        await app
          .get<Repository<Link>>(getRepositoryToken(Link))
          .update(id, { expiresAt: new Date(Date.now() - 1000) });
        // Direto no serviço: a rota já recusaria antes de registrar.
        const click = (linkCode: string) =>
          app.get(LinksService).registerClick(linkCode, null, {
            deviceId: randomUUID(),
            ip: null,
            userAgent: undefined,
          });

        await expect(click(code)).rejects.toThrow(GoneException);
        await expect(click('naoexiste')).rejects.toThrow(NotFoundException);

        expect(await savedFailures()).toEqual([]);
      });
    });

    it('HEAD, link inexistente e link expirado não registram nada', async () => {
      const link = await createLink('https://nestjs.com');
      await request(app.getHttpServer()).head(`/${link.code}`).expect(302);
      await app
        .get<Repository<Link>>(getRepositoryToken(Link))
        .update(link.id, { expiresAt: new Date(Date.now() - 1000) });
      await open(link.code).expect(410);
      await open('naoexiste').expect(404);

      expect(await savedClicks()).toEqual([]);
    });

    it('excluir o link apaga só os cliques dele', async () => {
      const link = await createLink('https://nestjs.com');
      const kept = await createLink('https://nextjs.org');
      await open(link.code).expect(302);
      await open(kept.code).expect(302);

      await ana.delete(`/links/${link.id}`).expect(204);

      expect(await savedClicks()).toEqual([
        { linkId: kept.id, referrer: null },
      ]);
    });
  });

  it('lista do mais novo para o mais antigo', async () => {
    const first = await createLink('https://nestjs.com');
    const second = await createLink('https://nextjs.org');

    await ana.get('/links').expect(200).expect([second, first]);
  });

  it('exclui um link, e a segunda exclusão responde 404', async () => {
    const { id } = await createLink('https://nestjs.com');

    await ana.delete(`/links/${id}`).expect(204);
    await ana.get('/links').expect(200).expect([]);
    await ana.delete(`/links/${id}`).expect(404);
  });

  it('sem login, criar, listar e excluir respondem 401', async () => {
    const { id } = await createLink('https://nestjs.com');
    const anonymous = request(app.getHttpServer());

    await anonymous
      .post('/links')
      .send({ url: 'https://nextjs.org' })
      .expect(401);
    await anonymous.get('/links').expect(401);
    await anonymous.delete(`/links/${id}`).expect(401);

    const { body } = await ana.get('/links').expect(200);
    expect(body).toHaveLength(1);
  });

  it('cada pessoa lista só os próprios links', async () => {
    const fromAna = await createLink('https://nestjs.com', ana);
    const fromZe = await createLink('https://nextjs.org', ze);

    await ana.get('/links').expect(200).expect([fromAna]);
    await ze.get('/links').expect(200).expect([fromZe]);
  });

  it('excluir o link de outra pessoa responde como se ele não existisse', async () => {
    const link = await createLink('https://nestjs.com', ana);

    const other = await ze.delete(`/links/${link.id}`).expect(404);
    const missing = await ze.delete('/links/2147483647').expect(404);

    expect(other.body).toEqual(missing.body);
    await ana.get('/links').expect(200).expect([link]);
  });

  it('um link sem dono redireciona, mas não aparece para ninguém', async () => {
    const links = app.get<Repository<Link>>(getRepositoryToken(Link));
    const { id } = await links.save({ code: 'antigo', url: 'https://a.com' });

    await request(app.getHttpServer()).get('/antigo').expect(302);
    await ana.get('/links').expect(200).expect([]);
    await ana.delete(`/links/${id}`).expect(404);
    await request(app.getHttpServer()).get('/antigo').expect(302);
  });

  describe('GET /:code', () => {
    const clicksByCode = async (): Promise<Record<string, number>> => {
      const { body } = await ana.get('/links');
      return Object.fromEntries(
        (body as Link[]).map((link) => [link.code, link.clicks]),
      );
    };

    it('redireciona para a URL original e conta só o clique desse link', async () => {
      const link = await createLink('https://nestjs.com/docs?a=1&b=2#topo');
      const other = await createLink('https://nextjs.org');

      await request(app.getHttpServer())
        .get(`/${link.code}`)
        .expect(302)
        .expect('Location', 'https://nestjs.com/docs?a=1&b=2#topo')
        .expect('Cache-Control', 'no-store');

      expect(await clicksByCode()).toEqual({ [link.code]: 1, [other.code]: 0 });
    });

    it('conta todos os cliques simultâneos', async () => {
      const { code } = await createLink('https://nestjs.com');

      await Promise.all(
        Array.from({ length: 30 }, () =>
          request(app.getHttpServer()).get(`/${code}`).expect(302),
        ),
      );

      expect(await clicksByCode()).toEqual({ [code]: 30 });
    });

    it('redireciona requisições HEAD sem contar', async () => {
      const { code } = await createLink('https://nestjs.com');

      await request(app.getHttpServer())
        .head(`/${code}`)
        .expect(302)
        .expect('Location', 'https://nestjs.com');
      await request(app.getHttpServer()).head('/naoexiste').expect(404);

      expect(await clicksByCode()).toEqual({ [code]: 0 });
    });

    it('diferencia maiúsculas de minúsculas', async () => {
      const links = app.get<Repository<Link>>(getRepositoryToken(Link));
      await links.save({ code: 'aB3xK9', url: 'https://nestjs.com' });

      await request(app.getHttpServer()).get('/ab3xk9').expect(404);
      await request(app.getHttpServer()).get('/aB3xK9').expect(302);
    });

    it.each(['naoexiste', 'favicon.ico', '%00', 'a%20b'])(
      'responde 404 para código inexistente: %s',
      async (code) => {
        const link = await createLink('https://nestjs.com');

        await request(app.getHttpServer()).get(`/${code}`).expect(404);

        expect(await clicksByCode()).toEqual({ [link.code]: 0 });
      },
    );

    // O que o Chrome envia ao abrir um endereço.
    const BROWSER_ACCEPT =
      'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8';

    it('mostra uma página 404 em português para o navegador', async () => {
      const path = '/%3Cscript%3Ealert(1)%3C%2Fscript%3E';
      const response = await request(app.getHttpServer())
        .get(path)
        .set('Accept', BROWSER_ACCEPT)
        .expect(404)
        .expect('Content-Type', /^text\/html; charset=utf-8/)
        .expect('Vary', /Accept/)
        .expect('Cache-Control', 'no-store');

      expect(response.text).toContain('<html lang="pt-BR">');
      expect(response.text).toContain('Este link não existe');
      expect(response.text).not.toContain('alert(1)');
    });

    it.each(['*/*', 'application/json'])(
      'continua respondendo JSON para quem pede %s',
      async (accept) => {
        await request(app.getHttpServer())
          .get('/naoexiste')
          .set('Accept', accept)
          .expect(404)
          .expect({
            statusCode: 404,
            message: 'Link não encontrado',
            error: 'Not Found',
          });
      },
    );

    it('redireciona o navegador quando o link existe', async () => {
      const { code } = await createLink('https://nestjs.com');

      await request(app.getHttpServer())
        .get(`/${code}`)
        .set('Accept', BROWSER_ACCEPT)
        .expect(302)
        .expect('Location', 'https://nestjs.com');
    });
  });

  it.each(['abc', '0', '1.5', '1e1', '0x10', '99999999999'])(
    'rejeita id inválido com 400: %s',
    async (id) => {
      await ana.delete(`/links/${id}`).expect(400);
      await ana
        .patch(`/links/${id}`)
        .send({ url: 'https://nestjs.com' })
        .expect(400);
    },
  );
});
