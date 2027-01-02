import { defineConfig, devices } from "@playwright/test";
import { CHAVES_FALSAS_DO_R2, SEGREDO_FALSO_DA_ROTINA } from "./tests/e2e/apoio/sentinelas";

const porta = process.env.E2E_PORT ?? "3100";
const portaDosArquivos = process.env.E2E_FILES_PORT ?? String(Number(porta) + 1);
const baseURL = `http://localhost:${porta}`;

const pularBuild = process.env.E2E_PULAR_BUILD === "1";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: pularBuild
      ? `npx tsx tests/e2e/apoio/preparar-dados.mts && npm run start -- --port ${porta}`
      : `npx tsx tests/e2e/apoio/preparar-dados.mts && npm run build && npm run start -- --port ${porta}`,
    url: baseURL,
    timeout: 240_000,
    reuseExistingServer: false,
    env: {
      APP_RUNTIME: "local",
      APP_LOCAL_DIR: ".local/e2e",
      APP_LOCAL_PORTA_ARQUIVOS: portaDosArquivos,
      APP_URL: baseURL,
      CRON_SECRET: SEGREDO_FALSO_DA_ROTINA,
      ...CHAVES_FALSAS_DO_R2,
    },
  },
});
