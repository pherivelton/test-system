import { AsyncLocalStorage } from 'node:async_hooks';
import {
  AuthenticationRegistry,
  EmailVerificationHandler,
  EmailVerificationService,
  type EmailVerificationLink,
} from '@nestjs/authentication';
import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { html } from '@nestjs/mail';
import type { Env } from '../config/env.js';
import { MailService } from '../mail/mail.service.js';
import { TypeOrmEmailTokenStore } from './email-token.store.js';
import { UsersService, type Account } from './users.service.js';

/**
 * Cria a conta e a confirma por um link enviado ao e-mail. O pacote cuida do
 * código, da validade e do uso único; aqui ficam as contas, a senha e o envio.
 */
@Injectable()
export class EmailConfirmation
  extends EmailVerificationHandler
  implements OnModuleDestroy
{
  private readonly logger = new Logger(EmailConfirmation.name);
  private readonly inFlight = new Set<Promise<void>>();
  // O hash que a senha conferiu. O pacote não o repassa para markVerified().
  private readonly verifiedHash = new AsyncLocalStorage<string>();

  constructor(
    registry: AuthenticationRegistry,
    private readonly verifications: EmailVerificationService,
    private readonly tokens: TypeOrmEmailTokenStore,
    private readonly users: UsersService,
    private readonly mail: MailService,
    private readonly config: ConfigService<Env, true>,
  ) {
    super();
    registry.registerHandler('emailVerification', this);
  }

  /** Volta na hora: esperar a conta ser gravada revelaria, pelo tempo, se ela já existia. */
  signUp(email: string, password: string): void {
    const work = this.register(email, password).catch((error: Error) =>
      // Só o stack: os detalhes de um erro do banco podem ter o e-mail e o hash.
      this.logger.error('Um cadastro falhou', error.stack),
    );
    this.inFlight.add(work);
    void work.finally(() => this.inFlight.delete(work));
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(this.inFlight);
  }

  /** Confirma a conta, ou recusa: 400 pelo link, e só depois 401 pela senha. */
  async confirm(
    email: string,
    password: string,
    token: string,
  ): Promise<Account> {
    const id = await this.tokens.findConfirmationUser(token, email);
    if (!id) throw invalidLink();
    const hash = await this.users.verifiedHash(id, password);
    if (!hash) throw wrongPassword();
    const verified = await this.verifiedHash.run(hash, () =>
      this.verifications.verify(token),
    );
    // Outro pedido usou o link enquanto a senha era conferida.
    if (!verified) throw invalidLink();
    return { id, email: verified.email };
  }

  /** Se recusar a senha, o link continua valendo. */
  async markVerified(userId: string): Promise<boolean> {
    const hash = this.verifiedHash.getStore();
    // Sem ele, quem chama é a recuperação da senha, que já gravou a confirmação.
    if (hash && !(await this.users.confirmEmail(Number(userId), hash)))
      throw wrongPassword();
    return true;
  }

  async send({ email, url }: EmailVerificationLink): Promise<void> {
    // Depois de #, o código não chega a nenhum servidor quando o link é aberto.
    const link = url.replace('?token=', '#');
    await this.mail.send({
      to: email,
      subject: 'Confirme seu e-mail no linkurto',
      html: html`<p>Confirme seu e-mail para começar a usar o linkurto.</p>
        <p>
          <a href="${link}">Confirmar e-mail</a>
        </p>
        <p>O link vale por 24 horas.</p>
        <p>Se não foi você que criou a conta, ignore esta mensagem.</p>`,
    });
  }

  private async register(email: string, password: string): Promise<void> {
    const account = await this.users.register(email, password);
    if (account) {
      const { id, email } = account;
      await this.verifications.send({ id: String(id), email });
    } else {
      await this.sendAccountExists(email);
    }
  }

  private async sendAccountExists(email: string): Promise<void> {
    const page = (path: string) =>
      new URL(path, this.config.get('WEB_URL', { infer: true })).href;
    await this.mail.send({
      to: email.toLowerCase(),
      subject: 'Você já tem uma conta no linkurto',
      html: html`<p>
          Você já tem uma conta no linkurto.
          <a href="${page('/entrar')}">Entre com a sua senha</a> ou
          <a href="${page('/esqueci-a-senha')}">crie outra</a>, se a esqueceu.
        </p>
        <p>Se não foi você que tentou se cadastrar, ignore esta mensagem.</p>`,
    });
  }
}

const invalidLink = () =>
  new BadRequestException(
    'token: este link não serve mais ou é de outro e-mail',
  );

const wrongPassword = () =>
  new UnauthorizedException('E-mail ou senha incorretos');
