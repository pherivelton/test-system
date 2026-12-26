import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmEmail } from "./confirm-email";

export const metadata: Metadata = { title: "Confirmar e-mail" };

const linkClassName =
  "font-medium text-blue-700 underline underline-offset-4 dark:text-blue-400";

export default function ConfirmEmailPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-col gap-6 px-4 py-10 sm:py-16">
      <h1 tabIndex={-1} className="text-2xl font-semibold">
        Confirmar e-mail
      </h1>
      <ConfirmEmail />
      <p className="text-zinc-600 dark:text-zinc-400">
        O link vale por 24 horas e funciona uma vez só. Se ele não servir mais,{" "}
        <Link href="/criar-conta" className={linkClassName}>
          crie a conta de novo
        </Link>{" "}
        para receber outro. Se a senha não for aceita,{" "}
        <Link href="/esqueci-a-senha" className={linkClassName}>
          crie outra senha
        </Link>
        , o que também confirma o e-mail. Se você já confirmou o e-mail, é só{" "}
        <Link href="/entrar" className={linkClassName}>
          entrar
        </Link>
        .
      </p>
    </main>
  );
}
