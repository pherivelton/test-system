import { Inject, Injectable, Logger } from '@nestjs/common';
import { MailError, Mailer, type MailSendOptions } from '@nestjs/mail';
import {
  hours,
  normalizeIp,
  ThrottlerException,
  ThrottlerStorage,
} from '@nestjs/throttler';
import { clientAddress } from '../common/client-address.js';

// Limites por hora. Sem eles, daria para encher a caixa de entrada de alguém e
// gastar a cota do serviço de e-mail.
const MAILS_PER_ADDRESS = 10;
const MAILS_PER_EMAIL = 3;

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(
    private readonly mailer: Mailer,
    @Inject(ThrottlerStorage) private readonly requests: ThrottlerStorage,
  ) {}

  /**
   * Conta um pedido que pode enviar um e-mail, ou responde 429. Chame antes de
   * procurar a conta: contar só quando ela existe revelaria quem tem conta.
   */
  async countRequest(
    kind: 'recovery' | 'sign-up',
    email: string,
    ip: string | undefined,
  ): Promise<void> {
    // O que não é um IP conta junto, para não escapar do limite.
    const address = normalizeIp(clientAddress(ip) ?? 'desconhecido');
    await this.count(`mail:${address}`, MAILS_PER_ADDRESS);
    // Separado por tipo: repetir o cadastro com o e-mail de alguém não pode
    // impedir essa pessoa de recuperar a senha.
    // Pelo endereço exato: se ana+1@ contasse junto com ana@, daria para esgotar
    // os pedidos dela sem que ela recebesse nenhum link.
    await this.count(`mail:${kind}:${email.toLowerCase()}`, MAILS_PER_EMAIL);
  }

  /** Nunca falha: quem fez o pedido já recebeu a resposta. */
  async send(message: MailSendOptions): Promise<void> {
    try {
      await this.mailer.send(message);
    } catch (error) {
      // Sem a mensagem do erro, que pode ter o e-mail da pessoa. O código de
      // uma falha de conexão, como ECONNREFUSED, vem na causa.
      const { name, code, phase, permanent, cause } = error as MailError & {
        phase?: string;
        cause?: { code?: string };
      };
      const reason = [
        name,
        code ?? cause?.code ?? phase,
        permanent && 'permanente',
      ];
      this.logger.error(
        `Não foi possível enviar um e-mail: ${reason.filter(Boolean).join(' ')}`,
      );
    }
  }

  private async count(key: string, limit: number): Promise<void> {
    const { isBlocked } = await this.requests.increment(
      key,
      hours(1),
      limit,
      0,
      'mail',
    );
    if (isBlocked) {
      throw new ThrottlerException(
        'Muitos pedidos. Espere 1 hora e tente de novo',
      );
    }
  }
}
