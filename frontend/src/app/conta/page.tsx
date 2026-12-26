import type { Metadata } from "next";
import { Suspense } from "react";
import { getAccount } from "@/lib/api";
import { BackLink } from "../back-link";
import { ChangePasswordForm } from "./change-password-form";
import { DeleteAccount } from "./delete-account";

export const metadata: Metadata = { title: "Minha conta" };

export default function AccountPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-10 px-4 py-10 sm:py-16">
      <header className="flex flex-col gap-4">
        <BackLink />
        <h1 tabIndex={-1} className="text-3xl font-semibold tracking-tight">
          Minha conta
        </h1>
      </header>
      <Suspense
        fallback={
          <p className="text-zinc-600 dark:text-zinc-400">Carregando conta…</p>
        }
      >
        <Account />
      </Suspense>
    </main>
  );
}

async function Account() {
  const { email } = await getAccount();
  return (
    <>
      <p className="break-all">{email}</p>
      <section className="flex max-w-sm flex-col gap-4">
        <h2 className="text-lg font-semibold">Trocar a senha</h2>
        <ChangePasswordForm email={email} />
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">Excluir a conta</h2>
        <p className="text-zinc-600 dark:text-zinc-400">
          Apaga a conta e os seus links, que param de funcionar. Um link
          desativado por abuso continua guardado, sem ligação com a conta.
        </p>
        <DeleteAccount />
      </section>
    </>
  );
}
