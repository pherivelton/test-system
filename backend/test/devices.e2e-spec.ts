import type { NestExpressApplication } from '@nestjs/platform-express';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { DataSource } from 'typeorm';
import type { LinkDevices } from '../src/links/devices.service.js';
import type { LinkDevice } from '../src/links/link-device.entity.js';
import type { Link } from '../src/links/link.entity.js';
import { cityFile } from './city-file.js';
import { resetApp, signUp, startApp } from './start-app.js';

describe('Aparelhos (e2e)', () => {
  const DEVICE = '__Host-device=0b8f5d0e-6a3c-4f0b-9a51-3f1f6f0c9d11';
  let app: NestExpressApplication;
  let ana: ReturnType<typeof request.agent>;
  let link: Link;
  let userAgent: string;
  let folder: string;

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'cidades-'));
    const path = join(folder, 'cidades.mmdb');
    await writeFile(
      path,
      cityFile('198.51.100.0/24', {
        city: { names: { en: 'Recife' } },
        subdivisions: [{ names: { en: 'Pernambuco' } }],
        location: { latitude: -8.05, longitude: -34.9 },
      }),
    );
    app = await startApp({ GEOIP_DB: path });
  });

  beforeEach(async () => {
    await resetApp(app);
    ana = await signIn('ana@exemplo.com');
    link = await createLink('https://nestjs.com');
    userAgent = 'Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0';
  });

  afterAll(async () => {
    await app.close();
    await rm(folder, { recursive: true });
  });

  const query = <T = unknown>(sql: string, values?: unknown[]): Promise<T[]> =>
    app.get(DataSource).query(sql, values);

  const signIn = async (email: string) => {
    const cookie = await signUp(app, email);
    expect(cookie).not.toBe('');
    return request.agent(app.getHttpServer()).set('Cookie', cookie);
  };

  const createLink = async (url: string): Promise<Link> => {
    const { body } = await ana.post('/links').send({ url }).expect(201);
    return body as Link;
  };

  const open = (code = link.code, cookie = '', ip = '203.0.113.1') =>
    request(app.getHttpServer())
      .get(`/${code}`)
      .set('User-Agent', userAgent)
      .set('Cookie', cookie)
      .set('X-Forwarded-For', ip);

  const savedDevices = () =>
    query<LinkDevice>('SELECT * FROM link_devices ORDER BY id');

  describe('registro', () => {
    it('o primeiro clique cria o aparelho e grava o cookie', async () => {
      const response = await open().expect(302);

      const [cookie] = response.get('Set-Cookie') ?? [];
      expect(cookie).toMatch(
        /^__Host-device=[0-9a-f-]{36}; Max-Age=2592000; Path=\/; Expires=[^;]+; HttpOnly; Secure; SameSite=Lax$/,
      );
      expect(await savedDevices()).toEqual([
        expect.objectContaining({
          linkId: link.id,
          deviceId: /=([^;]+)/.exec(cookie)?.[1],
          ip: '203.0.113.1',
          deviceType: 'desktop',
          deviceModel: null,
          os: 'Linux',
          browser: 'Firefox 140',
          city: null,
          state: null,
          latitude: null,
          longitude: null,
          clicks: 1,
        }),
      ]);
    });

    it('os próximos cliques só atualizam a linha, e renovam o cookie', async () => {
      await open(link.code, DEVICE).expect(302);
      const [first] = await savedDevices();
      userAgent = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) Firefox/141.0';

      const response = await open(link.code, DEVICE, '198.51.100.7').expect(
        302,
      );

      expect(response.get('Set-Cookie')?.[0]).toContain(`${DEVICE}; Max-Age`);
      const [device, ...others] = await savedDevices();
      expect(others).toEqual([]);
      expect(device).toMatchObject({
        id: first.id,
        ip: '198.51.100.7',
        deviceType: 'mobile',
        deviceModel: 'Samsung SM-S918B',
        os: 'Android 14',
        browser: 'Firefox 141',
        city: 'Recife',
        state: 'Pernambuco',
        latitude: -8.05,
        longitude: -34.9,
        clicks: 2,
        firstSeenAt: first.firstSeenAt,
      });
      expect(device.lastSeenAt.getTime()).toBeGreaterThan(
        first.lastSeenAt.getTime(),
      );
    });

    it('acessos simultâneos do mesmo aparelho somam em uma linha só', async () => {
      await Promise.all(
        Array.from({ length: 30 }, () => open(link.code, DEVICE).expect(302)),
      );

      expect(await savedDevices()).toEqual([
        expect.objectContaining({ clicks: 30 }),
      ]);
      expect(await query('SELECT id FROM clicks')).toHaveLength(30);
    });

    it('o mesmo aparelho tem uma linha em cada link', async () => {
      const other = await createLink('https://nextjs.org');

      await open(link.code, DEVICE).expect(302);
      await open(other.code, DEVICE).expect(302);

      expect((await savedDevices()).map(({ linkId }) => linkId)).toEqual([
        link.id,
        other.id,
      ]);
    });

    it.each([
      '__Host-device=inventado',
      '__Host-device=',
      "__Host-device=0b8f5d0e-6a3c-4f0b-9a51-3f1f6f0c9d11'--",
      'outro__Host-device=0b8f5d0e-6a3c-4f0b-9a51-3f1f6f0c9d11',
    ])('um cookie inválido vira um código novo: %s', async (cookie) => {
      await open(link.code, cookie).expect(302);

      const [{ deviceId }] = await savedDevices();
      expect(deviceId).toMatch(/^[0-9a-f-]{36}$/);
      expect(DEVICE).not.toContain(deviceId);
    });

    it('acha o cookie no meio de outros', async () => {
      await open(link.code, `a=1; ${DEVICE}; b=2`).expect(302);

      expect(DEVICE).toContain((await savedDevices())[0].deviceId);
    });

    it('o que não é um IP fica vazio, sem falhar', async () => {
      await open(link.code, DEVICE, '203.0.113.1:50000').expect(302);

      expect(await savedDevices()).toEqual([
        expect.objectContaining({ ip: null, clicks: 1 }),
      ]);
    });

    it('HEAD, link inexistente e link expirado não registram nem gravam o cookie', async () => {
      const head = await request(app.getHttpServer())
        .head(`/${link.code}`)
        .expect(302);
      const missing = await open('naoexiste').expect(404);
      await query('UPDATE links SET "expiresAt" = now()');
      const expired = await open().expect(410);

      for (const response of [head, missing, expired]) {
        expect(response.get('Set-Cookie')).toBeUndefined();
      }
      expect(await savedDevices()).toEqual([]);
    });

    it.each(['image', 'iframe', 'empty'])(
      'um link embutido em outra página abre sem registrar: %s',
      async (destination) => {
        const response = await open()
          .set('Sec-Fetch-Dest', destination)
          .expect(302);

        expect(response.get('Set-Cookie')).toBeUndefined();
        expect(await savedDevices()).toEqual([]);
        expect(await query('SELECT clicks FROM links')).toEqual([
          { clicks: 0 },
        ]);
      },
    );

    it('aberto em um navegador, registra', async () => {
      await open().set('Sec-Fetch-Dest', 'document').expect(302);

      expect(await savedDevices()).toHaveLength(1);
    });

    it('o último acesso nunca volta no tempo', async () => {
      await open(link.code, DEVICE).expect(302);
      await query(
        `UPDATE link_devices SET "lastSeenAt" = now() + interval '1 hour'`,
      );
      const [before] = await savedDevices();

      await open(link.code, DEVICE).expect(302);

      expect(await savedDevices()).toEqual([
        expect.objectContaining({ clicks: 2, lastSeenAt: before.lastSeenAt }),
      ]);
    });

    it('acima do limite por minuto, não registra nem grava o cookie', async () => {
      await Promise.all(
        Array.from({ length: 60 }, () => open(link.code, DEVICE).expect(302)),
      );

      const response = await open().expect(302);

      expect(response.get('Set-Cookie')).toBeUndefined();
      expect(await savedDevices()).toEqual([
        expect.objectContaining({ clicks: 60 }),
      ]);
    });

    it('se o aparelho não puder ser gravado, o clique também não conta', async () => {
      await query('ALTER TABLE link_devices RENAME TO fora');
      try {
        await open().expect(302).expect('Location', 'https://nestjs.com');
      } finally {
        await query('ALTER TABLE fora RENAME TO link_devices');
      }

      expect(await query('SELECT clicks FROM links')).toEqual([{ clicks: 0 }]);
      expect(await query('SELECT id FROM clicks')).toEqual([]);
      expect(await query('SELECT "errorCode" FROM click_failures')).toEqual([
        { errorCode: '42P01' },
      ]);
    });

    it('excluir o link apaga os aparelhos só dele', async () => {
      const other = await createLink('https://nextjs.org');
      await open(link.code, DEVICE).expect(302);
      await open(other.code, DEVICE).expect(302);

      await ana.delete(`/links/${link.id}`).expect(204);

      expect(await savedDevices()).toEqual([
        expect.objectContaining({ linkId: other.id }),
      ]);
    });

    it('ao iniciar, a API apaga os que estão há mais de 30 dias sem acesso', async () => {
      await open(link.code, DEVICE).expect(302);
      await open().expect(302);
      await query(
        `UPDATE link_devices SET "firstSeenAt" = now() - interval '90 days',
           "lastSeenAt" = now() - CASE WHEN "deviceId" = $1
             THEN interval '29 days 23 hours' ELSE interval '30 days 1 hour' END`,
        [DEVICE.split('=')[1]],
      );

      const other = await startApp();
      await expect.poll(savedDevices).toHaveLength(1);
      await other.close();

      expect(DEVICE).toContain((await savedDevices())[0].deviceId);
    });
  });

  describe('GET /links/:id/devices', () => {
    it('sem aparelhos, devolve a lista vazia e os dados do link', async () => {
      const { body } = await ana.get(`/links/${link.id}/devices`).expect(200);

      expect(body).toEqual({
        code: link.code,
        url: 'https://nestjs.com',
        total: 0,
        deviceCount: 0,
        devices: [],
      });
    });

    it('devolve os dados de cada aparelho, sem o código do cookie', async () => {
      await open(link.code, DEVICE, '198.51.100.7').expect(302);
      await open(link.code, DEVICE, '198.51.100.7').expect(302);

      const { body } = await ana.get(`/links/${link.id}/devices`).expect(200);

      expect(body).toEqual({
        code: link.code,
        url: 'https://nestjs.com',
        total: 2,
        deviceCount: 1,
        devices: [
          {
            id: expect.any(Number),
            ip: '198.51.100.7',
            deviceType: 'desktop',
            deviceModel: null,
            os: 'Linux',
            browser: 'Firefox 140',
            city: 'Recife',
            state: 'Pernambuco',
            latitude: -8.05,
            longitude: -34.9,
            clicks: 2,
            firstSeenAt: expect.any(String),
            lastSeenAt: expect.any(String),
          },
        ],
      });
    });

    it('conta todos, mas devolve só os 100 vistos por último', async () => {
      await query(
        `INSERT INTO link_devices ("linkId", "deviceId", clicks, "lastSeenAt")
         SELECT $1, gen_random_uuid(), n, now() - n * interval '1 minute'
         FROM generate_series(1, 101) AS n ORDER BY random()`,
        [link.id],
      );

      const { body } = await ana.get(`/links/${link.id}/devices`).expect(200);

      const { deviceCount, devices } = body as LinkDevices;
      expect(deviceCount).toBe(101);
      expect(devices.map(({ clicks }) => clicks)).toEqual(
        Array.from({ length: 100 }, (_, index) => index + 1),
      );
    });

    it('não mistura os aparelhos de outro link', async () => {
      const other = await createLink('https://nextjs.org');
      await open(other.code, DEVICE).expect(302);

      const { body } = await ana.get(`/links/${link.id}/devices`).expect(200);

      expect(body).toMatchObject({ deviceCount: 0, devices: [] });
    });

    it.each(['abc', '0', '1.5', '2147483648'])(
      'recusa com 400 o id %s',
      async (id) => {
        await ana.get(`/links/${id}/devices`).expect(400);
      },
    );

    it('o link de outra pessoa dá o mesmo 404 de um que não existe', async () => {
      await open(link.code, DEVICE).expect(302);
      const ze = await signIn('ze@exemplo.com');

      const other = await ze.get(`/links/${link.id}/devices`).expect(404);
      const missing = await ze.get('/links/2147483647/devices').expect(404);

      expect(other.body).toEqual(missing.body);
    });

    it('sem login responde 401', async () => {
      await request(app.getHttpServer())
        .get(`/links/${link.id}/devices`)
        .set('Cookie', DEVICE)
        .expect(401);
    });
  });
});
