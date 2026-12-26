import { AuthenticationModule } from '@nestjs/authentication';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { Env } from '../config/env.js';
import { MailModule } from '../mail/mail.module.js';
import { AuthController } from './auth.controller.js';
import { EmailConfirmation } from './email-confirmation.js';
import { EmailToken } from './email-token.entity.js';
import { TypeOrmEmailTokenStore } from './email-token.store.js';
import { PasswordRecovery } from './password-recovery.js';
import { rateLimits } from './rate-limit.js';
import { SessionAuth } from './session-auth.provider.js';
import { Session } from './session.entity.js';
import { TypeOrmSessionStore } from './session.store.js';
import { User } from './user.entity.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [
    MailModule,
    TypeOrmModule.forFeature([User, Session, EmailToken]),
    // Fecha todas as rotas do app: as públicas são marcadas com @Public().
    // Por padrão, 1 dia sem uso encerraria a sessão; idleTtl: 0 desliga isso.
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        session: { absoluteTtl: '7d', idleTtl: 0 },
        emailVerification: {
          url: new URL(
            '/confirmar-email',
            config.get('WEB_URL', { infer: true }),
          ).href,
          ttl: '24h',
        },
        passwordReset: {
          url: new URL('/nova-senha', config.get('WEB_URL', { infer: true }))
            .href,
          ttl: '1h',
        },
      }),
    }),
    ThrottlerModule.forRoot(rateLimits),
  ],
  controllers: [AuthController],
  providers: [
    UsersService,
    TypeOrmSessionStore,
    TypeOrmEmailTokenStore,
    SessionAuth,
    PasswordRecovery,
    EmailConfirmation,
  ],
})
export class AuthModule {}
