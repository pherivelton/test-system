import { PasswordHasher } from '@nestjs/authentication';
import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Link } from '../links/link.entity.js';
import { Session } from './session.entity.js';
import { User } from './user.entity.js';

/** O que o resto do sistema vê de uma conta: nunca a senha. */
export type Account = Pick<User, 'id' | 'email'>;

// Mantém a data de quem já tinha confirmado.
const CONFIRMED = {
  emailVerifiedAt: () => 'COALESCE("emailVerifiedAt", now())',
};

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  /**
   * Cria a conta, ou troca a senha de uma ainda não confirmada. Devolve null se
   * ela já foi confirmada ou está bloqueada, e nada muda. É um comando só porque
   * ela pode ser confirmada no mesmo instante.
   */
  async register(rawEmail: string, password: string): Promise<Account | null> {
    const email = rawEmail.toLowerCase();
    const passwordHash = await this.passwordHasher.hash(password);
    try {
      const [account] = await this.users.query<Account[]>(
        `INSERT INTO users (email, "passwordHash") VALUES ($1, $2)
          ON CONFLICT (email) DO UPDATE SET "passwordHash" = EXCLUDED."passwordHash"
          WHERE users."emailVerifiedAt" IS NULL AND users."disabledAt" IS NULL
          RETURNING id, email`,
        [email, passwordHash],
      );
      return account ?? null;
    } catch (error) {
      throw withoutParameters(error);
    }
  }

  /** Só para o login: o hash não pode ir para uma resposta nem para o log. */
  findWithHash(rawEmail: string): Promise<User | null> {
    return this.users.findOne({
      where: { email: rawEmail.toLowerCase() },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        emailVerifiedAt: true,
        disabledAt: true,
      },
    });
  }

  /**
   * A conta, ou null se ela não existir, não estiver confirmada ou a senha
   * estiver errada. Só com a senha certa, um erro diz que ela está bloqueada.
   */
  async verify(rawEmail: string, password: string): Promise<Account | null> {
    const user = await this.findWithHash(rawEmail);
    // Sem conta, confere um hash falso: responder mais rápido revelaria quais
    // e-mails existem.
    const valid = await this.passwordHasher.verify(
      password,
      user?.passwordHash,
    );
    if (!user || !valid) return null;
    if (user.disabledAt) throw accountDisabled();
    return user.emailVerifiedAt ? { id: user.id, email: user.email } : null;
  }

  /**
   * Troca a senha e encerra todas as sessões, ou não faz nada dos dois.
   * Devolve false se a senha atual estiver errada. Conferir uma senha demora, e
   * outra troca pode terminar no meio: por isso o UPDATE também a confere.
   */
  async changePassword(
    id: number,
    currentPassword: string,
    newPassword: string,
  ): Promise<boolean> {
    const verifiedHash = await this.verifiedHash(id, currentPassword);
    if (!verifiedHash) return false;
    const passwordHash = await this.passwordHasher.hash(newPassword);
    return this.replaceHash(id, verifiedHash, passwordHash);
  }

  /** Só confirma se o hash do banco ainda for o da senha conferida. */
  async confirmEmail(id: number, passwordHash: string): Promise<boolean> {
    try {
      const { affected } = await this.users.update(
        { id, passwordHash, disabledAt: IsNull() },
        CONFIRMED,
      );
      return Boolean(affected);
    } catch (error) {
      throw withoutParameters(error);
    }
  }

  /**
   * Só troca se o hash do banco ainda for o esperado. Encerra as sessões e
   * confirma o e-mail: quem recuperou a senha provou que ele é seu, e quem está
   * na conta já tinha provado.
   */
  async replaceHash(
    id: number,
    expectedHash: string,
    passwordHash: string,
  ): Promise<boolean> {
    try {
      return await this.users.manager.transaction(async (manager) => {
        const { affected } = await manager.update(
          User,
          { id, passwordHash: expectedHash, disabledAt: IsNull() },
          { passwordHash, ...CONFIRMED },
        );
        if (!affected) return false;
        await manager.delete(Session, { userId: String(id) });
        return true;
      });
    } catch (error) {
      throw withoutParameters(error);
    }
  }

  /**
   * Apaga a conta e tudo o que é dela, menos os links desativados. Devolve false
   * se a senha estiver errada.
   */
  async delete(id: number, password: string): Promise<boolean> {
    const passwordHash = await this.verifiedHash(id, password);
    if (!passwordHash) return false;
    return this.users.manager.transaction(async (manager) => {
      // Trava a conta: um link criado agora espera e depois falha, em vez de
      // sobrar sem dono. A senha pode ter mudado enquanto era conferida.
      const user = await manager.findOne(User, {
        where: { id },
        select: { id: true, passwordHash: true, disabledAt: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (user?.passwordHash !== passwordHash) return false;
      if (user.disabledAt) throw accountDisabled();
      await manager.delete(Session, { userId: String(id) });
      // As falhas guardam o código do link, que a pessoa pode ter escolhido.
      await manager.query(
        `DELETE FROM click_failures WHERE "linkCode" IN
          (SELECT code FROM links WHERE "userId" = $1)`,
        [id],
      );
      // Leva os cliques e aparelhos.
      await manager.delete(Link, { userId: id, disabledAt: IsNull() });
      // Os que sobraram estão desativados: apagá-los liberaria os códigos. Um que
      // foi reativado agora voltaria ao ar sem ninguém para excluí-lo.
      await manager.update(
        Link,
        { userId: id },
        { clicks: 0, disabledAt: () => 'COALESCE("disabledAt", now())' },
      );
      // Eles ficam sem dono quando a conta sai, e nada diz quem os abriu. Só agora,
      // para incluir um clique que estava em andamento.
      for (const table of ['clicks', 'link_devices']) {
        await manager.query(
          `DELETE FROM ${table} WHERE "linkId" IN
            (SELECT id FROM links WHERE "userId" = $1)`,
          [id],
        );
      }
      await manager.delete(User, { id });
      return true;
    });
  }

  /**
   * O hash que está no banco, se a senha for a dele. Só com a senha certa, um
   * erro diz que a conta está bloqueada.
   */
  async verifiedHash(id: number, password: string): Promise<string | null> {
    const user = await this.users.findOne({
      where: { id },
      select: { id: true, passwordHash: true, disabledAt: true },
    });
    const valid = await this.passwordHasher.verify(
      password,
      user?.passwordHash,
    );
    if (!user || !valid) return null;
    if (user.disabledAt) throw accountDisabled();
    return user.passwordHash;
  }

  /** Uma conta bloqueada é como se não existisse: nenhuma sessão dela vale. */
  findById(id: number): Promise<Account | null> {
    return this.users.findOne({
      where: { id, disabledAt: IsNull() },
      select: { id: true, email: true },
    });
  }
}

const accountDisabled = () =>
  new ForbiddenException('Esta conta foi bloqueada');

/** O log mostra os parâmetros da consulta, e um deles é o hash da senha. */
function withoutParameters(error: unknown): Error {
  return Object.assign(error as Error, { parameters: [] });
}
