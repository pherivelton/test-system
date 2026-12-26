import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { Link } from '../src/links/link.entity.js';
import type { LinkStats } from '../src/links/stats.service.js';
import { resetApp, signUp, startApp } from './start-app.js';

describe('Estatísticas (e2e)', () => {
  let app: NestExpressApplication;
  let ana: ReturnType<typeof request.agent>;
  let ze: ReturnType<typeof request.agent>;
  let link: Link;

  beforeAll(async () => {
    app = await startApp();
  });

  beforeEach(async () => {
    await resetApp(app);
    ana = await signIn('ana@exemplo.com');
    ze = await signIn('ze@exemplo.com');
    link = await createLink('https://nestjs.com/docs');
  });

  afterAll(async () => {
    await app.close();
  });

  const signIn = async (email: string) => {
    const cookie = await signUp(app, email);
    expect(cookie).not.toBe('');
    return request.agent(app.getHttpServer()).set('Cookie', cookie);
  };

  const createLink = async (url: string): Promise<Link> => {
    const { body } = await ana.post('/links').send({ url }).expect(201);
    return body as Link;
  };

  /** O dia em São Paulo, no formato 2026-12-24. */
  const day = (daysAgo: number): string =>
    new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString('sv-SE', {
      timeZone: 'America/Sao_Paulo',
    });

  /** Registra um clique em outra data, e soma no total, como a API faz. */
  const clickAt = async (
    createdAt: string,
    referrer: string | null = null,
    linkId = link.id,
  ) => {
    const db = app.get(DataSource);
    await db.query('UPDATE links SET clicks = clicks + 1 WHERE id = $1', [
      linkId,
    ]);
    await db.query(
      'INSERT INTO clicks ("linkId", referrer, "createdAt") VALUES ($1, $2, $3)',
      [linkId, referrer, createdAt],
    );
  };

  const getStats = async (query = ''): Promise<LinkStats> => {
    const { body } = await ana
      .get(`/links/${link.id}/stats${query}`)
      .expect(200);
    return body as LinkStats;
  };

  it('sem cliques, devolve 30 dias zerados até hoje', async () => {
    const stats = await getStats();

    expect(stats).toEqual({
      code: link.code,
      url: 'https://nestjs.com/docs',
      total: 0,
      withoutHistory: 0,
      days: Array.from({ length: 30 }, (_, index) => ({
        date: day(29 - index),
        clicks: 0,
      })),
      referrers: [],
    });
  });

  it.each([7, 30])('aceita um período de %i dias', async (days) => {
    // O primeiro dia do período entra inteiro, e o anterior a ele, não.
    await clickAt(`${day(days - 1)}T00:00:00-03:00`, 'dentro.com');
    await clickAt(`${day(days)}T23:59:59-03:00`, 'fora.com');

    const stats = await getStats(`?days=${days}`);

    expect(stats.days).toHaveLength(days);
    expect(stats.days[0]).toEqual({ date: day(days - 1), clicks: 1 });
    expect(stats.days.at(-1)).toEqual({ date: day(0), clicks: 0 });
    expect(stats.referrers).toEqual([{ referrer: 'dentro.com', clicks: 1 }]);
    expect(stats.total).toBe(2);
    expect(stats.withoutHistory).toBe(0);
  });

  it('conta o clique no dia de São Paulo, e não no de UTC', async () => {
    await clickAt(`${day(2)}T22:00:00-03:00`); // em UTC, já é o dia seguinte
    await clickAt(`${day(1)}T00:00:00-03:00`);
    await clickAt(`${day(1)}T23:59:59-03:00`);

    const { days } = await getStats('?days=7');

    expect(days.slice(-3)).toEqual([
      { date: day(2), clicks: 1 },
      { date: day(1), clicks: 2 },
      { date: day(0), clicks: 0 },
    ]);
  });

  it('conta um clique de verdade em hoje, com a origem', async () => {
    await request(app.getHttpServer())
      .get(`/${link.code}`)
      .set('Referer', 'https://github.com/nestjs')
      .expect(302);

    const stats = await getStats();

    expect(stats.total).toBe(1);
    expect(stats.days.at(-1)).toEqual({ date: day(0), clicks: 1 });
    expect(stats.referrers).toEqual([{ referrer: 'github.com', clicks: 1 }]);
  });

  it('devolve as 10 maiores origens, da maior para a menor', async () => {
    const now = new Date().toISOString();
    for (let site = 1; site <= 11; site++) {
      const times = site === 11 ? 3 : 1;
      for (let click = 0; click < times; click++) {
        await clickAt(now, `site${String(site).padStart(2, '0')}.com`);
      }
    }
    await clickAt(now);
    await clickAt(now);

    const { referrers } = await getStats();

    expect(referrers).toHaveLength(10);
    expect(referrers.slice(0, 3)).toEqual([
      { referrer: 'site11.com', clicks: 3 },
      { referrer: null, clicks: 2 },
      { referrer: 'site01.com', clicks: 1 },
    ]);
  });

  it('diz quantos cliques são de antes do histórico', async () => {
    await app
      .get(DataSource)
      .query('UPDATE links SET clicks = 5 WHERE id = $1', [link.id]);
    await clickAt(new Date().toISOString());

    const stats = await getStats();

    expect(stats).toMatchObject({ total: 6, withoutHistory: 5 });
  });

  describe('limpeza dos cliques com mais de 30 dias', () => {
    const HOUR = 3_600_000;
    const ago = (hours: number) =>
      new Date(Date.now() - hours * HOUR).toISOString();
    const savedReferrers = async () => {
      const clicks = await app
        .get(DataSource)
        .query<{ referrer: string }[]>(
          'SELECT referrer FROM clicks ORDER BY id',
        );
      return clicks.map(({ referrer }) => referrer);
    };

    it('ao iniciar, apaga só os antigos e mantém o total e o gráfico', async () => {
      await clickAt(ago(30 * 24 + 1), 'antigo.com');
      await clickAt(ago(30 * 24 - 1), 'recente.com');
      await clickAt(`${day(29)}T00:00:00-03:00`, 'primeiro-dia.com');

      const other = await startApp();
      await expect
        .poll(savedReferrers)
        .toEqual(['recente.com', 'primeiro-dia.com']);
      await other.close();
      const stats = await getStats();
      expect(stats).toMatchObject({ total: 3, withoutHistory: 1 });
      expect(stats.days[0].clicks).toBeGreaterThanOrEqual(1);
    });

    it('apaga também as falhas antigas', async () => {
      const db = app.get(DataSource);
      await db.query(
        `INSERT INTO click_failures ("linkCode", message, "createdAt")
         VALUES ('abc', 'antiga', $1), ('abc', 'recente', $2)`,
        [ago(30 * 24 + 1), ago(30 * 24 - 1)],
      );

      const other = await startApp();
      await expect
        .poll(() => db.query('SELECT message FROM click_failures'))
        .toEqual([{ message: 'recente' }]);
      await other.close();
    });

    it('repete todo dia, até a API encerrar', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      try {
        await clickAt(ago(30 * 24 + 1), 'antes-de-iniciar.com');
        const other = await startApp();
        // A limpeza do início roda em paralelo: espera ela acabar.
        await expect.poll(savedReferrers).toEqual([]);
        await clickAt(ago(30 * 24 + 1), 'antigo.com');

        vi.advanceTimersByTime(23 * HOUR);
        expect(await savedReferrers()).toEqual(['antigo.com']);
        vi.advanceTimersByTime(HOUR);
        await expect.poll(savedReferrers).toEqual([]);

        await other.close();
        expect(vi.getTimerCount()).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it('não segura o início da API', async () => {
      await clickAt(ago(30 * 24 + 1), 'antigo.com');
      const lock = app.get(DataSource).createQueryRunner();
      await lock.startTransaction();
      await lock.query('LOCK TABLE clicks IN SHARE MODE');
      let other: NestExpressApplication;
      try {
        other = await startApp();
        await request(other.getHttpServer()).get('/links').expect(401);
      } finally {
        await lock.rollbackTransaction();
        await lock.release();
      }
      await expect.poll(savedReferrers).toEqual([]);
      await other.close();
    });

    it('se a limpeza falhar, a API inicia mesmo assim', async () => {
      const db = app.get(DataSource);
      await db.query('ALTER TABLE clicks RENAME TO clicks_fora');
      try {
        const other = await startApp();
        await request(other.getHttpServer()).get('/links').expect(401);
        await other.close();
      } finally {
        await db.query('ALTER TABLE clicks_fora RENAME TO clicks');
      }
    });
  });

  it('não mistura os cliques de outro link', async () => {
    const other = await createLink('https://nextjs.org');
    await clickAt(new Date().toISOString(), 'github.com', other.id);

    const stats = await getStats();

    expect(stats).toMatchObject({ total: 0, withoutHistory: 0, referrers: [] });
    expect(stats.days.every(({ clicks }) => clicks === 0)).toBe(true);
  });

  it.each([
    'days=0',
    'days=31',
    'days=90',
    'days=-7',
    'days=1e1',
    'days=99999999',
    'days=',
    'days=7&days=30',
    "days=7'%20OR%20'1'='1",
  ])('recusa com 400 o período %s', async (query) => {
    await ana.get(`/links/${link.id}/stats?${query}`).expect(400);
  });

  it('recusa com 400 um id inválido', async () => {
    await ana.get('/links/abc/stats').expect(400);
  });

  it('o link de outra pessoa dá o mesmo 404 de um que não existe', async () => {
    const other = await ze.get(`/links/${link.id}/stats`).expect(404);
    const missing = await ze.get('/links/2147483647/stats').expect(404);

    expect(other.body).toEqual(missing.body);
  });

  it('a conta faz 60 consultas por minuto, somando estatísticas e aparelhos', async () => {
    const query = (resource: string, person = ana) =>
      person.get(`/links/${link.id}/${resource}`);
    try {
      for (let i = 0; i < 30; i++) {
        await query('stats').expect(200);
        await query('devices').expect(200);
      }

      for (const resource of ['stats', 'devices']) {
        const { body } = await query(resource).expect(429);
        expect(body.message).toBe(
          'Muitas consultas em pouco tempo. Espere 1 minuto e tente de novo',
        );
      }
      await ana.get('/links').expect(200);
      await query('stats', ze).expect(404); // Passou do limite: só não é dela.

      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 60_000 });
      await query('devices').expect(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sem login responde 401', async () => {
    await request(app.getHttpServer())
      .get(`/links/${link.id}/stats`)
      .expect(401);
  });
});
