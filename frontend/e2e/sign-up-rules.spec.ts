import { expect, test, type Page } from "@playwright/test";
import { API } from "../playwright.config";
import { newAddress, PASSWORD } from "./api";

const EMAIL = "maria.souza@exemplo.com";

const emailField = (page: Page) => page.getByRole("textbox", { name: "E-mail" });
const passwordField = (page: Page) => page.getByRole("textbox", { name: "Senha", exact: true });
const repeatField = (page: Page) =>
  page.getByRole("textbox", { name: "Repetir senha" });
const button = (page: Page) => page.getByRole("button", { name: "Criar conta" });
const rule = (page: Page, text: string) =>
  page.getByRole("listitem").filter({ hasText: text });
const colorOf = (page: Page, text: string) =>
  rule(page, text).evaluate((item) => getComputedStyle(item).color);

test("cada regra da senha é marcada quando é cumprida, e desmarcada se deixar de ser", async ({
  page,
}) => {
  await page.goto("/criar-conta");
  await expect(page.getByRole("listitem")).toHaveCount(6);
  await expect(page.getByText(": falta")).toHaveCount(6);
  const gray = await colorOf(page, "letra maiúscula");
  await emailField(page).fill(EMAIL);

  let typed = "";
  for (const [text, label] of [
    ["V", "letra maiúscula"],
    ["i", "letra minúscula"],
    ["7", "um número"],
    ["!", "caractere especial"],
    ["oletas ao", "12 caracteres"],
  ]) {
    await expect(rule(page, label)).toContainText("○");
    await expect(rule(page, label)).toContainText(": falta");
    typed += text;
    await passwordField(page).fill(typed);
    await expect(rule(page, label)).toContainText("✓");
    await expect(rule(page, label)).toContainText(": cumprida");
  }
  expect(await colorOf(page, "letra maiúscula")).not.toBe(gray);
  await expect(rule(page, "partes do seu e-mail")).toContainText(": cumprida");
  await expect(page.getByText("6 de 6 regras da senha cumpridas")).toBeAttached();
  await repeatField(page).fill(typed);
  await expect(button(page)).toBeEnabled();

  await passwordField(page).fill("violetas ao vento 7!");
  await repeatField(page).fill("violetas ao vento 7!");
  await expect(rule(page, "letra maiúscula")).toContainText(": falta");
  expect(await colorOf(page, "letra maiúscula")).toBe(gray);
  await expect(page.getByText("5 de 6 regras da senha cumpridas")).toBeAttached();
  await expect(button(page)).toBeDisabled();
});

test("mudar o e-mail confere a senha de novo", async ({ page }) => {
  const noEmailParts = rule(page, "partes do seu e-mail");
  await page.goto("/criar-conta");
  await passwordField(page).fill("Praia-souza-mesa-7");
  await repeatField(page).fill("Praia-souza-mesa-7");
  await expect(noEmailParts).toContainText(": falta");

  await emailField(page).fill("ana@exemplo.com");
  await expect(noEmailParts).toContainText(": cumprida");
  await expect(button(page)).toBeEnabled();

  await emailField(page).fill(EMAIL);
  await expect(noEmailParts).toContainText(": falta");
  await expect(button(page)).toBeDisabled();
});

test("o e-mail é conferido ao digitar, e o erro só aparece ao sair do campo", async ({
  page,
}) => {
  const valid = page.getByText("E-mail válido");
  const invalid = page.getByText("E-mail inválido");
  await page.goto("/criar-conta");

  await emailField(page).pressSequentially("ana@exemplo");
  await expect(emailField(page)).toHaveValue("ana@exemplo");
  await expect(invalid).toHaveCount(0);
  await expect(valid).toHaveCount(0);

  await page.keyboard.press("Tab");
  await expect(invalid).toBeVisible();
  await expect(emailField(page)).toHaveAttribute("aria-invalid", "true");
  await expect(emailField(page)).toHaveAccessibleDescription(/^E-mail inválido/);

  await emailField(page).press("End");
  await emailField(page).pressSequentially(".com");
  await expect(valid).toBeVisible();
  await expect(invalid).toHaveCount(0);
  await expect(emailField(page)).not.toHaveAttribute("aria-invalid");
});

test("sair do e-mail pela metade clicando em um link abre o link", async ({
  page,
}) => {
  // Em tela estreita, um aviso de duas linhas empurraria o link.
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/criar-conta");
  await emailField(page).fill("ana");

  await page.getByRole("link", { name: "Entrar" }).click();

  await expect(page).toHaveURL("/entrar");
});

test("com o botão bloqueado, nem o Enter nem o clique enviam", async ({
  page,
}) => {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") sent.push(request.url());
  });
  await page.goto("/criar-conta");
  await emailField(page).fill(EMAIL);
  await passwordField(page).fill("curta");
  await repeatField(page).fill("curta");
  await expect(page.getByText("2 de 6 regras")).toBeAttached();
  await expect(button(page)).toBeDisabled();

  await passwordField(page).press("Enter");
  await button(page).click({ force: true });
  // Continua acessível pelo teclado.
  await repeatField(page).press("Tab");
  await expect(button(page)).toBeFocused();
  await page.keyboard.press("Space");

  await expect(passwordField(page)).toHaveValue("curta");
  await expect(page.locator("form").getByRole("alert")).toHaveCount(0);
  expect(sent).toEqual([]);
});

test("tentar enviar mostra o que falta e leva ao campo", async ({ page }) => {
  await page.goto("/criar-conta");
  await passwordField(page).fill(PASSWORD);
  await repeatField(page).fill(PASSWORD);

  await repeatField(page).press("Enter");
  await expect(emailField(page)).toBeFocused();
  await expect(page.getByText("E-mail inválido")).toBeVisible();
  await expect(emailField(page)).toHaveAttribute("aria-invalid", "true");

  await emailField(page).fill(EMAIL);
  await passwordField(page).fill("Violeta-azul");
  await emailField(page).press("Enter");
  await expect(passwordField(page)).toBeFocused();
  await expect(passwordField(page)).toHaveAttribute("aria-invalid", "true");
  await expect(
    page.getByText("5 de 6 regras da senha cumpridas. Falta: número"),
  ).toBeAttached();
  await expect(
    page.getByText("Digite uma senha que cumpra todas as regras abaixo"),
  ).toBeVisible();

  await passwordField(page).fill(PASSWORD);
  await expect(passwordField(page)).not.toHaveAttribute("aria-invalid");
  await repeatField(page).fill("outra");
  await repeatField(page).press("Enter");
  await expect(repeatField(page)).toBeFocused();
  await expect(page.getByText("As senhas não são iguais")).toBeVisible();

  await repeatField(page).fill("");
  await button(page).click({ force: true });
  await expect(repeatField(page)).toBeFocused();
  await expect(page.getByText("Digite a senha de novo")).toBeVisible();
});

test("a contagem de regras muda quando uma regra troca por outra", async ({
  page,
}) => {
  await page.goto("/criar-conta");
  await passwordField(page).fill("violetas");
  await expect(page.getByText(/^1 de 6.*Falta: .*maiúscula, número/)).toBeAttached();
  await passwordField(page).fill("VIOLETAS");
  await expect(page.getByText(/^1 de 6.*Falta: .*minúscula, número/)).toBeAttached();
  await passwordField(page).fill("");
  await expect(page.getByText(/^0 de 6/)).toBeAttached();
});

test("sair da página apaga a senha digitada e volta a escondê-la", async ({
  page,
}) => {
  const show = page.getByRole("checkbox", { name: "Mostrar senha" });
  const fillAndShow = async () => {
    await emailField(page).fill(EMAIL);
    await passwordField(page).fill(PASSWORD);
    await repeatField(page).fill(PASSWORD);
    await show.check();
    await expect(button(page)).toBeEnabled();
  };
  const expectCleared = async () => {
    await expect(show).not.toBeChecked();
    for (const field of [passwordField(page), repeatField(page)]) {
      await expect(field).toHaveAttribute("type", "password");
      await expect(field).toHaveValue("");
    }
    await expect(page.getByText(": cumprida")).toHaveCount(0);
    await expect(button(page)).toBeDisabled();
  };
  await page.goto("/criar-conta");
  await fillAndShow();

  await page.getByRole("link", { name: "Entrar" }).click();
  await expect(page).toHaveURL("/entrar");
  await page.goBack();
  await expect(page).toHaveURL("/criar-conta");
  await expectCleared();
  await expect(emailField(page)).toHaveValue(EMAIL);

  // Ir para outro site: o navegador pode guardar a página inteira.
  await fillAndShow();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expectCleared();
});

test("vale o que foi digitado antes de a página terminar de carregar", async ({
  page,
}) => {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/*.js*", async (route) => {
    await released;
    await route.continue();
  });
  await page.goto("/criar-conta", { waitUntil: "commit" });
  await emailField(page).fill(EMAIL);
  await passwordField(page).fill(PASSWORD);
  await repeatField(page).fill(PASSWORD);
  // Sem o JavaScript, só o "disabled" de verdade impede o envio.
  await expect(button(page)).toHaveAttribute("disabled");
  await repeatField(page).press("Enter");
  await expect(passwordField(page)).toHaveValue(PASSWORD);

  release();

  await expect(button(page)).toBeEnabled();
  await expect(page.getByText("E-mail válido")).toBeVisible();
});

test("o botão só libera com a senha repetida igual, e o erro só aparece ao sair do campo", async ({
  page,
}) => {
  const equal = page.getByText("As senhas são iguais");
  const different = page.getByText("As senhas não são iguais");
  await page.goto("/criar-conta");
  await emailField(page).fill(EMAIL);
  await passwordField(page).fill(PASSWORD);
  await expect(page.getByText("6 de 6 regras")).toBeAttached();
  await expect(button(page)).toBeDisabled();

  await repeatField(page).pressSequentially(PASSWORD.slice(0, -1));
  await expect(repeatField(page)).toHaveValue(PASSWORD.slice(0, -1));
  await expect(different).toHaveCount(0);
  await expect(button(page)).toBeDisabled();
  await page.keyboard.press("Tab");
  await expect(different).toBeVisible();
  await expect(repeatField(page)).toHaveAttribute("aria-invalid", "true");
  await expect(repeatField(page)).toHaveAccessibleDescription(
    "As senhas não são iguais",
  );

  await repeatField(page).fill(PASSWORD);
  await expect(equal).toBeVisible();
  await expect(different).toHaveCount(0);
  await expect(repeatField(page)).not.toHaveAttribute("aria-invalid");
  await expect(button(page)).toBeEnabled();

  // Mudar a primeira depois também desfaz a igualdade.
  await passwordField(page).fill(`${PASSWORD}!`);
  await expect(equal).toHaveCount(0);
  await expect(button(page)).toBeDisabled();
  await passwordField(page).press("Tab");
  await expect(different).toBeVisible();
});

test("Mostrar senha vale para os dois campos e desliga no envio", async ({
  page,
}) => {
  const show = page.getByRole("checkbox", { name: "Mostrar senha" });
  const fields = [passwordField(page), repeatField(page)];
  await page.goto("/criar-conta");
  await emailField(page).fill("pessoa@exemplo.com");
  // Muito comum: a API recusa, e a página continua aberta.
  for (const field of fields) {
    await field.fill("Senha@123456");
    await expect(field).toHaveAttribute("type", "password");
  }

  await show.press("Space");
  for (const field of fields) {
    await expect(field).toHaveAttribute("type", "text");
    await expect(field).toHaveValue("Senha@123456");
    // O corretor de alguns navegadores envia o texto para a internet.
    await expect(field).toHaveAttribute("spellcheck", "false");
    // O navegador grava no disco o texto visível, a não ser com "off".
    await expect(field).toHaveAttribute("autocomplete", "off");
  }

  const request = page.waitForRequest((sent) => sent.method() === "POST");
  await button(page).click();
  // A repetição não sai do navegador.
  expect((await request).postData()!.split("Senha@123456")).toHaveLength(2);
  for (const field of fields) {
    await expect(field).toHaveAttribute("type", "password");
    await expect(field).toHaveAttribute("autocomplete", "new-password");
  }
  await expect(show).not.toBeChecked();
  await expect(page.locator("form").getByRole("alert")).toBeVisible();
  await expect(repeatField(page)).toHaveValue("");
  await expect(page.getByText("As senhas são iguais")).toHaveCount(0);
});

test("a tela de entrar não mostra as regras nem bloqueia o botão", async ({
  page,
}) => {
  await page.goto("/entrar");

  await expect(page.getByRole("listitem")).toHaveCount(0);
  await expect(repeatField(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Entrar" })).toBeEnabled();
});

test("a tela e a API concordam sobre o que é válido", async ({
  page,
  request,
}) => {
  // Fora daqui, o que só a API recusa: senha muito comum e mais de 128 caracteres.
  const samples: [email: string, password: string, accepted: boolean][] = [
    ["ana", PASSWORD, false],
    ["ana@", PASSWORD, false],
    ["ana@exemplo", PASSWORD, false],
    ["ana@@exemplo.com", PASSWORD, false],
    ["ana..lima@exemplo.com", PASSWORD, false],
    ["ana@exemplo.c", PASSWORD, false],
    [`${"a".repeat(243)}@exemplo.com`, PASSWORD, false],
    [`${"a".repeat(242)}@exemplo.com`, PASSWORD, true],
    ["ana+lima@exemplo.com.br", PASSWORD, true],
    [EMAIL, "x7K!p2m#Qz9", false],
    [EMAIL, "x7K!p2m#Qz9$", true],
    [EMAIL, "violeta-azul-7", false],
    [EMAIL, "VIOLETA-AZUL-7", false],
    [EMAIL, "ÉVORA-AZUL-7ç", true],
    [EMAIL, "Violeta-azul-x", false],
    [EMAIL, "Violeta azul 7", false],
    [EMAIL, "Girafa azul toca 7€", true],
    [EMAIL, "Violeta-MARIA-7", false],
    [EMAIL, "Violeta-Soúza-7", false],
    ["ze87.li@exemplo.com", "Violeta-Ze87-azul", false],
    ["ze.li@exemplo.com", "Violeta-ze-azul-7", true],
    ["jo.li@exemplo.com", "Violeta-Jo.li-7", false],
    ["ana1987@exemplo.com", "Violeta-1987-azul", false],
    ["maria87@exemplo.com", "Violeta-maria-7", false],
    ["ANA@exemplo.com", "Violeta-ana-azul-7", false],
    ["d'avila@exemplo.com", PASSWORD, true],
    // Outro e-mail: a API aceita só 3 cadastros por hora com o mesmo.
    ["maria.souza@exemplo.com.br", "Évora-azul-toca-7", true],
    // Um emoji conta como um caractere.
    [EMAIL, "Girafa7😀zul", false],
  ];
  await page.goto("/criar-conta");

  for (const [email, password, accepted] of samples) {
    const sample = `${email} / ${password}`;
    await emailField(page).fill(email);
    await passwordField(page).fill(password);
    await repeatField(page).fill(password);
    await expect
      .soft(button(page), sample)
      .toBeEnabled({ enabled: accepted });
    const response = await request.post(`${API}/auth/sign-up`, {
      headers: newAddress(),
      data: { email, password },
    });
    expect.soft(response.status(), sample).toBe(accepted ? 202 : 400);
  }
});
