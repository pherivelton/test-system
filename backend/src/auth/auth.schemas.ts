import { z } from 'zod';
import { containsEmailPart, isEasyToGuess } from './password-strength.js';

const email = z
  .string('deve ser um e-mail válido')
  .trim()
  .pipe(
    z
      .email('deve ser um e-mail válido')
      // abort: com um e-mail gigante, procurar as partes dele na senha travaria
      // a API por segundos.
      .max(254, { error: 'deve ter no máximo 254 caracteres', abort: true }),
  );

// A tela mostra estas regras: mude também frontend/src/lib/sign-up-rules.ts.
export const signUpSchema = z
  .object({
    email,
    password: z
      .string('deve ter de 12 a 128 caracteres')
      .min(12, 'deve ter de 12 a 128 caracteres')
      .max(128, 'deve ter de 12 a 128 caracteres')
      .regex(/\p{Lu}/u, 'precisa de uma letra maiúscula')
      .regex(/\p{Ll}/u, 'precisa de uma letra minúscula')
      .regex(/\d/, 'precisa de um número')
      // Pontuação ou símbolo; espaço não conta.
      .regex(/[\p{P}\p{S}]/u, 'precisa de um caractere especial, como ! ou @'),
  })
  .refine(({ email, password }) => !containsEmailPart(password, email), {
    path: ['password'],
    error: 'não pode ter partes do seu e-mail',
  })
  .refine(({ password }) => !isEasyToGuess(password), {
    path: ['password'],
    error: 'é fácil de adivinhar, escolha uma menos comum',
    // Só depois das outras regras, para não somar mais um erro a elas.
    when: ({ issues }) => issues.length === 0,
  });

// Sem as regras do cadastro: aqui, uma senha fora da regra é só uma senha errada.
export const signInSchema = z.object({
  email,
  password: z.string('é obrigatória').min(1, 'é obrigatória'),
});

// Nenhuma conta tem senha maior: conferi-la só gastaria o servidor.
const currentPassword = z
  .string('é obrigatória')
  .min(1, 'é obrigatória')
  .max(128, 'está incorreta');

export const deleteAccountSchema = z.object({ password: currentPassword });

export const changePasswordSchema = z
  .object({
    currentPassword,
    newPassword: z.string('é obrigatória').min(1, 'é obrigatória'),
  })
  .refine((body) => body.newPassword !== body.currentPassword, {
    path: ['newPassword'],
    error: 'deve ser diferente da atual',
  });

export const forgotPasswordSchema = z.object({ email });

// As regras que precisam do e-mail são conferidas depois: o pedido não o traz.
export const resetPasswordSchema = z.object({
  token: z.string('é obrigatório').min(1, 'é obrigatório'),
  password: signUpSchema.shape.password,
});

// Aqui também, uma senha fora da regra é só uma senha errada.
export const confirmEmailSchema = signInSchema.extend({
  token: resetPasswordSchema.shape.token,
});

/** O que falta na senha nova de uma conta que já existe: as regras do cadastro. */
export function passwordProblems(email: string, password: string): string[] {
  const { error } = signUpSchema.safeParse({ email, password });
  return error?.issues.map(({ message }) => message) ?? [];
}

export type SignUp = z.infer<typeof signUpSchema>;
export type SignIn = z.infer<typeof signInSchema>;
export type ChangePassword = z.infer<typeof changePasswordSchema>;
export type DeleteAccount = z.infer<typeof deleteAccountSchema>;
export type ForgotPassword = z.infer<typeof forgotPasswordSchema>;
export type ConfirmEmail = z.infer<typeof confirmEmailSchema>;
export type ResetPassword = z.infer<typeof resetPasswordSchema>;
