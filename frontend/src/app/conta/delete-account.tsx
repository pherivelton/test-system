"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { deleteAccountAction } from "../actions";
import { passwordInputProps } from "../new-password-fields";
import { useClearOnLeave } from "../use-clear-on-leave";

type Refusal = { error: string; invalidFields?: string[] };

export function DeleteAccount() {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [refusal, setRefusal] = useState<Refusal>();
  const [pending, startTransition] = useTransition();

  useClearOnLeave(formRef, () => {
    setRefusal(undefined);
    // Escondida aberta, a confirmação bloquearia os cliques na outra página.
    dialog.current?.close();
  });

  function refuse(reason: Refusal) {
    setRefusal(reason);
    formRef.current?.reset();
    passwordRef.current?.focus();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const password = passwordRef.current?.value;
    if (!password) {
      refuse({ error: "Digite a sua senha.", invalidFields: ["password"] });
      return;
    }
    setRefusal(undefined);
    const formData = new FormData();
    formData.set("password", password);
    startTransition(async () => {
      const result = await deleteAccountAction(formData);
      if (result) return refuse(result);
      // Recarrega tudo: o Next.js guarda as páginas visitadas, e o botão
      // "voltar" mostraria os dados da conta excluída.
      window.location.replace("/entrar");
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="self-start rounded-lg border border-zinc-400 px-4 py-2 font-medium text-red-700 hover:bg-zinc-100 dark:border-zinc-600 dark:text-red-400 dark:hover:bg-zinc-800"
      >
        Excluir minha conta
      </button>
      <dialog
        ref={dialog}
        role="alertdialog"
        aria-labelledby={`${id}-titulo`}
        aria-describedby={`${id}-aviso`}
        // Fechar não interromperia a exclusão, e pareceria que sim. O onCancel é
        // para os navegadores sem closedby, e só impede o primeiro Esc.
        closedby={pending ? "none" : "closerequest"}
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
        onClose={() => {
          formRef.current?.reset();
          setRefusal(undefined);
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-zinc-300 bg-background p-6 text-foreground backdrop:bg-black/50 dark:border-zinc-700"
      >
        {/* Sem os balões do navegador: as mensagens são as da tela e as da API. */}
        <form
          ref={formRef}
          onSubmit={submit}
          noValidate
          className="flex flex-col gap-4"
        >
          <h2 id={`${id}-titulo`} className="text-lg font-semibold">
            Excluir a conta?
          </h2>
          <div id={`${id}-aviso`} className="flex flex-col gap-1 text-sm">
            <p>
              A conta, os seus links e as estatísticas deles serão apagados. Os
              links curtos param de funcionar.
            </p>
            <p>
              Um link desativado por abuso continua guardado, sem ligação com a
              conta.
            </p>
            <p className="font-medium">Não dá para desfazer.</p>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor={`${id}-senha`} className="font-medium">
              Senha
            </label>
            <input
              ref={passwordRef}
              id={`${id}-senha`}
              {...passwordInputProps(false, "current-password")}
              aria-invalid={
                refusal?.invalidFields?.includes("password") || undefined
              }
              aria-describedby={refusal && `${id}-erro`}
              className="rounded-lg border border-zinc-500 bg-transparent px-3 py-2"
            />
            {refusal && (
              <p
                id={`${id}-erro`}
                role="alert"
                className="text-sm text-red-700 dark:text-red-400"
              >
                {refusal.error}
              </p>
            )}
          </div>
          <p role="status" className="sr-only">
            {pending && "Excluindo a conta…"}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                if (!pending) dialog.current?.close();
              }}
              aria-disabled={pending}
              className="rounded-lg border border-zinc-400 px-4 py-2 font-medium hover:bg-zinc-100 aria-disabled:opacity-60 dark:border-zinc-600 dark:hover:bg-zinc-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              aria-disabled={pending}
              className="rounded-lg bg-red-700 px-4 py-2 font-medium text-white hover:bg-red-800 aria-disabled:opacity-60"
            >
              {pending ? "Excluindo…" : "Excluir conta"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
