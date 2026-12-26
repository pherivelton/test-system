import { PasswordHasher } from '@nestjs/authentication';
import { ConfigService } from '@nestjs/config';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { EmailConfirmation } from '../src/auth/email-confirmation.js';
import type { Env } from '../src/config/env.js';
import { configureApp } from '../src/configure-app.js';

/** Os e-mails que a API enviou no arquivo de teste atual. */
export const mailbox = new InMemoryMailTransport();

/** Inicia a API; o que vier em `env` vale mais do que as variáveis de ambiente. */
export async function startApp(
  env: Partial<Env> = {},
): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    // O hash de verdade é lento de propósito.
    .overrideProvider(PasswordHasher)
    .useValue(new PasswordHasher({ logN: 10 }))
    .overrideProvider(MailTransport)
    .useValue(mailbox)
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  for (const [name, value] of Object.entries(env)) {
    app.get(ConfigService).set(name, value);
  }
  configureApp(app);
  // Uma porta aberta permite requisições simultâneas nos testes.
  await app.listen(0);
  return app;
}

/** Esvazia o banco e a caixa de e-mails e zera os limites de tentativas. */
export async function resetApp(app: NestExpressApplication): Promise<void> {
  await signUpDone(app); // Um cadastro do teste anterior pode não ter acabado.
  await app
    .get(DataSource)
    .query(
      'TRUNCATE users, sessions, links, clicks, click_failures, link_devices, email_tokens',
    );
  app.get<ThrottlerStorageService>(ThrottlerStorage).onApplicationShutdown();
  mailbox.clear();
}

export const cookieOf = (response: request.Response): string =>
  response.get('Set-Cookie')?.[0]?.split(';')[0] ?? '';

/** O cadastro responde antes de gravar a conta e enviar o e-mail. */
export const signUpDone = (app: NestExpressApplication): Promise<void> =>
  app.get(EmailConfirmation).onModuleDestroy();

/** Cria a conta, confirma o e-mail e devolve o cookie da sessão. */
export async function signUp(
  app: NestExpressApplication,
  email: string,
  password = 'Girafa-azul-toca-7',
): Promise<string> {
  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(path).send(body);
  await post('/auth/sign-up', { email, password }).expect(202);
  await signUpDone(app);
  const token = mailbox.assertSent({ to: email }).link().hash.slice(1);
  return cookieOf(
    await post('/auth/confirm-email', { email, password, token }).expect(200),
  );
}
