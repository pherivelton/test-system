import { AsyncLocalStorage } from 'node:async_hooks';
import {
  AuthenticationRegistry,
  PasswordResetHandler,
  PasswordResetService,
  type PasswordResetAccount,
  type PasswordResetLink,
} from '@nestjs/authentication';
import { BadRequestException, Injectable } from '@nestjs/common';
import { html } from '@nestjs/mail';
import { MailService } from '../mail/mail.service.js';
import { passwordProblems } from './auth.schemas.js';
import { UsersService } from './users.service.js';

/**
 * Cria outra senha por um link enviado ao e-mail da conta. O pacote cuida do
 * código, da validade e do uso único; aqui ficam as contas e o envio.
 */
@Injectable()
export class PasswordRecovery extends PasswordResetHandler {
  // O hash do banco quando o link foi conferido. O pacote não o repassa para
  // updatePassword().
  private readonly checked = new AsyncLocalStorage<{
    passwordHash?: string;
  }>();

  constructor(
    registry: AuthenticationRegistry,
    private readonly resets: PasswordResetService,
    private readonly users: UsersService,
    private readonly mail: MailService,
  ) {
    super();
    registry.registerHandler('passwordReset', this);
  }

  /** Volta na hora: procurar a conta e enviar o link acontecem depois. */
  request(email: string): void {
    this.resets.request(email);
  }

  /** Troca a senha e encerra todas as sessões, ou recusa com 400. */
  async reset(token: string, password: string): Promise<void> {
    const result = await this.checked.run({}, () =>
      this.resets.reset(token, password),
    );
    if (!result) throw invalidLink();
  }

  async findUser(email: string): Promise<PasswordResetAccount | null> {
    const user = await this.users.findWithHash(email);
    // Bloqueada, a conta é como se não existisse: nada é enviado nem muda.
    if (!user || user.disabledAt) return null;
    const checked = this.checked.getStore();
    if (checked) checked.passwordHash = user.passwordHash;
    return {
      id: String(user.id),
      email: user.email,
      // Trocar a senha invalida o link. Sem confirmar, não: repetir o cadastro
      // com o e-mail de alguém impediria essa pessoa de recuperar a conta.
      passwordHash: user.emailVerifiedAt ? user.passwordHash : null,
    };
  }

  /** Se recusar a senha, o link continua valendo. */
  validateNewPassword({ email }: PasswordResetAccount, password: string): void {
    const problems = passwordProblems(email, password);
    if (problems.length > 0) {
      throw new BadRequestException(
        problems.map((text) => `password: ${text}`),
      );
    }
  }

  // Calcular o hash demora, e outra troca pode terminar no meio: vale a outra.
  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    const replaced = this.checked.getStore()!.passwordHash!;
    if (!(await this.users.replaceHash(Number(userId), replaced, passwordHash)))
      throw invalidLink();
  }

  async send({ email, url }: PasswordResetLink): Promise<void> {
    // Depois de #, o código não chega a nenhum servidor quando o link é aberto.
    const link = url.replace('?token=', '#');
    await this.mail.send({
      to: email,
      subject: 'Crie outra senha no linkurto',
      html: html`<p>Recebemos um pedido para criar outra senha no linkurto.</p>
        <p>
          <a href="${link}">Criar outra senha</a>
        </p>
        <p>O link vale por 1 hora e funciona uma vez só.</p>
        <p>
          Se não foi você que pediu, ignore esta mensagem. A sua senha continua
          a mesma.
        </p>`,
    });
  }
}

const invalidLink = () =>
  new BadRequestException('token: este link não serve mais, peça outro');
