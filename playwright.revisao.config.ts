import { defineConfig } from "@playwright/test";
import suiteE2E from "./playwright.config";

/** Só fotografa as telas, para a revisão visual. Quem reprova o layout é tests/e2e/layout.spec.ts. */
export default defineConfig(suiteE2E, {
  testDir: "./tests/revisao-visual",
  outputDir: "./test-results/revisao-visual",
  reporter: "line",
});
