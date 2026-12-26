import { expect, test, type Page } from "@playwright/test";
import { API, WEB_SEM_API } from "../playwright.config";
import {
  codeOf,
  createAccount,
  createLink,
  emptyList,
  linkSentTo,
  newAddress,
  newEmail,
  PASSWORD,
  register,
  signIn,
} from "./api";

const UNKNOWN_LINK = `/confirmar-email#${"a".repeat(43)}`;

const field = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });
const alert = (page: Page) => page.getByRole("main").getByRole("alert");
const notice = (page: Page) => page.getByText(/^Enviamos uma mensagem/);

// Cada teste vem de um endereço, para não bater no limite da API.
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders(newAddress());
});

async function signUp(page: Page, email: string) {
  await field(page, "E-mail").fill(email);
  await field(page, "Senha").fill(PASSWORD);
  await field(page, "Repetir senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Criar conta" }).click();
}

async function confirm(page: Page, email: string, password = PASSWORD) {
  await field(page, "E-mail").fill(email);
  await field(page, "Senha").fill(password);
  await page.getByRole("button", { name: "Confirmar e entrar" }).click();
}

async function expectNoSideScroll(page: Page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
}

test("cria a conta e confirma o e-mail só com o teclado, em 360 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const email = newEmail();
  await page.goto("/criar-conta");
  await field(page, "E-mail").focus();
  await page.keyboard.type(email);
  await page.keyboard.press("Tab");
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press("Tab"); // Mostrar senha
  await page.keyboard.press("Tab");
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(notice(page)).toHaveText(
    `Enviamos uma mensagem para ${email}. Abra-a para continuar. Se ela não chegar em alguns minutos, olhe o spam e confira se o endereço está certo.`,
  );
  await expect(notice(page)).toHaveRole("status");
  await expect(field(page, "Senha")).toHaveValue("");
  await expectNoSideScroll(page);

  await page.goto(await linkSentTo(email));
  await expect(page).toHaveTitle("Confirmar e-mail · linkurto");
  await expect(field(page, "E-mail")).toBeVisible();
  await expectNoSideScroll(page);
  await page.keyboard.press("Tab");
  await expect(field(page, "E-mail")).toBeFocused();
  await page.keyboard.type(email);
  await page.keyboard.press("Tab");
  await expect(field(page, "Senha")).toBeFocused();
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL("/");
  await expect(page.getByText(email)).toBeVisible();
  await expect(emptyList(page)).toBeVisible();
});

test("só abrir o link não confirma a conta", async ({ page, request }) => {
  const email = await register(request);
  await page.goto(await linkSentTo(email));
  await expect(field(page, "Senha")).toBeVisible();

  const response = await request.post(`${API}/auth/sign-in`, {
    data: { email, password: PASSWORD },
  });
  expect(response.status()).toBe(401);

  await confirm(page, email);
  await expect(page.getByText(email)).toBeVisible();
});

test("o código do link só sai do navegador no corpo do envio", async ({
  page,
  request,
}) => {
  const email = await register(request);
  const link = await linkSentTo(email);
  const requests: string[] = [];
  page.on("request", (sent) => {
    requests.push(`${sent.url()} ${JSON.stringify(sent.headers())}`);
  });

  await page.goto(link);
  await confirm(page, email);
  await expect(page).toHaveURL("/");

  expect(requests.length).toBeGreaterThan(1);
  expect(requests.filter((sent) => sent.includes(codeOf(link)))).toEqual([]);
});

test("com a senha errada, mostra o erro, e o link continua valendo", async ({
  page,
  request,
}) => {
  const email = await register(request);
  await page.goto(await linkSentTo(email));

  await confirm(page, email, "errada");
  await expect(alert(page)).toHaveText("E-mail ou senha incorretos.");
  await expect(field(page, "E-mail")).toHaveValue(email);
  await expect(field(page, "Senha")).toHaveValue("");
  await expect(field(page, "Senha")).toHaveAccessibleDescription(
    "E-mail ou senha incorretos.",
  );

  await confirm(page, email);
  await expect(page.getByText(email)).toBeVisible();
});

test("um link que não serve mais diz como receber outro", async ({
  page,
  request,
}) => {
  const email = await createAccount(request);
  await page.goto(UNKNOWN_LINK);
  await confirm(page, email);

  await expect(alert(page)).toHaveText(
    "Este link não serve mais ou é de outro e-mail.",
  );
  // Quem só errou o e-mail pode corrigi-lo.
  await expect(field(page, "E-mail")).toHaveValue(email);
  await page.getByRole("link", { name: "crie a conta de novo" }).click();
  await expect(
    page.getByRole("heading", { name: "Criar conta no linkurto" }),
  ).toBeFocused();
});

test("um link sem o código avisa e não mostra o formulário", async ({
  page,
}) => {
  await page.goto("/confirmar-email");

  await expect(alert(page)).toContainText("Este link está incompleto");
  await expect(field(page, "Senha")).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("link", { name: "entrar" })).toBeVisible();
});

test("com outra conta aberta, a confirmação troca de conta", async ({
  page,
  request,
}) => {
  const { email: previous } = await signIn(page);
  await createLink(page, "https://nestjs.com/");
  await page.goto("/");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  const email = await register(request);

  await page.goto(await linkSentTo(email));
  await confirm(page, email);

  await expect(page.getByText(email)).toBeVisible();
  await expect(emptyList(page)).toBeVisible();
  expect(await page.content()).not.toContain(previous);
});

test("sem confirmar, a entrada é recusada com o caminho para resolver", async ({
  page,
  request,
}) => {
  const email = await register(request);
  await page.goto("/entrar");
  await field(page, "E-mail").fill(email);
  await field(page, "Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(alert(page)).toContainText(
    "Se você acabou de criar a conta, abra antes o link que enviamos",
  );
});

test("o aviso do cadastro some ao sair da página", async ({ page }) => {
  await page.goto("/criar-conta");
  await signUp(page, newEmail());
  await expect(notice(page)).toBeVisible();

  await page.getByRole("link", { name: "Entrar" }).click();
  await page.getByRole("link", { name: "Criar conta" }).click();

  await expect(
    page.getByRole("heading", { name: "Criar conta no linkurto" }),
  ).toBeFocused();
  await expect(notice(page)).toHaveCount(0);
});

test("o erro da entrada some ao sair da página", async ({ page }) => {
  await page.goto("/entrar");
  await field(page, "E-mail").fill(newEmail());
  await field(page, "Senha").fill("errada");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(alert(page)).toBeVisible();

  await page.getByRole("link", { name: "Criar conta" }).click();
  await page.getByRole("link", { name: "Entrar" }).click();

  await expect(page.getByRole("heading", { name: /^Entrar/ })).toBeFocused();
  await expect(alert(page)).toHaveCount(0);
  await expect(field(page, "E-mail")).not.toHaveAttribute("aria-invalid");
});

test("no 4º cadastro do mesmo e-mail, avisa para esperar 1 hora", async ({
  page,
  request,
}) => {
  const email = newEmail();
  for (let i = 0; i < 3; i++) await register(request, email);
  await page.goto("/criar-conta");
  await signUp(page, email);

  await expect(alert(page)).toHaveText(
    "Muitos pedidos. Espere 1 hora e tente de novo.",
  );
  await expect(notice(page)).toHaveCount(0);
});

test("com a API fora do ar, a confirmação avisa", { tag: "@sem-api" }, async ({
  page,
}) => {
  await page.goto(`${WEB_SEM_API}${UNKNOWN_LINK}`);
  await confirm(page, "ana@exemplo.com");

  await expect(alert(page)).toHaveText(
    "Não foi possível confirmar o e-mail. Confira se o backend está no ar e tente de novo.",
  );
  await expect(field(page, "E-mail")).toHaveValue("ana@exemplo.com");
});
