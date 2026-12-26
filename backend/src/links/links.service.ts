import {
  ConflictException,
  GoneException,
  type HttpException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Raw, Repository, type FindOptionsWhere } from 'typeorm';
import {
  isForeignKeyViolation,
  isUniqueViolation,
} from '../common/constraint-violation.js';
import { ClickFailure } from './click-failure.entity.js';
import { Click } from './click.entity.js';
import { DevicesService, type Visitor } from './devices.service.js';
import { CODE_PATTERN, generateCode } from './generate-code.js';
import { LinkDisabledException } from './link-disabled.exception.js';
import { Link } from './link.entity.js';
import { linkNotFound } from './link-not-found.js';
import type { CreateLink, UpdateLink } from './links.schemas.js';

const MAX_ATTEMPTS = 5;

// Vai no próprio comando que abre, muda ou apaga o link: conferir antes deixaria
// um bloqueio passar no meio. "id" e o segundo "disabledAt" são da conta.
const NOT_DISABLED = Raw(
  (disabledAt) => `${disabledAt} IS NULL AND NOT EXISTS
    (SELECT 1 FROM users WHERE id = "userId" AND "disabledAt" IS NOT NULL)`,
);

@Injectable()
export class LinksService {
  private readonly logger = new Logger(LinksService.name);

  constructor(
    @InjectRepository(Link) private readonly links: Repository<Link>,
    private readonly devices: DevicesService,
  ) {}

  /** Um código sorteado que já existe é trocado por outro; um escolhido, não. */
  async create(
    { url, code, expiresAt }: CreateLink,
    userId: number,
  ): Promise<Link> {
    for (let attempt = 1; ; attempt++) {
      try {
        const { userId: _, ...link } = await this.links.save(
          this.links.create({
            url,
            code: code ?? generateCode(),
            expiresAt: expiresAt ?? null,
            userId,
          }),
        );
        return link;
      } catch (error) {
        // A conta foi excluída depois de a sessão ser conferida.
        if (isForeignKeyViolation(error)) throw new UnauthorizedException();
        if (!isUniqueViolation(error)) throw error;
        if (code) throw new ConflictException('code: já está em uso');
        if (attempt === MAX_ATTEMPTS) throw error;
      }
    }
  }

  findAll(userId: number): Promise<Link[]> {
    return this.links.find({ where: { userId }, order: { id: 'DESC' } });
  }

  /**
   * Muda só os campos enviados. O próprio UPDATE compara a URL com a atual, para
   * a data da troca ficar certa mesmo com duas edições simultâneas.
   */
  async update(id: number, userId: number, changes: UpdateLink): Promise<Link> {
    const { raw } = await this.links
      .createQueryBuilder()
      .update()
      .set({
        ...changes,
        ...(changes.url && {
          urlChangedAt: () =>
            'CASE WHEN url = :newUrl THEN "urlChangedAt" ELSE now() END',
        }),
      })
      .where({ id, userId, disabledAt: NOT_DISABLED })
      .setParameter('newUrl', changes.url)
      .returning('*')
      .execute();
    const [row] = raw as Link[];
    if (!row) throw await this.notChanged(id, userId);
    const { userId: _, ...link } = row;
    return link;
  }

  /** O link de outra pessoa dá o mesmo 404 de um que não existe. */
  async remove(id: number, userId: number): Promise<void> {
    const { affected } = await this.links.delete({
      id,
      userId,
      disabledAt: NOT_DISABLED,
    });
    if (!affected) throw await this.notChanged(id, userId);
  }

  async getUrl(code: string): Promise<string> {
    assertCode(code);
    const link = await this.links.findOneBy(activeLink(code));
    if (!link) throw await this.unavailable(code);
    return link.url;
  }

  /**
   * Uma falha ao gravar não impede o link de abrir: ela fica registrada, e só o
   * clique se perde.
   */
  async registerClick(
    code: string,
    referrer: string | null,
    visitor: Visitor,
  ): Promise<void> {
    let isActive: boolean;
    try {
      isActive = await this.saveClick(code, referrer, visitor);
    } catch (error) {
      await this.saveFailure(code, error as Error & { code?: string });
      return;
    }
    if (!isActive) throw await this.unavailable(code);
  }

  /**
   * Confere a validade e soma 1 clique em um único UPDATE. Em passos separados,
   * perderia cliques simultâneos e contaria fora do prazo.
   * O clique e o aparelho vão na mesma transação: ou os três ficam, ou nenhum.
   */
  private async saveClick(
    code: string,
    referrer: string | null,
    visitor: Visitor,
  ): Promise<boolean> {
    const device = this.devices.describe(visitor);
    return this.links.manager.transaction(async (manager) => {
      // Outra operação pode prender o link: melhor perder o clique do que não abrir.
      await manager.query(`SET LOCAL lock_timeout = '2s'`);
      const { raw } = await manager
        .createQueryBuilder()
        .update(Link)
        .set({ clicks: () => 'clicks + 1' })
        .where(activeLink(code))
        .returning('id')
        .execute();
      const [link] = raw as Pick<Link, 'id'>[];
      if (!link) return false;
      await manager.insert(Click, { linkId: link.id, referrer });
      await this.devices.save(manager, link.id, device);
      return true;
    });
  }

  /** Só o código e a mensagem: outros campos do erro trazem dados do clique. */
  private async saveFailure(
    linkCode: string,
    { code, message }: Error & { code?: string },
  ): Promise<void> {
    this.logger.error(`Clique não gravado em ${linkCode}: ${code} ${message}`);
    try {
      await this.links.manager.insert(ClickFailure, {
        linkCode,
        errorCode: code ?? null,
        message: message.slice(0, 500),
      });
    } catch (error) {
      this.logger.error(`Falha não gravada: ${(error as Error).message}`);
    }
  }

  /** Por que o link não pôde ser editado nem excluído. */
  private async notChanged(id: number, userId: number): Promise<HttpException> {
    return (await this.links.existsBy({ id, userId }))
      ? new ConflictException(
          'Este link foi desativado por quem administra o linkurto e não pode ser editado nem excluído',
        )
      : linkNotFound();
  }

  /** Por que o código não abre: o link foi desativado, expirou ou não existe. */
  private async unavailable(code: string): Promise<HttpException> {
    if (await this.links.existsBy({ code, disabledAt: NOT_DISABLED }))
      return new GoneException('Link expirado');
    return (await this.links.existsBy({ code }))
      ? new LinkDisabledException()
      : linkNotFound();
  }
}

/** O prazo é sempre comparado com o relógio do banco, e não com o da API. */
function activeLink(code: string): FindOptionsWhere<Link>[] {
  return [
    { code, disabledAt: NOT_DISABLED, expiresAt: IsNull() },
    {
      code,
      disabledAt: NOT_DISABLED,
      expiresAt: Raw((column) => `${column} > now()`),
    },
  ];
}

/** Evita consultar o banco com algo que nunca seria um código. */
function assertCode(code: string): void {
  if (!CODE_PATTERN.test(code)) throw linkNotFound();
}
