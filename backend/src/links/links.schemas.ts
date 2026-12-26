import { z } from 'zod';

const RESERVED_CODES = [
  // Endereços da própria API: um link com esse código nunca abriria.
  'auth',
  'links',
  // Parecem páginas do sistema e serviriam para uma tela de login falsa.
  'admin',
  'api',
  'confirmar-email',
  'conta',
  'criar-conta',
  'denunciar',
  'entrar',
  'esqueci-a-senha',
  'login',
  'nova-senha',
  'privacidade',
  'senha',
  'suporte',
];

export const createLinkSchema = z.object({
  // Só http e https: impede links como "javascript:..." no redirecionamento.
  url: z
    .url({
      protocol: /^https?$/,
      error: 'deve ser uma URL http ou https válida',
    })
    .max(2048, 'deve ter no máximo 2048 caracteres')
    // O PostgreSQL não guarda esse caractere em texto.
    .refine((url) => !url.includes('\0'), 'não pode ter caractere nulo'),
  code: z
    .string('deve ser um texto')
    .regex(
      /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/,
      'deve ter de 3 a 30 letras minúsculas sem acento, números ou hífens, sem hífen no começo ou no fim',
    )
    .refine(
      (code) => !RESERVED_CODES.includes(code),
      'é um nome usado pelo sistema, escolha outro',
    )
    .optional(),
  // O fuso é obrigatório: sem ele, valeria o horário do servidor.
  expiresAt: z.iso
    .datetime({
      offset: true,
      error:
        'deve ser uma data com hora e fuso, como 2030-12-31T23:59:00-03:00',
    })
    .transform((date) => new Date(date))
    .refine((date) => date > new Date(), 'deve ser uma data no futuro')
    .optional(),
});

export type CreateLink = z.infer<typeof createLinkSchema>;

// Recusa outros campos: ignorar o código faria parecer que ele mudou.
export const updateLinkSchema = z
  .strictObject(
    {
      url: createLinkSchema.shape.url.optional(),
      // null tira a validade; sem o campo, ela não muda.
      expiresAt: createLinkSchema.shape.expiresAt.nullable(),
    },
    'só url e expiresAt podem ser mudados',
  )
  .refine(
    (changes) => Object.keys(changes).length > 0,
    'envie url, expiresAt ou os dois',
  );

export type UpdateLink = z.infer<typeof updateLinkSchema>;

// No máximo 30: a API apaga os cliques mais antigos (click-cleanup.service.ts).
export const statsPeriodSchema = z
  .enum(['7', '30'], 'deve ser 7 ou 30')
  .default('30')
  .transform(Number);

// Só dígitos: Number() também aceitaria "1e1" e "0x10".
// O limite é o maior valor que cabe na coluna integer do PostgreSQL.
export const linkIdSchema = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.int().min(1).max(2_147_483_647));
