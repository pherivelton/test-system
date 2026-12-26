import { expect, test, type Page } from "@playwright/test";
import { API, WEB_SEM_API } from "../playwright.config";
import {
  api,
  createAccount,
  createLink,
  emptyList,
  fakeApi,
  linkSentTo,
  newAddress,
  newEmail,
  PASSWORD,
  signIn,
} from "./api";

// A mesma para senha errada, conta que não existe ou não confirmada.
const REFUSED =
  "Não foi possível entrar. Confira o e-mail e a senha. Se você acabou de criar a conta, abra antes o link que enviamos para o seu e-mail.";

// Cada teste vem de um endereço, para não bater no limite da API.
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders(newAddress());
});

async function submit(page: Page, email: string, password: string, button: string) {
  await page.getByRole("textbox", { name: "E-mail" }).fill(email);
  await page.getByRole("textbox", { name: "Senha", exact: true }).fill(password);
  if (button === "Criar conta") {
    await page.getByRole("textbox", { name: "Repetir senha" }).fill(password);
  }
  await page.getByRole("button", { name: button }).click();
}

const sessionCookie = async (page: Page) =>
  (await page.context().cookies()).find(({ name }) => name === "__Host-sid");

test("cria a conta e entra com uma senha que tem espaços", async ({ page }) => {
  const email = newEmail();
  await page.goto("/criar-conta");
  await submit(page, email, "Praia verde mesa 7!", "Criar conta");
  await page.goto(await linkSentTo(email));
  await submit(page, email, "Praia verde mesa 7!", "Confirmar e entrar");
  await expect(page).toHaveURL("/");
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL("/entrar");

  await submit(page, email, "Praia verde mesa 7!", "Entrar");

  await expect(page).toHaveURL("/");
});

test("cria a conta pela tela, confirma o e-mail e entra", async ({ page }) => {
  const email = newEmail();
  await page.goto("/entrar");
  await page.getByRole("link", { name: "Criar conta" }).click();
  await expect(page).toHaveTitle("Criar conta · linkurto");

  await submit(page, email, PASSWORD, "Criar conta");
  await expect(page.getByText(/^Enviamos uma mensagem/)).toBeVisible();
  expect(await sessionCookie(page)).toBeUndefined();
  await page.goto(await linkSentTo(email));
  await submit(page, email, PASSWORD, "Confirmar e entrar");

  await expect(page).toHaveURL("/");
  await expect(page.getByText(email)).toBeVisible();
  await page.reload();
  await expect(page.getByText(email)).toBeVisible();
  // O JavaScript da página não pode ler a sessão.
  expect(await page.evaluate(() => document.cookie)).toBe("");
});

test("ao trocar de página, o foco vai para o título da nova", async ({
  page,
  request,
}) => {
  await page.goto("/entrar");
  await page.getByRole("link", { name: "Criar conta" }).press("Enter");
  await expect(
    page.getByRole("heading", { name: "Criar conta no linkurto" }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("textbox", { name: "E-mail" })).toBeFocused();

  const email = await createAccount(request);
  await page.getByRole("link", { name: "Entrar" }).click();
  await expect(page).toHaveURL("/entrar");
  await submit(page, email, PASSWORD, "Entrar");

  await expect(page.getByRole("heading", { name: "linkurto" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: email })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Sair" })).toBeFocused();
});

test("entra, e sair encerra a sessão na API e apaga o cookie", async ({
  page,
  request,
}) => {
  const email = await createAccount(request);
  await page.goto("/entrar");
  await expect(page).toHaveTitle("Entrar · linkurto");
  await submit(page, email.toUpperCase(), PASSWORD, "Entrar");
  await expect(page.getByText(email)).toBeVisible();
  const { name, value } = (await sessionCookie(page))!;

  await page.getByRole("button", { name: "Sair" }).click();

  await expect(page).toHaveURL("/entrar");
  expect(await sessionCookie(page)).toBeUndefined();
  const me = await fetch(`${API}/auth/me`, {
    headers: { Cookie: `${name}=${value}` },
  });
  expect(me.status).toBe(401);
  // O Next.js guarda páginas visitadas; as de quem saiu não podem voltar.
  expect(await page.content()).not.toContain(email);
  await page.goBack();
  await expect(page.getByText(email)).toHaveCount(0);
});

test("a senha digitada não fica guardada depois de entrar", async ({
  page,
  request,
}) => {
  const email = await createAccount(request);
  await page.goto("/entrar");
  await submit(page, email, PASSWORD, "Entrar");
  await expect(page.getByText(email)).toBeVisible();

  await page.goBack();

  await expect(page).toHaveURL("/");
  await expect(page.getByText(email)).toBeVisible();
  // O Next.js mantém o formulário na página, escondido.
  await expect(page.locator("input[name=password]")).toHaveValue("");
});

test("com a senha errada, mostra o erro e mantém o e-mail", async ({
  page,
  request,
}) => {
  const email = await createAccount(request);
  await page.goto("/entrar");

  await submit(page, email, "senha-errada", "Entrar");

  await expect(page.locator("form").getByRole("alert")).toHaveText(REFUSED);
  await expect(page.getByRole("textbox", { name: "E-mail" })).toHaveValue(email);
  await expect(page.getByRole("textbox", { name: "Senha", exact: true })).toHaveValue("");
  await expect(
    page.getByRole("textbox", { name: "Senha", exact: true }),
  ).toHaveAccessibleDescription(REFUSED);
  expect(await sessionCookie(page)).toBeUndefined();
});

test("depois de muitas senhas erradas, avisa quanto tempo esperar", async ({
  page,
  request,
}) => {
  const email = await createAccount(request);
  for (let attempt = 1; attempt <= 10; attempt++) {
    const response = await request.post(`${API}/auth/sign-in`, {
      data: { email, password: "senha-errada" },
    });
    expect(response.status()).toBe(401);
  }
  await page.goto("/entrar");

  await submit(page, email, PASSWORD, "Entrar");

  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "Muitas tentativas. Espere 15 minutos e tente de novo.",
  );
  await expect(page.getByRole("textbox", { name: "E-mail" })).toHaveValue(email);
});

for (const path of ["/", "/entrar", "/nao-existe"]) {
  test(`${path} leva os cabeçalhos de segurança`, async ({ request }) => {
    const headers = (await request.get(path)).headers();

    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    expect(headers["content-security-policy"]).toContain(
      "frame-ancestors 'none'",
    );
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-powered-by"]).toBeUndefined();
  });
}

test("ao criar conta, mostra o que a API recusou", async ({
  page,
  request,
}) => {
  const alert = page.locator("form").getByRole("alert");
  await page.goto("/criar-conta");

  // As regras da tela não falam do máximo de 128 caracteres.
  await submit(page, "pessoa@exemplo.com", PASSWORD.padEnd(129, "x"), "Criar conta");
  await expect(alert).toContainText("Senha: deve ter de 12 a 128 caracteres.");
  await expect(page.getByRole("textbox", { name: "E-mail" })).toHaveValue(
    "pessoa@exemplo.com",
  );

  // Com um e-mail que já tem conta, a tela mostra o mesmo aviso de um novo.
  const email = await createAccount(request);
  await submit(page, email, PASSWORD, "Criar conta");
  await expect(
    page.getByText(`Enviamos uma mensagem para ${email}.`),
  ).toBeVisible();
  await expect(alert).toHaveCount(0);
});

test("ao entrar, mostra todos os erros que a API devolveu", async ({ page }) => {
  await page.goto("/entrar");

  await submit(page, "ana", "", "Entrar");

  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "E-mail: deve ser um e-mail válido. Senha: é obrigatória.",
  );
  await expect(page.getByRole("textbox", { name: "E-mail" })).toHaveValue("ana");
});

test("uma senha muito comum é recusada pela API, com o motivo", async ({
  page,
}) => {
  const password = page.getByRole("textbox", { name: "Senha", exact: true });
  await page.goto("/criar-conta");
  await expect(password).toHaveAccessibleDescription(
    /Pode ter espaços.* 12 caracteres.*letra maiúscula.*letra minúscula.*número.*caractere especial.*partes do seu e-mail$/,
  );

  // E-mail fixo: um sorteado poderia ter números iguais aos da senha.
  await submit(page, "pessoa@exemplo.com", "Senha@123456", "Criar conta");

  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "Senha: é fácil de adivinhar, escolha uma menos comum.",
  );
  await expect(password).toHaveAttribute("aria-invalid", "true");
  // A senha volta vazia, então as regras e o botão voltam ao começo.
  await expect(password).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "Criar conta" }),
  ).toBeDisabled();
});

test("o erro fica ligado só ao campo que precisa de correção", async ({
  page,
}) => {
  const email = page.getByRole("textbox", { name: "E-mail" });
  const password = page.getByRole("textbox", { name: "Senha", exact: true });
  await page.goto("/criar-conta");

  await submit(page, "pessoa@exemplo.com", "Senha@123456", "Criar conta");
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAccessibleDescription(/fácil de adivinhar/);
  await password.fill(PASSWORD);
  await expect(password).not.toHaveAttribute("aria-invalid");
  await expect(page.locator("form").getByRole("alert")).toHaveCount(0);
  await expect(email).not.toHaveAttribute("aria-invalid");
  await expect(email).toHaveAccessibleDescription("");

  await page.goto("/entrar");
  await submit(page, newEmail(), "", "Entrar");
  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "Senha: é obrigatória.",
  );
});

test("um e-mail que só a API recusa mostra o erro no campo, até ele mudar", { tag: "@sem-api" }, async ({
  page,
}) => {
  const email = page.getByRole("textbox", { name: "E-mail" });
  const password = page.getByRole("textbox", { name: "Senha", exact: true });
  const fake = await fakeApi(() => ({
    status: 400,
    body: { message: ["email: deve ser um e-mail válido"] },
  }));
  try {
    await page.goto(`${WEB_SEM_API}/criar-conta`);
    await submit(page, "pessoa@exemplo.com", PASSWORD, "Criar conta");
    await expect(email).toHaveAttribute("aria-invalid", "true");
  } finally {
    fake.close();
  }
  await expect(email).toHaveAccessibleDescription(/^E-mail: deve ser/);
  await expect(password).not.toHaveAttribute("aria-invalid");
  await expect(page.getByText("E-mail válido", { exact: true })).toHaveCount(0);
  // Senão, o leitor de tela leria as regras junto com o erro.
  await expect(page.getByText(/regras da senha cumpridas/)).toHaveCount(0);
  await email.fill(newEmail());
  await expect(email).not.toHaveAttribute("aria-invalid");
  await expect(page.getByText("E-mail válido")).toBeVisible();
  await expect(page.locator("form").getByRole("alert")).toHaveCount(0);
});

test("com a API fora do ar, avisa e mantém o e-mail", { tag: "@sem-api" }, async ({ page }) => {
  await page.goto(`${WEB_SEM_API}/entrar`);

  await submit(page, "ana@exemplo.com", PASSWORD, "Entrar");

  await expect(page.locator("form").getByRole("alert")).toContainText(
    "Não foi possível entrar",
  );
  await expect(page.getByRole("textbox", { name: "E-mail" })).toHaveValue(
    "ana@exemplo.com",
  );
  await expect(
    page.getByRole("textbox", { name: "E-mail" }),
  ).not.toHaveAttribute("aria-invalid");

  await page.goto(`${WEB_SEM_API}/criar-conta`);
  await submit(page, "ana@exemplo.com", PASSWORD, "Criar conta");
  await expect(page.locator("form").getByRole("alert")).toContainText(
    "Não foi possível criar a conta",
  );
});

test("ao criar conta, mostra o aviso de muitas tentativas", { tag: "@sem-api" }, async ({
  page,
}) => {
  const message = "Muitas tentativas. Espere 15 minutos e tente de novo";
  const fake = await fakeApi(() => ({ status: 429, body: { message } }));
  try {
    await page.goto(`${WEB_SEM_API}/criar-conta`);
    await submit(page, "pessoa@exemplo.com", PASSWORD, "Criar conta");
    await expect(page.locator("form").getByRole("alert")).toHaveText(`${message}.`);
  } finally {
    fake.close();
  }
});

test("ao entrar, a API recebe o endereço de quem acessa", { tag: "@sem-api" }, async ({
  page,
}) => {
  const received: unknown[] = [];
  const fake = await fakeApi(({ headers }) => {
    received.push(headers["x-forwarded-for"]);
    return { status: 401, body: { message: "E-mail ou senha incorretos" } };
  });
  try {
    // Em produção, quem informa o endereço é o servidor na frente do Next.js.
    await page.setExtraHTTPHeaders({ "X-Forwarded-For": "203.0.113.7" });
    await page.goto(`${WEB_SEM_API}/entrar`);
    await submit(page, "ana@exemplo.com", PASSWORD, "Entrar");
    await expect(page.locator("form").getByRole("alert")).toBeVisible();
  } finally {
    fake.close();
  }

  expect(received).toEqual(["203.0.113.7"]);
});

test("só o cookie de sessão passa entre o navegador e a API", { tag: "@sem-api" }, async ({
  page,
}) => {
  const received: (string | undefined)[] = [];
  const fake = await fakeApi(({ url, headers }) => {
    received.push(headers.cookie);
    if (url === "/links") return { body: [] };
    return {
      headers: {
        "Set-Cookie": [
          "__Host-sid=da-api; Max-Age=60; Path=/; HttpOnly; Secure; SameSite=Lax",
          "rastreio=1; Path=/",
        ],
      },
      body: { id: 1, email: "ana@exemplo.com" },
    };
  });
  try {
    await page.context().addCookies([
      { name: "outro", value: "segredo", url: WEB_SEM_API },
    ]);
    await page.goto(`${WEB_SEM_API}/entrar`);
    await submit(page, "ana@exemplo.com", PASSWORD, "Entrar");
    await expect(page.getByText("ana@exemplo.com")).toBeVisible();
  } finally {
    fake.close();
  }

  expect(new Set(received)).toEqual(new Set([undefined, "__Host-sid=da-api"]));
  const names = (await page.context().cookies()).map(({ name }) => name);
  expect(names.sort()).toEqual(["__Host-sid", "outro"]);
});

test("sem login, a lista leva para a página de entrar", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveURL("/entrar");
  await expect(
    page.getByRole("heading", { name: "Entrar no linkurto" }),
  ).toBeVisible();
});

test("sem login, a página de links nem chega ao navegador", async ({
  request,
}) => {
  const response = await request.get("/", { maxRedirects: 0 });

  expect(response.status()).toBe(307);
  expect(response.headers().location).toBe("/entrar");
});

for (const path of ["/entrar", "/criar-conta"]) {
  test(`com login, ${path} leva para os links`, async ({ page }) => {
    const { email } = await signIn(page);

    await page.goto(path);

    await expect(page).toHaveURL("/");
    await expect(page.getByText(email)).toBeVisible();
  });
}

test("se o cookie vencer com a lista aberta, criar um link leva para a página de entrar", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/");
  await expect(emptyList(page)).toBeVisible();
  await page.context().clearCookies();

  await page.getByLabel("URL para encurtar").fill("https://nextjs.org/");
  await page.getByRole("button", { name: "Encurtar" }).click();

  await expect(page).toHaveURL("/entrar");
  await expect(
    page.getByRole("heading", { name: "Entrar no linkurto" }),
  ).toBeVisible();
});

test("cada pessoa vê só os próprios links", async ({ page, request }) => {
  await signIn(page);
  await createLink(page, "https://nestjs.com/");
  await page.goto("/");
  await expect(page.getByRole("listitem")).toContainText("https://nestjs.com/");
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL("/entrar");

  await submit(page, await createAccount(request), PASSWORD, "Entrar");

  await expect(emptyList(page)).toBeVisible();
  expect(await page.content()).not.toContain("https://nestjs.com/");
});

for (const [action, act] of [
  ["abrir a lista", (page: Page) => page.reload()],
  [
    "criar um link",
    async (page: Page) => {
      await page.getByLabel("URL para encurtar").fill("https://nextjs.org/");
      await page.getByRole("button", { name: "Encurtar" }).click();
    },
  ],
  [
    "excluir um link",
    async (page: Page) => {
      await page.getByRole("button", { name: /^Excluir/ }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Excluir" })
        .click();
    },
  ],
] as const) {
  test(`com a sessão encerrada, ${action} leva para a página de entrar`, async ({
    page,
  }) => {
    await signIn(page);
    await createLink(page, "https://nestjs.com/");
    await page.goto("/");
    await expect(page.getByRole("listitem")).toHaveCount(1);
    await api(page, "/auth/sign-out", { method: "POST" });

    await act(page);

    await expect(page).toHaveURL("/entrar");
    await expect(
      page.getByRole("heading", { name: "Entrar no linkurto" }),
    ).toBeVisible();
  });
}
