import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDisabledAtToLinksAndUsers1798309040713 implements MigrationInterface {
  name = 'AddDisabledAtToLinksAndUsers1798309040713';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "links" ADD "disabledAt" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "disabledAt" TIMESTAMP WITH TIME ZONE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Sem a coluna, os links de golpe voltariam a abrir. Expirados e sem dono, eles
    // não abrem, ninguém os edita nem exclui, e o código continua ocupado. As
    // contas bloqueadas voltam a entrar: anote quais são antes.
    await queryRunner.query(
      `UPDATE "links" SET "expiresAt" = LEAST("expiresAt", now()), "userId" = NULL
        WHERE "disabledAt" IS NOT NULL
          OR "userId" IN (SELECT id FROM "users" WHERE "disabledAt" IS NOT NULL)`,
    );
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "disabledAt"`);
    await queryRunner.query(`ALTER TABLE "links" DROP COLUMN "disabledAt"`);
  }
}
