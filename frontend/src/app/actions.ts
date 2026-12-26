"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import {
  changePassword,
  createLink,
  deleteAccount,
  deleteLink,
  forgotPassword,
  resetPassword,
  shortUrl,
  signIn,
  signOut,
  signUp,
  updateLink,
  type LinkChanges,
  type NewLink,
} from "@/lib/api";

export type AuthState = {
  /** O que volta para o campo. A senha nunca volta. */
  email: string;
  error?: string;
  /** Os campos que o erro pede para corrigir. */
  invalidFields?: string[];
  /** O pedido foi aceito, e um e-mail pode chegar. */
  sent?: boolean;
};

export async function signInAction(
  _previous: AuthState,
  formData: FormData,
): Promise<AuthState> {
  return authenticate("/auth/sign-in", formData);
}

export async function signUpAction(
  _previous: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim();
  const result = await signUp(email, String(formData.get("password") ?? ""));
  return "error" in result ? { email, ...result } : { email, sent: true };
}

export async function confirmEmailAction(
  _previous: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const token = String(formData.get("token") ?? "");
  return authenticate("/auth/confirm-email", formData, { token });
}

async function authenticate(
  path: "/auth/sign-in" | "/auth/confirm-email",
  formData: FormData,
  link?: { token: string },
): Promise<AuthState> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const result = await signIn(path, { email, password, ...link });
  if ("error" in result) return { email, ...result };
  redirect("/");
}

export type NewPasswordState = {
  changed?: boolean;
  error?: string;
  /** Os campos que o erro pede para corrigir. */
  invalidFields?: string[];
};

export async function changePasswordAction(
  _previous: NewPasswordState,
  formData: FormData,
): Promise<NewPasswordState> {
  const result = await changePassword(
    String(formData.get("currentPassword") ?? ""),
    String(formData.get("newPassword") ?? ""),
  );
  return "error" in result ? result : { changed: true };
}

export async function forgotPasswordAction(
  _previous: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim();
  const result = await forgotPassword(email);
  return "error" in result ? { email, ...result } : { email, sent: true };
}

export async function resetPasswordAction(
  _previous: NewPasswordState,
  formData: FormData,
): Promise<NewPasswordState> {
  const result = await resetPassword(
    String(formData.get("token") ?? ""),
    String(formData.get("password") ?? ""),
  );
  return "error" in result ? result : { changed: true };
}

// FormData: em desenvolvimento, o Next.js escreve os outros argumentos no terminal.
export async function deleteAccountAction(
  formData: FormData,
): Promise<{ error: string; invalidFields?: string[] } | undefined> {
  const result = await deleteAccount(String(formData.get("password") ?? ""));
  if ("error" in result) return result;
}

export async function signOutAction(): Promise<void> {
  await signOut();
}

export async function createLinkAction(
  link: NewLink,
): Promise<{ created: string } | { error: string; invalidFields?: string[] }> {
  const result = await createLink(link);
  if ("error" in result) return result;

  refresh();
  return { created: shortUrl(result.data.code) };
}

export async function updateLinkAction(
  id: number,
  changes: LinkChanges,
): Promise<{ exists: boolean } | { error: string; invalidFields?: string[] }> {
  const result = await updateLink(id, changes);
  if (result && "error" in result) return result;
  refresh();
  return { exists: result !== null };
}

export async function deleteLinkAction(
  id: number,
): Promise<{ error: string } | undefined> {
  if (!(await deleteLink(id))) {
    return {
      error:
        "Não foi possível excluir o link. Confira se o backend está no ar e tente de novo.",
    };
  }
  refresh();
}
