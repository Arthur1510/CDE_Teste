import { defineConfig } from "@playwright/test";
import suiteE2E from "./playwright.config";

const [navegador] = suiteE2E.projects!;
const COM_DADOS_PROPRIOS = "em-projeto-proprio.spec.ts";

/** Só fotografa as telas, para a revisão visual. Quem reprova o layout é tests/e2e/layout.spec.ts. */
export default defineConfig(suiteE2E, {
  testDir: "./tests/revisao-visual",
  outputDir: "./test-results/revisao-visual",
  reporter: "line",
  // As que gravam dados mudariam o espaço usado que as outras mostram.
  projects: [
    { ...navegador, testIgnore: COM_DADOS_PROPRIOS },
    { ...navegador, name: "depois", testMatch: COM_DADOS_PROPRIOS, dependencies: [navegador.name!] },
  ],
});
