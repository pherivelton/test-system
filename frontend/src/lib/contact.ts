/**
 * O e-mail de quem administra o linkurto. Fica gravado no build (next.config.ts),
 * que falha sem ele: ninguém teria como denunciar um link, contestar um bloqueio
 * ou pedir a exclusão dos próprios dados.
 */
export function contactEmail(): string {
  const email = process.env.PRIVACY_EMAIL;
  if (!email) {
    throw new Error("Defina PRIVACY_EMAIL (veja frontend/.env.example)");
  }
  return email;
}
