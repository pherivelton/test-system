import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  DataSource,
  IsNull,
  Raw,
  type EntityTarget,
  type FindOptionsWhere,
  type ObjectLiteral,
} from 'typeorm';
import { EmailToken } from '../auth/email-token.entity.js';
import { User } from '../auth/user.entity.js';
import { ClickFailure } from './click-failure.entity.js';
import { Click } from './click.entity.js';
import { LinkDevice } from './link-device.entity.js';

const ONE_DAY = 24 * 60 * 60 * 1000;

/**
 * Apaga os cliques e as falhas com mais de 30 dias, o maior período das
 * estatísticas, e os aparelhos sem acesso nesse tempo. O total de cada link
 * fica em links.clicks e não muda. Apaga também os links de e-mail vencidos e as
 * contas de 7 dias que ninguém confirmou.
 */
@Injectable()
export class ClickCleanupService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ClickCleanupService.name);
  private timer?: NodeJS.Timeout;

  constructor(@InjectDataSource() private readonly db: DataSource) {}

  // Sem esperar: com muitos cliques, os links ficariam fora do ar até acabar.
  onApplicationBootstrap(): void {
    void this.deleteAllOld();
    this.timer = setInterval(() => void this.deleteAllOld(), ONE_DAY);
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  private async deleteAllOld(): Promise<void> {
    await this.deleteOld(Click, { createdAt: olderThan('30 days') });
    await this.deleteOld(ClickFailure, { createdAt: olderThan('30 days') });
    await this.deleteOld(LinkDevice, { lastSeenAt: olderThan('30 days') });
    await this.deleteOld(EmailToken, { expiresAt: olderThan('0 days') });
    await this.deleteOld(User, {
      emailVerifiedAt: IsNull(),
      disabledAt: IsNull(), // Uma bloqueada fica, para o e-mail não ficar livre.
      createdAt: olderThan('7 days'),
      // Quem repetiu o cadastro agora ainda pode ter um link que vale.
      id: Raw(
        (id) =>
          `${id} NOT IN (SELECT "userId" FROM email_tokens WHERE "expiresAt" > now())`,
      ),
    });
  }

  /** Uma falha não derruba a API: a próxima limpeza apaga o que ficou. */
  private async deleteOld<T extends ObjectLiteral>(
    entity: EntityTarget<T> & Function,
    where: FindOptionsWhere<T>,
  ): Promise<void> {
    try {
      await this.db.manager.delete(entity, where);
    } catch (error) {
      this.logger.error(`Não foi possível limpar ${entity.name}`, error);
    }
  }
}

const olderThan = (interval: string) =>
  Raw((column) => `${column} < now() - interval '${interval}'`);
