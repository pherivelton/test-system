import { defineConfig, devices } from "@playwright/test";

export const DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgres://encurtador:encurtador@localhost:5432/encurtador_test";

// Os testes apagam os links do banco; isto protege o de desenvolvimento.
if (!new URL(DATABASE_URL).pathname.endsWith("_test")) {
  throw new Error('O banco de TEST_DATABASE_URL precisa terminar em "_test".');
}

// Portas próprias, para rodar junto com o ambiente de desenvolvimento.
const WEB = "http://localhost:3100";
export const API = "http://localhost:3101";

// Um segundo frontend, ligado a uma API que não existe.
export const WEB_SEM_API = "http://localhost:3102";
export const API_FORA_DO_AR = "http://127.0.0.1:3103";

export default defineConfig({
  testDir: "./e2e",
  // Cada teste cria a própria conta, então um não vê os links do outro.
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: WEB,
    locale: "pt-BR",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      grepInvert: /@sem-api/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Dividem a porta da API que não existe, então rodam um de cada vez.
      name: "sem-api",
      grep: /@sem-api/,
      workers: 1,
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      command: "node dist/main",
      cwd: "../backend",
      url: `${API}/links`,
      env: {
        PORT: "3101",
        DATABASE_URL,
        MAIL_TRANSPORT: "file",
        WEB_URL: WEB,
      },
    },
    {
      command: "npm run start -- -p 3100",
      url: WEB,
      env: { API_URL: API },
    },
    {
      command: "npm run start -- -p 3102",
      url: WEB_SEM_API,
      env: { API_URL: API_FORA_DO_AR },
    },
  ],
});
