import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  // Sempre em minúsculas (UsersService), para a mesma pessoa não ter duas contas.
  @Column({ type: 'varchar', length: 254, unique: true })
  email: string;

  // Fora das consultas comuns, para não vazar em uma resposta.
  @Column({ type: 'text', select: false })
  passwordHash: string;

  // Vazio: a pessoa ainda não provou que o e-mail é dela, e a conta não entra.
  @Column({ type: 'timestamptz', nullable: true })
  emailVerifiedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
