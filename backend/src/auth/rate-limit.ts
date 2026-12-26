import { minutes, type ThrottlerModuleOptions } from '@nestjs/throttler';
import type { Request } from 'express';

export const TOO_MANY_ATTEMPTS =
  'Muitas tentativas. Espere 15 minutos e tente de novo';

/**
 * Limites para criar conta, confirmar o e-mail, entrar e criar outra senha. O do
 * endereço também protege o servidor, porque conferir uma senha é pesado de
 * propósito.
 */
// shortcut: a contagem fica na memória e zera ao reiniciar; com mais de uma
// instância do backend, guardar em um lugar comum, como o Redis.
export const rateLimits: ThrottlerModuleOptions = {
  errorMessage: TOO_MANY_ATTEMPTS,
  throttlers: [
    { name: 'address', ttl: minutes(15), limit: 100 },
    {
      name: 'email',
      ttl: minutes(15),
      limit: 10,
      getTracker: (request) => emailOf(request as Request),
    },
  ],
};

/** O limite roda antes da validação: o corpo ainda pode ser qualquer coisa. */
function emailOf(request: Request): string {
  const { email } = (request.body ?? {}) as { email?: unknown };
  const normalized =
    typeof email === 'string' ? email.trim().toLowerCase() : '';
  return normalized || `sem e-mail: ${request.ip}`;
}
