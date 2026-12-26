// Usado só no servidor do Next.js: o navegador nunca fala direto com a API.
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { contactEmail } from "./contact";

const API_URL = process.env.API_URL ?? "http://localhost:3001";
export const SESSION_COOKIE = "__Host-sid";

export type Account = { id: number; email: string };

export type Link = {
  id: number;
  code: string;
  url: string;
  clicks: number;
  createdAt: string;
  /** Sem ela, o link não expira. */
  expiresAt: string | null;
  /** null: a URL ainda é a da criação. */
  urlChangedAt: string | null;
  /** Quando quem administra o tirou do ar. null: está no ar. */
  disabledAt: string | null;
};

export type LinkStats = {
  code: string;
  url: string;
  total: number;
  /** Cliques sem data nem origem: de antes do registro ou já apagados. */
  withoutHistory: number;
  days: { date: string; clicks: number }[];
  /** null: direto ou desconhecida. */
  referrers: { referrer: string | null; clicks: number }[];
};

export type Device = {
  id: number;
  // Fica null o que não deu para descobrir.
  ip: string | null;
  deviceType: string | null;
  deviceModel: string | null;
  os: string | null;
  browser: string | null;
  city: string | null;
  state: string | null;
  latitude: number | null;
  longitude: number | null;
  clicks: number;
  firstSeenAt: string;
  lastSeenAt: string;
};

export type LinkDevices = {
  code: string;
  url: string;
  /** Todos os cliques do link, mesmo os de aparelhos que já foram apagados. */
  total: number;
  deviceCount: number;
  /** Os 100 vistos por último, do mais recente para o mais antigo. */
  devices: Device[];
};

export type NewLink = { url: string; code?: string; expiresAt?: string };

/** O que não for enviado não muda; null tira a validade. */
export type LinkChanges = { url?: string; expiresAt?: string | null };

/** O erro é devolvido, e não lançado, quando é mostrado junto do formulário. */
export type Result<T> =
  | { data: T }
  | { error: string; invalidFields?: string[] };

/** Quem está logado. Sem login, vai para a página de entrar. */
export function getAccount(): Promise<Account> {
  return get("/auth/me");
}

/** Com a API fora do ar, responde que não. */
export async function isSignedIn(): Promise<boolean> {
  const response = await tryRequest("/auth/me", { method: "GET" });
  return response?.ok ?? false;
}

/** A resposta é a mesma se o e-mail já tiver conta. */
export async function signUp(
  email: string,
  password: string,
): Promise<Result<undefined>> {
  const response = await tryRequest(
    "/auth/sign-up",
    postJson({ email, password }),
  );
  return toResult(response, "Não foi possível criar a conta.");
}

/** Confirmar o e-mail também entra na conta. */
export async function signIn(
  path: "/auth/sign-in" | "/auth/confirm-email",
  body: { email: string; password: string; token?: string },
): Promise<Result<Account>> {
  const response = await tryRequest(path, postJson(body));
  if (response?.ok) await saveSession(response);
  const result = await toResult<Account>(
    response,
    path === "/auth/sign-in"
      ? "Não foi possível entrar."
      : "Não foi possível confirmar o e-mail.",
  );
  // Nesta resposta, a mensagem da API não diz o campo.
  if ("error" in result && response?.status === 401) {
    result.invalidFields = ["email", "password"];
  }
  return result;
}

export async function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<Result<undefined>> {
  const response = await tryRequest(
    "/auth/change-password",
    postJson({ currentPassword, newPassword }),
  );
  redirectIfSignedOut(response);
  if (response?.ok) await saveSession(response);
  return toResult(response, "Não foi possível trocar a senha.");
}

export async function forgotPassword(
  email: string,
): Promise<Result<undefined>> {
  const response = await tryRequest(
    "/auth/forgot-password",
    postJson({ email }),
  );
  return toResult(response, "Não foi possível pedir o link.");
}

export async function resetPassword(
  token: string,
  password: string,
): Promise<Result<undefined>> {
  const response = await tryRequest(
    "/auth/reset-password",
    postJson({ token, password }),
  );
  return toResult(response, "Não foi possível trocar a senha.");
}

export async function deleteAccount(
  password: string,
): Promise<Result<undefined>> {
  const response = await tryRequest(
    "/auth/delete-account",
    postJson({ password }),
  );
  redirectIfSignedOut(response);
  if (response?.ok) await setSessionCookie("", 0);
  return toResult(response, "Não foi possível excluir a conta.");
}

export async function signOut(): Promise<void> {
  const response = await request("/auth/sign-out", { method: "POST" });
  // 401: a sessão já tinha acabado, e só falta apagar o cookie.
  if (!response.ok && response.status !== 401) {
    throw new Error(`POST /auth/sign-out respondeu ${response.status}`);
  }
  await setSessionCookie("", 0);
}

export function listLinks(): Promise<Link[]> {
  return get("/links");
}

export function getLinkStats(
  id: string,
  days: number,
): Promise<Result<LinkStats> | null> {
  return getFromLink(id, "stats", `?days=${days}`);
}

export function getLinkDevices(
  id: string,
): Promise<Result<LinkDevices> | null> {
  return getFromLink(id, "devices");
}

/**
 * Devolve null se o link não existe ou é de outra pessoa, e o erro quando a conta
 * passou do limite de consultas. Os outros são lançados.
 */
async function getFromLink<T>(
  id: string,
  resource: "stats" | "devices",
  query = "",
): Promise<Result<T> | null> {
  // O id vem do endereço da página e não pode mudar o caminho da URL.
  if (!/^\d+$/.test(id)) return null;
  const path = `/links/${id}/${resource}`;
  const response = await request(`${path}${query}`);
  redirectIfSignedOut(response);
  // 400: o número é maior do que um id pode ser.
  if (response.status === 404 || response.status === 400) return null;
  if (!response.ok && response.status !== 429) {
    throw new Error(`GET ${path} respondeu ${response.status}`);
  }
  return toResult(response, "Não foi possível carregar o link.");
}

export function shortUrl(code: string): string {
  return `${API_URL}/${code}`;
}

export async function createLink(link: NewLink): Promise<Result<Link>> {
  // O tipo não vale para o que chega do navegador: quem valida é a API.
  const response = await tryRequest("/links", postJson(link));
  redirectIfSignedOut(response);
  return toResult(response, "Não foi possível criar o link.");
}

/** Devolve null se o link não existe mais. */
export async function updateLink(
  id: number,
  changes: LinkChanges,
): Promise<Result<Link> | null> {
  // Number: o id chega do navegador e não pode mudar o caminho da URL.
  const response = await tryRequest(`/links/${Number(id)}`, {
    ...postJson(changes),
    method: "PATCH",
  });
  redirectIfSignedOut(response);
  if (response?.status === 404) return null;
  return toResult(response, "Não foi possível salvar o link.");
}

/** Se outra aba já o excluiu, também deu certo. */
export async function deleteLink(id: number): Promise<Result<undefined>> {
  // Number: o id chega do navegador e não pode mudar o caminho da URL.
  const path = `/links/${Number(id)}`;
  const response = await tryRequest(path, { method: "DELETE" });
  redirectIfSignedOut(response);
  if (response?.status === 404) return { data: undefined };
  return toResult(response, "Não foi possível excluir o link.");
}

/**
 * Repassa à API o cookie de sessão do navegador, e nenhum outro, e o endereço
 * de quem acessa, para o limite de tentativas não contar todos juntos.
 */
async function request(path: string, init?: RequestInit): Promise<Response> {
  const session = (await cookies()).get(SESSION_COOKIE);
  const address = (await headers()).get("x-forwarded-for");
  const apiHeaders = new Headers(init?.headers);
  if (address) apiHeaders.set("X-Forwarded-For", address);
  if (session) {
    apiHeaders.set(
      "Cookie",
      `${SESSION_COOKIE}=${encodeURIComponent(session.value)}`,
    );
  }
  return fetch(`${API_URL}${path}`, { ...init, headers: apiHeaders });
}

/** Como request, mas devolve null se a API não responder. */
async function tryRequest(
  path: string,
  init: RequestInit,
): Promise<Response | null> {
  try {
    const response = await request(path, init);
    if (response.status >= 500) {
      console.error(`${init.method} ${path} respondeu ${response.status}`);
    }
    return response;
  } catch (error) {
    console.error(error);
    return null;
  }
}

async function get<T>(path: string): Promise<T> {
  const response = await request(path);
  redirectIfSignedOut(response);
  if (!response.ok) {
    throw new Error(`GET ${path} respondeu ${response.status}`);
  }
  return response.json();
}

function postJson(body: object): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

// redirect() funciona lançando um erro: não chame dentro de um try.
function redirectIfSignedOut(response: Response | null): void {
  if (response?.status === 401) redirect("/entrar");
}

async function toResult<T>(
  response: Response | null,
  failure: string,
): Promise<Result<T>> {
  if (response?.ok) {
    return {
      // 202 e 204 vêm sem corpo.
      data: [202, 204].includes(response.status)
        ? undefined
        : await response.json(),
    } as { data: T };
  }
  // O navegador nunca chama a API, então só uma conta bloqueada recebe 403.
  if (response?.status === 403) {
    return {
      error: `Esta conta foi bloqueada. Para contestar, escreva para ${contactEmail()}.`,
    };
  }
  if (response && [400, 401, 409, 429].includes(response.status)) {
    const { message } = (await response.json()) as {
      message: string | string[];
    };
    const messages = [message].flat();
    return {
      error: messages.map(readableMessage).join(" "),
      invalidFields: messages.map((text) => text.split(":")[0]),
    };
  }
  return {
    error: `${failure} Confira se o backend está no ar e tente de novo.`,
  };
}

/** Copia para o navegador o cookie de sessão que a API criou. */
async function saveSession(response: Response): Promise<void> {
  for (const cookie of response.headers.getSetCookie()) {
    const [, value, maxAge] =
      /^__Host-sid=([^;]+);.*Max-Age=(\d+)/.exec(cookie) ?? [];
    if (value) return setSessionCookie(value, Number(maxAge));
  }
  throw new Error("A API não criou o cookie de sessão");
}

// cookies().delete() não serve: sem "secure", o navegador ignora o pedido
// quando o nome do cookie começa com "__Host-".
async function setSessionCookie(value: string, maxAge: number): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, value, {
    maxAge,
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "lax",
  });
}

const FIELD_LABELS: Record<string, string> = {
  url: "URL: ",
  email: "E-mail: ",
  password: "Senha: ",
  currentPassword: "Senha atual: ",
  newPassword: "Senha nova: ",
  code: "Código: ",
  expiresAt: "Validade: ",
};

/** "email: deve ser..." vira "E-mail: deve ser...". */
function readableMessage(message: string): string {
  const text = message.replace(
    /^(\w+): /,
    (_, field: string) => FIELD_LABELS[field] ?? "",
  );
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}
