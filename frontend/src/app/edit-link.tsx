"use client";

import {
  createContext,
  use,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { updateLinkAction } from "./actions";

type LinkToEdit = {
  id: number;
  shortUrl: string;
  url: string;
  expiresAt: string | null;
};
type Refusal = { error: string; invalidFields?: string[] };

const AskToEdit = createContext<(link: LinkToEdit) => void>(() => {});

export function EditButton({ link }: { link: LinkToEdit }) {
  const ask = use(AskToEdit);
  return (
    <button
      type="button"
      onClick={() => ask(link)}
      aria-label={`Editar ${link.shortUrl}`}
      className="rounded-lg border border-zinc-400 px-3 py-1 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800"
    >
      Editar
    </button>
  );
}

const INPUT_CLASS_NAME =
  "min-w-0 rounded-lg border border-zinc-500 bg-transparent px-3 py-2 aria-invalid:border-red-600 dark:scheme-dark dark:aria-invalid:border-red-400";

/**
 * O formulário e o aviso ficam fora da lista porque o item some se o link tiver
 * sido excluído em outra aba, e levaria os dois junto.
 */
export function EditLinkDialog({ children }: { children: ReactNode }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const expiresAtRef = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState<LinkToEdit>();
  const [refusal, setRefusal] = useState<Refusal>();
  const [saved, setSaved] = useState("");
  const [missing, setMissing] = useState("");
  const [pending, startTransition] = useTransition();

  // Ao sair da página, o Next.js só a esconde. Aberta, a janela bloquearia os
  // cliques na outra página.
  useLayoutEffect(() => {
    const element = dialog.current;
    return () => element?.close();
  }, []);

  function ask(link: LinkToEdit) {
    // Na hora: ao abrir, a janela põe o foco no primeiro campo que existir.
    flushSync(() => {
      setLink(link);
      setRefusal(undefined);
      setSaved("");
      setMissing("");
    });
    dialog.current?.showModal();
  }

  function refuse(reason: Refusal) {
    setRefusal(reason);
    const field = refusedField(reason);
    if (field === "url") urlRef.current?.focus();
    if (field === "expiresAt") expiresAtRef.current?.focus();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!link || pending) return;
    const url = urlRef.current?.value;
    const expiresAt = expiresAtRef.current?.value;
    // Só o que mudou: a API recusaria de novo uma validade que já passou.
    const changes = {
      url: url === link.url ? undefined : url,
      expiresAt:
        expiresAt === toFieldValue(link.expiresAt)
          ? undefined
          : expiresAt
            ? new Date(expiresAt).toISOString()
            : null,
    };
    if (changes.url === undefined && changes.expiresAt === undefined) {
      dialog.current?.close();
      return;
    }
    setRefusal(undefined);
    startTransition(async () => {
      const result = await updateLinkAction(link.id, changes);
      if ("error" in result) return refuse(result);
      dialog.current?.close();
      if (result.exists) {
        // Com a janela aberta, o leitor de tela não vê o aviso. Preenchido junto
        // com o fechamento, ele poderia não ser lido.
        setTimeout(() => setSaved(link.shortUrl), 100);
        return;
      }
      setMissing(link.shortUrl);
      // O botão que abriu a janela vai sumir; sem isto, o foco se perde.
      notice.current?.focus();
    });
  }

  const errorId = `${id}-erro`;
  const errorField = refusal && refusedField(refusal);
  const urlInvalid = errorField === "url" || undefined;
  const expiresAtInvalid =
    refusal?.invalidFields?.includes("expiresAt") || undefined;
  const error = refusal && (
    <p
      id={errorId}
      role="alert"
      className="text-sm text-red-700 dark:text-red-400"
    >
      {refusal.error}
    </p>
  );

  return (
    <AskToEdit value={ask}>
      <p
        ref={notice}
        role="status"
        tabIndex={-1}
        className={`text-sm break-all empty:sr-only ${missing ? "text-red-700 dark:text-red-400" : "text-green-800 dark:text-green-400"}`}
      >
        {saved && `Link atualizado: ${saved}`}
        {missing && `Este link não existe mais: ${missing}`}
      </p>
      {children}
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-titulo`}
        aria-describedby={`${id}-link`}
        // Fechar não interromperia o envio, e pareceria que sim. O onCancel é
        // para os navegadores sem closedby, e só impede o primeiro Esc.
        closedby={pending ? "none" : "closerequest"}
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
        // Sem o formulário, a próxima edição começa com os dados atuais.
        onClose={() => setLink(undefined)}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-zinc-300 bg-background p-6 text-foreground backdrop:bg-black/50 dark:border-zinc-700"
      >
        {link && (
          <form onSubmit={submit} className="flex flex-col gap-4">
            <h2 id={`${id}-titulo`} className="text-lg font-semibold">
              Editar link
            </h2>
            <div id={`${id}-link`} className="flex flex-col gap-1 text-sm">
              <p className="font-medium break-all">{link.shortUrl}</p>
              <p className="text-zinc-600 dark:text-zinc-400">
                O link curto e os cliques continuam os mesmos.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor={`${id}-url`} className="font-medium">
                URL de destino
              </label>
              {/* Não usa type="url": quem valida é a API, com a mensagem dela. */}
              <input
                ref={urlRef}
                id={`${id}-url`}
                type="text"
                inputMode="url"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                defaultValue={link.url}
                aria-invalid={urlInvalid}
                aria-describedby={urlInvalid && errorId}
                className={INPUT_CLASS_NAME}
              />
              {urlInvalid && error}
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor={`${id}-validade`} className="font-medium">
                Validade (opcional)
              </label>
              <input
                ref={expiresAtRef}
                id={`${id}-validade`}
                type="datetime-local"
                // Sem limite, o navegador aceita anos com 6 dígitos.
                max="9999-12-30T23:59"
                defaultValue={toFieldValue(link.expiresAt)}
                aria-invalid={expiresAtInvalid}
                aria-describedby={`${id}-dica${expiresAtInvalid ? ` ${errorId}` : ""}`}
                className={INPUT_CLASS_NAME}
              />
              {errorField === "expiresAt" && error}
              <p
                id={`${id}-dica`}
                className="text-sm text-zinc-600 dark:text-zinc-400"
              >
                No horário do seu computador. Sem ela, o link não expira.
              </p>
              <button
                type="button"
                onClick={() => {
                  if (!expiresAtRef.current) return;
                  expiresAtRef.current.value = "";
                  expiresAtRef.current.focus();
                }}
                className="self-start rounded-lg border border-zinc-400 px-3 py-1 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800"
              >
                Remover validade
              </button>
            </div>
            {!errorField && error}
            <p role="status" className="sr-only">
              {pending && "Salvando o link…"}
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
                className="rounded-lg bg-foreground px-4 py-2 font-medium text-background hover:opacity-85 aria-disabled:opacity-60"
              >
                {pending ? "Salvando…" : "Salvar"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </AskToEdit>
  );
}

/**
 * O campo que mostra o erro. O dos dois é uma mensagem só, e fica no primeiro; a
 * API fora do ar também. O que não é de nenhum, como o de um link desativado, fica
 * junto dos botões.
 */
function refusedField({ invalidFields = ["url"] }: Refusal) {
  return ["url", "expiresAt"].find((field) => invalidFields.includes(field));
}

/** A data como o campo a mostra: no fuso do computador da pessoa, sem segundos. */
function toFieldValue(date: string | null): string {
  if (!date) return "";
  // Em milissegundos: setMinutes erraria uma hora perto do horário de verão.
  const offset = new Date(date).getTimezoneOffset() * 60_000;
  return new Date(Date.parse(date) - offset).toISOString().slice(0, 16);
}
