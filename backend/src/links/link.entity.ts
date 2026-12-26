import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../auth/user.entity.js';

@Entity('links')
export class Link {
  @PrimaryGeneratedColumn()
  id: number;

  // A garantia de que não há códigos repetidos é do banco, não do código.
  @Column({ type: 'varchar', length: 30, unique: true })
  code: string;

  @Column({ type: 'text' })
  url: string;

  @Column({ type: 'integer', default: 0 })
  clicks: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  // Vazio: não expira.
  @Column({ type: 'timestamptz', nullable: true })
  expiresAt: Date | null;

  // Vazio: a URL ainda é a da criação.
  @Column({ type: 'timestamptz', nullable: true })
  urlChangedAt: Date | null;

  // Vazio: no ar. Quem o muda é o comando de moderação (src/moderate.ts).
  @Column({ type: 'timestamptz', nullable: true })
  disabledAt: Date | null;

  // Vazio nos links criados antes do login, que só redirecionam, e nos
  // desativados de uma conta excluída.
  // Fora das consultas comuns: a dona do link já sabe quem é.
  @Index()
  @Column({ type: 'integer', nullable: true, select: false })
  userId?: number | null;

  // Sem a conta, o link continua redirecionando.
  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'userId' })
  user?: User | null;
}
