"use client";

import {
  useActionState,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { isValidEmail } from "@/lib/sign-up-rules";
import type { AuthState } from "./actions";
import {
  NewPasswordFields,
  passwordInputProps,
  useNewPassword,
} from "./new-password-fields";
import { useClearOnLeave } from "./use-clear-on-leave";

type AuthFormProps = {
  action: (previous: AuthState, formData: FormData) => Promise<AuthState>;
  button: string;
  pendingButton: string;
  passwordHint?: string;
  /** No cadastro: mostra as regras, pede a senha duas vezes e só então libera. */
  isSignUp?: boolean;
};

export function AuthForm({
  action,
  button,
  pendingButton,
  passwordHint = "",
  isSignUp = false,
}: AuthFormProps) {
  const [state, formAction, pending] = useActionState(action, { email: "" });
  // O Next.js mantém a página anterior escondida; ids fixos se repetiriam.
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const repeatRef = useRef<HTMLInputElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [typedEmail, setTypedEmail] = useState("");
  const [emailWarning, setEmailWarning] = useState(false);
  const newPassword = useNewPassword(passwordRef, repeatRef);
  // Na volta à página, o aviso ou o erro antigo pareceria o de um pedido novo.
  const [seen, setSeen] = useState<AuthState>();
  const hidden = pending || seen === state;

  function readFields() {
    if (!isSignUp || !formRef.current) return;
    const email = String(new FormData(formRef.current).get("email"));
    setTypedEmail(email);
    if (!email || isValidEmail(email)) setEmailWarning(false);
    newPassword.read(email);
    setLoaded(true);
  }

  // Pega o que foi digitado antes de a página carregar e, depois de um erro, a
  // senha que voltou vazia.
  const readAgain = useEffectEvent(() => {
    // Senão, o leitor de tela anunciaria "0 de 6 regras" junto com o erro.
    newPassword.setPasswordTyped(false);
    readFields();
  });
  useLayoutEffect(() => readAgain(), [state]);

  useClearOnLeave(formRef, () => {
    newPassword.clear();
    setSeen(state);
  });

  const emailValid = isValidEmail(typedEmail);

  const isRefused = (field: string) =>
    !hidden && Boolean(state.invalidFields?.includes(field));
  // No cadastro, a recusa da API deixa de valer quando a pessoa muda o campo. A
  // senha volta vazia, então qualquer regra cumprida é de uma senha nova.
  const emailRefused =
    isRefused("email") && (!isSignUp || typedEmail === state.email);
  const passwordRefused =
    isRefused("password") && (!isSignUp || !newPassword.started);
  // Só some o aviso que era de um campo; "Muitas tentativas" não é de nenhum.
  const outdated =
    (isRefused("email") || isRefused("password")) &&
    !emailRefused &&
    !passwordRefused;
  const error = hidden || outdated ? undefined : state.error;
  const errorId = error && `${id}-erro`;
  const inputClassName =
    "rounded-lg border border-zinc-500 bg-transparent px-3 py-2";

  const incomplete = isSignUp && !(emailValid && newPassword.complete);

  /** Leva ao primeiro campo que falta. O foco vem antes: sair de um campo também mexe nos avisos. */
  function showWhatIsMissing() {
    if (emailValid) return newPassword.showWhatIsMissing();
    emailRef.current?.focus();
    setEmailWarning(true);
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      // Sem os balões do navegador: as mensagens são as da tela e as da API.
      noValidate
      onInput={readFields}
      onSubmit={(event) => {
        if (pending || incomplete) event.preventDefault();
        if (pending) return;
        if (incomplete) showWhatIsMissing();
        // Um campo visível poderia ir para o histórico do navegador.
        else newPassword.setShowPassword(false);
      }}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-email`} className="font-medium">
          E-mail
        </label>
        <input
          ref={emailRef}
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.email}
          onBlur={
            isSignUp
              ? () => setEmailWarning(typedEmail !== "" && !emailValid)
              : undefined
          }
          aria-invalid={emailRefused || emailWarning || undefined}
          aria-describedby={
            [emailWarning && `${id}-email-aviso`, emailRefused && errorId]
              .filter(Boolean)
              .join(" ") || undefined
          }
          className={inputClassName}
        />
        {isSignUp && (
          // Altura fixa: o aviso aparece ao sair do campo e, se empurrasse a
          // página, o clique que tirou o foco erraria o alvo.
          <p
            id={`${id}-email-aviso`}
            role="status"
            className={`min-h-5 text-sm ${emailWarning ? "text-red-700 dark:text-red-400" : "text-green-800 dark:text-green-400"}`}
          >
            {emailWarning && "E-mail inválido. Ex.: nome@exemplo.com"}
            {emailValid && !emailRefused && (
              <>
                <span aria-hidden="true">✓ </span>E-mail válido
              </>
            )}
          </p>
        )}
      </div>
      {isSignUp ? (
        <NewPasswordFields
          state={newPassword}
          passwordRef={passwordRef}
          repeatRef={repeatRef}
          name="password"
          label="Senha"
          hint={passwordHint}
          errorId={passwordRefused ? errorId : undefined}
          className={inputClassName}
        />
      ) : (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-senha`} className="font-medium">
            Senha
          </label>
          <input
            id={`${id}-senha`}
            name="password"
            {...passwordInputProps(false, "current-password")}
            aria-invalid={passwordRefused || undefined}
            aria-describedby={passwordRefused ? errorId : undefined}
            className={inputClassName}
          />
        </div>
      )}
      {error && (
        <p
          id={errorId}
          role="alert"
          className="text-sm break-words text-red-700 dark:text-red-400"
        >
          {error}
        </p>
      )}
      <button
        type="submit"
        // Antes de a página carregar, só o "disabled" impede o envio. Depois não
        // serve: tiraria o foco e não deixaria mostrar o que falta.
        disabled={isSignUp && !loaded}
        aria-disabled={pending || incomplete}
        className="rounded-lg bg-foreground px-4 py-2 font-medium text-background hover:opacity-85 aria-disabled:opacity-60"
      >
        {pending ? pendingButton : button}
      </button>
      {isSignUp && (
        // Igual com ou sem conta, para não revelar quem tem.
        <p role="status" className="break-words empty:sr-only">
          {!hidden &&
            state.sent &&
            `Enviamos uma mensagem para ${state.email}. Abra-a para continuar. Se ela não chegar em alguns minutos, olhe o spam e confira se o endereço está certo.`}
        </p>
      )}
    </form>
  );
}
