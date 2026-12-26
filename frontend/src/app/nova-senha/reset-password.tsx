"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef } from "react";
import { resetPasswordAction } from "../actions";
import { useLinkToken } from "../use-link-token";
import { ResetPasswordForm } from "./reset-password-form";

export function ResetPassword() {
  const token = useLinkToken();
  if (token === null) return <p>Abrindo o link…</p>;
  // Outro link aberto na mesma aba começa do zero.
  return <ResetWithLink key={token} token={token} />;
}

function ResetWithLink({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState(resetPasswordAction, {});
  const nextRef = useRef<HTMLAnchorElement>(null);
  const id = useId();
  const changed = Boolean(state.changed);
  const broken = !token || Boolean(state.invalidFields?.includes("token"));

  // O formulário, que tinha o foco, sai da página.
  useEffect(() => {
    if (changed || state.error) nextRef.current?.focus();
  }, [changed, state]);

  return (
    <>
      {!changed && !broken && (
        <ResetPasswordForm
          token={token}
          state={state}
          action={formAction}
          pending={pending}
        />
      )}
      <p id={`${id}-resultado`} role="status" className="empty:sr-only">
        {changed &&
          "Senha trocada. Todos os aparelhos saíram da conta. Entre com a senha nova."}
      </p>
      {broken && (
        <p
          id={`${id}-erro`}
          role="alert"
          className="text-red-700 dark:text-red-400"
        >
          Este link não serve mais ou está incompleto. Ele vale por 1 hora e
          funciona uma vez só.
        </p>
      )}
      {(changed || broken) && (
        <Link
          ref={nextRef}
          href={changed ? "/entrar" : "/esqueci-a-senha"}
          // O foco pode cortar o anúncio: assim, o resultado é lido com o link.
          aria-describedby={changed ? `${id}-resultado` : `${id}-erro`}
          className="self-start font-medium text-blue-700 underline underline-offset-4 dark:text-blue-400"
        >
          {changed ? "Entrar" : "Pedir outro link"}
        </Link>
      )}
    </>
  );
}
