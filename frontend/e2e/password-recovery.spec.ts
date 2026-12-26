import { expect, test, type Page } from "@playwright/test";
import { WEB_SEM_API } from "../playwright.config";
import {
  askForLink,
  createAccount,
  linkSentTo,
  newAddress,
  newEmail,
  PASSWORD,
  signIn,
} from "./api";

const NEW_PASSWORD = "Violino-verde-corre-8";
const UNKNOWN_LINK = `/nova-senha#${"a".repeat(43)}`;

const field = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });
const alert = (page: Page) => page.getByRole("main").getByRole("alert");
const status = (page: Page, text: string | RegExp) =>
  page.getByRole("main").getByText(text);

// Cada teste vem de um endereço, para não bater no limite da API.
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders(newAddress());
});

async function savePassword(page: Page, password: string, repeated = password) {
  await field(page, "Senha").fill(password);
  await field(page, "Repetir senha").fill(repeated);
  await field(page, "Repetir senha").press("Enter");
}

test("recupera a senha pelo link do e-mail, só com o teclado, em 360 px", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const email = await createAccount(request);
  await page.goto("/entrar");
  await page.getByRole("link", { name: "Esqueci a senha" }).press("Enter");
  await expect(
    page.getByRole("heading", { name: "Esqueci a senha" }),
  ).toBeFocused();
  await expect(page).toHaveTitle("Esqueci a senha · linkurto");
  await page.keyboard.press("Tab");
  await expect(field(page, "E-mail")).toBeFocused();
  await page.keyboard.type(email);
  await page.keyboard.press("Enter");
  await expect(status(page, /^Se /)).toHaveText(
    `Se ${email} tiver uma conta, você vai receber um e-mail com o link para criar outra senha. Ele vale por 1 hora. Se não chegar, olhe o spam.`,
  );
  await expectNoSideScroll(page);

  await page.goto(await linkSentTo(email));
  await expect(page).toHaveTitle("Criar outra senha · linkurto");
  await field(page, "Senha").focus();
  await page.keyboard.type(NEW_PASSWORD);
  await page.keyboard.press("Tab"); // Mostrar senha
  await page.keyboard.press("Tab");
  await expect(field(page, "Repetir senha")).toBeFocused();
  await page.keyboard.type(NEW_PASSWORD);
  await expectNoSideScroll(page);
  await page.keyboard.press("Enter");

  await expect(status(page, /^Senha trocada/)).toBeVisible();
  await expect(field(page, "Senha")).toHaveCount(0);
  const next = page.getByRole("link", { name: "Entrar" });
  await expect(next).toBeFocused();
  // O foco pode cortar o anúncio: o link leva o resultado junto.
  await expect(next).toHaveAccessibleDescription(/^Senha trocada/);
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Entrar no linkurto" }),
  ).toBeFocused();
  await field(page, "E-mail").fill(email);
  await field(page, "Senha").fill(NEW_PASSWORD);
  await page.keyboard.press("Enter");
  await expect(page.getByText(email)).toBeVisible();
});

async function expectNoSideScroll(page: Page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
}

test("o código do link só sai do navegador no corpo do envio", async ({
  page,
  request,
}) => {
  const link = await askForLink(await createAccount(request));
  const token = new URL(link).hash.slice(1);
  const requests: string[] = [];
  page.on("request", (sent) => {
    requests.push(`${sent.url()} ${JSON.stringify(sent.headers())}`);
  });

  await page.goto(link);
  await savePassword(page, NEW_PASSWORD);
  await expect(status(page, /^Senha trocada/)).toBeVisible();
  await page.getByRole("link", { name: "Entrar" }).click();
  await expect(page).toHaveURL("/entrar");

  expect(requests.length).toBeGreaterThan(1);
  expect(requests.filter((sent) => sent.includes(token))).toEqual([]);
});

test("sem conta, a tela mostra o mesmo aviso", async ({ page }) => {
  await page.goto("/esqueci-a-senha");
  await field(page, "E-mail").fill("ninguem@exemplo.com");
  await page.getByRole("button", { name: "Enviar link" }).click();

  await expect(status(page, /^Se /)).toContainText(
    "Se ninguem@exemplo.com tiver uma conta",
  );
});

test("um e-mail inválido mostra o erro no campo e continua digitado", async ({
  page,
}) => {
  await page.goto("/esqueci-a-senha");
  await field(page, "E-mail").fill("pessoa");
  await page.getByRole("button", { name: "Enviar link" }).click();

  await expect(alert(page)).toHaveText("E-mail: deve ser um e-mail válido.");
  await expect(field(page, "E-mail")).toHaveValue("pessoa");
  await expect(field(page, "E-mail")).toHaveAccessibleDescription(
    "E-mail: deve ser um e-mail válido.",
  );
  await expect(status(page, /^Se /)).toHaveCount(0);
});

test("o aviso de um pedido some ao sair da página", async ({ page }) => {
  await page.goto("/esqueci-a-senha");
  await field(page, "E-mail").fill(newEmail());
  await page.getByRole("button", { name: "Enviar link" }).click();
  await expect(status(page, /^Se /)).toBeVisible();

  await page.getByRole("link", { name: "Voltar para entrar" }).click();
  await page.getByRole("link", { name: "Esqueci a senha" }).click();

  await expect(
    page.getByRole("heading", { name: "Esqueci a senha" }),
  ).toBeFocused();
  await expect(status(page, /^Se /)).toHaveCount(0);
});

test("no 4º pedido, avisa para esperar 1 hora", async ({ page, request }) => {
  const email = await createAccount(request);
  await page.goto("/esqueci-a-senha");
  await field(page, "E-mail").fill(email);
  const button = page.getByRole("button", { name: "Enviar link" });
  for (let i = 0; i < 3; i++) {
    const answered = page.waitForResponse((r) => r.request().method() === "POST");
    await button.click();
    await answered;
    await expect(status(page, /^Se /)).toBeVisible();
  }
  await button.click();

  await expect(alert(page)).toHaveText(
    "Muitos pedidos. Espere 1 hora e tente de novo.",
  );
  await expect(status(page, /^Se /)).toHaveCount(0);
});

for (const [name, path] of [
  ["inventado", UNKNOWN_LINK],
  ["sem o código", "/nova-senha"],
]) {
  test(`um link ${name} oferece pedir outro`, async ({ page }) => {
    await page.goto(path);
    if (path === UNKNOWN_LINK) await savePassword(page, NEW_PASSWORD);

    await expect(alert(page)).toContainText("Este link não serve mais");
    await expect(field(page, "Senha")).toHaveCount(0);
    const again = page.getByRole("link", { name: "Pedir outro link" });
    await expect(again).toHaveAccessibleDescription(/^Este link não serve mais/);
    if (path === UNKNOWN_LINK) await expect(again).toBeFocused();
    await again.click();
    await expect(
      page.getByRole("heading", { name: "Esqueci a senha" }),
    ).toBeFocused();
  });
}

test("um link usado não serve de novo, mas outro na mesma aba serve", async ({
  page,
  request,
}) => {
  const email = await createAccount(request);
  const used = await askForLink(email);
  await page.goto(used);
  await savePassword(page, NEW_PASSWORD);
  await expect(status(page, /^Senha trocada/)).toBeVisible();

  await page.reload();
  await savePassword(page, "Tambor-roxo-pula-9");
  await expect(alert(page)).toContainText("Este link não serve mais");

  // Só a parte depois de # muda: o navegador não recarrega a página.
  await page.goto(await askForLink(email));
  await expect(alert(page)).toHaveCount(0);
  await savePassword(page, "Tambor-roxo-pula-9");
  await expect(status(page, /^Senha trocada/)).toBeVisible();
});

test("a senha com partes do e-mail é recusada pela API, e o link continua valendo", async ({
  page,
  request,
}) => {
  await page.goto(await askForLink(await createAccount(request)));
  await expect(page.getByRole("listitem")).toHaveCount(5);
  await expect(field(page, "Senha")).toHaveAccessibleDescription(
    /Não pode ter partes do seu e-mail/,
  );

  await savePassword(page, "Pessoa-verde-corre-8");
  await expect(alert(page)).toHaveText(
    "Senha: não pode ter partes do seu e-mail.",
  );
  await expect(field(page, "Senha")).toBeFocused();
  await expect(field(page, "Senha")).toHaveValue("");

  await savePassword(page, NEW_PASSWORD);
  await expect(status(page, /^Senha trocada/)).toBeVisible();
});

test("com a senha pela metade, mostra o que falta e não envia", async ({
  page,
}) => {
  let sent = 0;
  page.on("request", (request) => {
    if (request.method() === "POST") sent++;
  });
  await page.goto(UNKNOWN_LINK);

  await savePassword(page, "curta");
  await expect(field(page, "Senha")).toBeFocused();
  await expect(
    status(page, "Digite uma senha que cumpra todas as regras abaixo"),
  ).toBeVisible();

  await savePassword(page, NEW_PASSWORD, "outra");
  await expect(field(page, "Repetir senha")).toBeFocused();
  await expect(status(page, "As senhas não são iguais")).toBeVisible();
  expect(sent).toBe(0);
});

test("sair da página apaga a senha digitada", async ({ page, request }) => {
  await page.goto(await askForLink(await createAccount(request)));
  await field(page, "Senha").fill(NEW_PASSWORD);
  await page.getByRole("link", { name: "Privacidade" }).click();
  await expect(page).toHaveURL("/privacidade");

  await page.goBack();

  await expect(field(page, "Senha")).toHaveValue("");
});

test("com login, o link funciona e encerra a sessão deste navegador", async ({
  page,
}) => {
  const { email } = await signIn(page);
  await page.goto(await askForLink(email));
  await savePassword(page, NEW_PASSWORD);

  await page.getByRole("link", { name: "Entrar" }).click();

  await expect(
    page.getByRole("heading", { name: "Entrar no linkurto" }),
  ).toBeVisible();
  await field(page, "E-mail").fill(email);
  await field(page, "Senha").fill(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(alert(page)).toContainText("Não foi possível entrar");
});

test("com a API fora do ar, as duas páginas avisam", { tag: "@sem-api" }, async ({
  page,
}) => {
  await page.goto(`${WEB_SEM_API}/esqueci-a-senha`);
  await field(page, "E-mail").fill("ana@exemplo.com");
  await page.getByRole("button", { name: "Enviar link" }).click();
  await expect(alert(page)).toHaveText(
    "Não foi possível pedir o link. Confira se o backend está no ar e tente de novo.",
  );
  await expect(field(page, "E-mail")).toHaveValue("ana@exemplo.com");

  await page.goto(`${WEB_SEM_API}${UNKNOWN_LINK}`);
  await savePassword(page, NEW_PASSWORD);
  await expect(alert(page)).toHaveText(
    "Não foi possível trocar a senha. Confira se o backend está no ar e tente de novo.",
  );
});
