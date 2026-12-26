"use client";

import { confirmEmailAction } from "../actions";
import { AuthForm } from "../auth-form";
import { useLinkToken } from "../use-link-token";

/** Pede a senha: só abrir o link não prova que a conta é de quem o recebeu. */
export function ConfirmEmail() {
  const token = useLinkToken();
  if (token === null) return <p>Abrindo o link…</p>;
  if (!token) {
    return (
      <p role="alert" className="text-red-700 dark:text-red-400">
        Este link está incompleto. Abra-o de novo pelo e-mail que enviamos.
      </p>
    );
  }
  return (
    <>
      <p>Digite o e-mail e a senha que você escolheu ao criar a conta.</p>
      <AuthForm
        key={token} // Outro link aberto na mesma aba começa do zero.
        action={(previous, formData) => {
          formData.set("token", token);
          return confirmEmailAction(previous, formData);
        }}
        button="Confirmar e entrar"
        pendingButton="Confirmando…"
      />
    </>
  );
}
