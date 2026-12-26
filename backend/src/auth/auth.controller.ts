import { CurrentUser, Public, SignInService } from '@nestjs/authentication';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Ip,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  minutes,
  SkipThrottle,
  ThrottlerException,
  ThrottlerGuard,
  ThrottlerStorage,
} from '@nestjs/throttler';
import { MailService } from '../mail/mail.service.js';
import {
  changePasswordSchema,
  confirmEmailSchema,
  deleteAccountSchema,
  forgotPasswordSchema,
  passwordProblems,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
  type ChangePassword,
  type ConfirmEmail,
  type DeleteAccount,
  type ForgotPassword,
  type ResetPassword,
  type SignIn,
  type SignUp,
} from './auth.schemas.js';
import { EmailConfirmation } from './email-confirmation.js';
import { PasswordRecovery } from './password-recovery.js';
import { TOO_MANY_ATTEMPTS } from './rate-limit.js';
import { UsersService, type Account } from './users.service.js';

// Limites de cada conta, a cada 15 minutos. Conferir as regras de uma senha nova
// também pesa no servidor, mas não serve para adivinhar a atual.
const PASSWORD_ATTEMPTS = 10;
const NEW_PASSWORD_ATTEMPTS = 100;

@Controller('auth')
export class AuthController {
  constructor(
    private readonly users: UsersService,
    private readonly signInService: SignInService,
    private readonly recovery: PasswordRecovery,
    private readonly confirmation: EmailConfirmation,
    private readonly mail: MailService,
    @Inject(ThrottlerStorage) private readonly attempts: ThrottlerStorage,
  ) {}

  // A mesma resposta com ou sem conta, e antes de procurá-la.
  @Public()
  @Post('sign-up')
  @HttpCode(202)
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ email: true }) // Aqui não há senha para adivinhar.
  async signUp(
    @Body({ schema: signUpSchema }) { email, password }: SignUp,
    @Ip() ip: string,
  ): Promise<void> {
    await this.mail.countRequest('sign-up', email, ip);
    this.confirmation.signUp(email, password);
  }

  @Public()
  @Post('confirm-email')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  async confirmEmail(
    @Body({ schema: confirmEmailSchema })
    { email, password, token }: ConfirmEmail,
  ): Promise<Account> {
    return this.startSession(
      await this.confirmation.confirm(email, password, token),
    );
  }

  @Public()
  @Post('sign-in')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  async signIn(
    @Body({ schema: signInSchema }) { email, password }: SignIn,
  ): Promise<Account> {
    const account = await this.users.verify(email, password);
    // A mesma resposta sem conta, com a senha errada ou sem confirmar o e-mail,
    // para não revelar quem tem conta.
    if (!account) {
      throw new UnauthorizedException(
        'Não foi possível entrar. Confira o e-mail e a senha. Se você acabou de criar a conta, abra antes o link que enviamos para o seu e-mail',
      );
    }
    return this.startSession(account);
  }

  // A mesma resposta com ou sem conta, e antes de procurá-la.
  @Public()
  @Post('forgot-password')
  @HttpCode(202)
  async forgotPassword(
    @Body({ schema: forgotPasswordSchema }) { email }: ForgotPassword,
    @Ip() ip: string,
  ): Promise<void> {
    await this.mail.countRequest('recovery', email, ip);
    this.recovery.request(email);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(204)
  @UseGuards(ThrottlerGuard)
  @SkipThrottle({ email: true }) // O pedido não traz o e-mail.
  async resetPassword(
    @Body({ schema: resetPasswordSchema }) { token, password }: ResetPassword,
  ): Promise<void> {
    await this.recovery.reset(token, password);
  }

  @Post('sign-out')
  @HttpCode(204)
  async signOut(): Promise<void> {
    await this.signInService.signOut();
  }

  @Get('me')
  me(@CurrentUser() account: Account): Account {
    return account;
  }

  @Post('change-password')
  @HttpCode(204)
  async changePassword(
    @Body({ schema: changePasswordSchema })
    { currentPassword, newPassword }: ChangePassword,
    @CurrentUser() account: Account,
  ): Promise<void> {
    const { id, email } = account;
    await this.countAttempt(`new-password:${id}`, NEW_PASSWORD_ATTEMPTS);
    const problems = passwordProblems(email, newPassword);
    if (problems.length > 0) {
      throw new BadRequestException(
        problems.map((text) => `newPassword: ${text}`),
      );
    }
    await this.countPasswordAttempt(id);
    if (!(await this.users.changePassword(id, currentPassword, newPassword))) {
      // Não é 401: a tela trataria como sessão encerrada.
      throw new BadRequestException('currentPassword: está incorreta');
    }
    // Todas as sessões acabaram, até a de quem trocou: alguém pode ter copiado o
    // cookie dela.
    await this.startSession(account);
  }

  // POST, e não DELETE: a senha vai no corpo, que alguns servidores descartam.
  @Post('delete-account')
  @HttpCode(204)
  async deleteAccount(
    @Body({ schema: deleteAccountSchema }) { password }: DeleteAccount,
    @CurrentUser('id') id: number,
  ): Promise<void> {
    await this.countPasswordAttempt(id);
    if (!(await this.users.delete(id, password))) {
      throw new BadRequestException('password: está incorreta');
    }
  }

  /** Quem pegou uma sessão aberta não pode usá-la para adivinhar a senha. */
  private countPasswordAttempt(id: number): Promise<void> {
    return this.countAttempt(`password:${id}`, PASSWORD_ATTEMPTS);
  }

  private async countAttempt(key: string, limit: number): Promise<void> {
    const { isBlocked } = await this.attempts.increment(
      key,
      minutes(15),
      limit,
      0,
      'password',
    );
    if (isBlocked) throw new ThrottlerException(TOO_MANY_ATTEMPTS);
  }

  /** Cria a sessão; o próprio pacote coloca o cookie na resposta. */
  private async startSession(account: Account): Promise<Account> {
    await this.signInService.signIn(String(account.id), { method: 'password' });
    return account;
  }
}
