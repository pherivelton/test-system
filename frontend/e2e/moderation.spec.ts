import { expect, test, type Page } from "@playwright/test";
import { API } from "../playwright.config";
import { api, createAccount, createLink, moderate, PASSWORD, signIn } from "./api";

const MAIL = /^\S+@\S+$/;

/** Nada sai pela lateral em um celular pequeno. */
async function expectToFit(page: Page) {
  await page.setViewportSize({ width: 320, height: 740 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
}

test("o link desativado aparece com o contato, sem editar nem excluir", async ({
  page,
}) => {
  await signIn(page);
  const { code } = await createLink(page, "https://nestjs.com/");
  await createLink(page, "https://nextjs.org/");
  await moderate("disable-link", code);
  await page.goto("/");

  const items = page.getByRole("listitem");
  await expect(items).toHaveCount(2);
  const [other, disabled] = await items.all();
  await expect(disabled).toContainText(code);
  await expect(disabled).toContainText(
    /Desativado em \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2} por quem administra o linkurto/,
  );
  const contact = disabled.getByRole("link", { name: MAIL });
  await expect(contact).toHaveAttribute(
    "href",
    `mailto:${await contact.textContent()}`,
  );
  await expect(disabled.getByRole("button", { name: /^(Editar|Excluir)/ })).toHaveCount(0);
  await expect(disabled.getByRole("link", { name: /^Estatísticas/ })).toBeVisible();
  await expect(other.getByRole("button", { name: /^(Editar|Excluir)/ })).toHaveCount(2);
  await expect(other).not.toContainText("Desativado");
  await expectToFit(page);
});

for (const [action, role, confirm] of [
  ["Excluir", "alertdialog", "Excluir"],
  ["Editar", "dialog", "Salvar"],
] as const) {
  test(`${action} um link desativado com a lista aberta diz por que não deu`, async ({
    page,
  }) => {
    await signIn(page);
    const { code } = await createLink(page, "https://nestjs.com/");
    await page.goto("/");
    await page.getByRole("button", { name: `${action} http` }).click();
    const dialog = page.getByRole(role);
    if (action === "Editar") {
      await dialog.getByLabel("URL de destino").fill("https://inocente.com/");
    }
    await moderate("disable-link", code);

    await dialog.getByRole("button", { name: confirm }).click();

    await expect(dialog.getByRole("alert")).toHaveText(
      "Este link foi desativado por quem administra o linkurto e não pode ser editado nem excluído.",
    );
    // Nenhum campo está errado, então nenhum é marcado nem recebe o foco.
    await expect(dialog.locator("[aria-invalid]")).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: confirm })).toBeFocused();
  });
}

test("quem abre um link desativado chega à página de denúncia", async ({
  page,
}) => {
  await signIn(page);
  const { code } = await createLink(page, "https://nestjs.com/");
  await moderate("disable-link", code);

  const response = await page.goto(`${API}/${code}`);
  expect(response?.status()).toBe(410);
  await expect(
    page.getByRole("heading", { name: "Este link foi desativado" }),
  ).toBeVisible();
  await expectToFit(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL("/denunciar");
});

test("uma conta bloqueada sai na hora, e a entrada mostra o contato", async ({
  page,
}) => {
  const { email } = await signIn(page);
  await page.goto("/");
  await moderate("disable-account", email);

  await page.reload();
  await expect(page).toHaveURL("/entrar");
  const emailField = page.getByRole("textbox", { name: "E-mail" });
  await emailField.fill(email);
  await page.getByRole("textbox", { name: "Senha" }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page.locator("form").getByRole("alert")).toHaveText(
    /^Esta conta foi bloqueada\. Para contestar, escreva para \S+@\S+\.$/,
  );
  // Nenhum campo está errado, então nenhum é marcado.
  await expect(emailField).toHaveValue(email);
  await expect(emailField).not.toHaveAttribute("aria-invalid");
  await expectToFit(page);

  await moderate("enable-account", email);
  await page.getByRole("textbox", { name: "Senha" }).fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL("/");
});

test("a senha errada de uma conta bloqueada não diz nada sobre o bloqueio", async ({
  page,
  request,
}) => {
  const email = await createAccount(request);
  await moderate("disable-account", email);
  await page.goto("/entrar");
  await page.getByRole("textbox", { name: "E-mail" }).fill(email);
  await page.getByRole("textbox", { name: "Senha" }).fill("errada");
  await page.getByRole("button", { name: "Entrar" }).click();

  await expect(page.locator("form").getByRole("alert")).toContainText(
    "Não foi possível entrar",
  );
});

test("/denunciar abre sem login, pelo rodapé, e diz o que enviar", async ({
  page,
}) => {
  await page.goto("/entrar");

  await page
    .getByRole("contentinfo")
    .getByRole("link", { name: "Denunciar um link" })
    .click();

  await expect(
    page.getByRole("heading", { level: 1, name: "Denunciar um link" }),
  ).toBeFocused();
  await expect(page).toHaveTitle("Denunciar um link · linkurto");
  const main = page.getByRole("main");
  for (const text of ["o link curto", "para onde ele levou", "por que"]) {
    await expect(main).toContainText(text);
  }
  const contact = main.getByRole("link", { name: MAIL }).first();
  const email = await contact.textContent();
  await expect(contact).toHaveAttribute("href", `mailto:${email}`);
  await expectToFit(page);

  // O mesmo contato da página de privacidade.
  await page.goto("/privacidade");
  await expect(main.getByRole("link", { name: MAIL })).toHaveText(email!);
});

test("depois de 30 links em uma hora, avisa e mantém o que foi digitado", async ({
  page,
}) => {
  await signIn(page);
  await Promise.all(
    Array.from({ length: 30 }, () => createLink(page, "https://nestjs.com/")),
  );
  await page.goto("/");
  const url = page.getByLabel("URL para encurtar");
  const code = page.getByLabel("Código");
  const expiresAt = page.getByLabel("Validade");
  await url.fill("https://nextjs.org/");
  await code.fill("meu-curso");
  await expiresAt.fill("2999-12-31T22:00");
  await page.getByRole("button", { name: "Encurtar" }).click();

  await expect(page.locator("form").getByRole("alert")).toHaveText(
    "Você já criou 30 links na última hora. Espere um pouco e tente de novo.",
  );
  await expect(url).toHaveValue("https://nextjs.org/");
  await expect(code).toHaveValue("meu-curso");
  await expect(expiresAt).toHaveValue("2999-12-31T22:00");
  await expect(page.getByRole("listitem")).toHaveCount(30);
});

test("depois de 60 consultas em um minuto, as duas páginas dizem para esperar", async ({
  page,
}) => {
  await signIn(page);
  const { id } = await createLink(page, "https://nestjs.com/");
  // Abrir a lista não gasta consultas, mesmo com os links para as estatísticas.
  await page.goto("/");
  await expect(page.getByRole("listitem")).toHaveCount(1);
  const responses = await Promise.all(
    Array.from({ length: 60 }, () => api(page, `/links/${id}/stats`)),
  );
  expect(responses.filter(({ ok }) => ok)).toHaveLength(60);

  for (const path of [`/links/${id}`, `/links/${id}/aparelhos`]) {
    await page.goto(path);
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      "Muitas consultas em pouco tempo. Espere 1 minuto e tente de novo.",
    );
  }
  await expectToFit(page);
});

test("trocar o período depois do limite avisa e mantém o foco no período", async ({
  page,
}) => {
  await signIn(page);
  const { id } = await createLink(page, "https://nestjs.com/");
  await page.goto(`/links/${id}`);
  const week = page.getByRole("link", { name: "7 dias" });
  await expect(week).toBeVisible();
  await Promise.all(
    Array.from({ length: 60 }, () => api(page, `/links/${id}/stats`)),
  );

  await week.focus();
  await page.keyboard.press("Enter");

  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Muitas consultas em pouco tempo");
  await expect(week).toBeFocused();

  // O leitor de tela só lê de novo um aviso igual se ele for outro elemento.
  const first = await alert.elementHandle();
  await page.getByRole("link", { name: "30 dias" }).click();
  await expect.poll(() => first?.evaluate((el) => el.isConnected)).toBe(false);
  await expect(alert).toContainText("Muitas consultas em pouco tempo");
});
