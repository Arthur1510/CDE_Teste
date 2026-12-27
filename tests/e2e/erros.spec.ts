import { expect, test } from "@playwright/test";
import { entrarComo } from "./apoio/projeto";

const NOVA = "uma senha nova e longa";

// O contrato diz que o que foi digitado permanece, sem excluir as senhas.
test.describe("a senha digitada também permanece depois de um erro (C51)", () => {
  test("ao criar a senha, se o servidor falhar", async ({ page }) => {
    await page.route("/confirmar?codigo=x", (rota) =>
      rota.request().method() === "POST" ? rota.fulfill({ status: 500, body: "falha" }) : rota.continue(),
    );
    await page.goto("/confirmar?codigo=x");
    await page.getByLabel("Nova senha").fill(NOVA);
    await page.getByRole("button", { name: "Criar senha e entrar" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Não foi possível concluir");
    await expect(page.getByLabel("Nova senha")).toHaveValue(NOVA);
  });

  test("ao trocar a senha, a nova, quando só a atual está errada", async ({ page }) => {
    await entrarComo(page, "Leitor");
    await page.goto("/perfil");
    await page.getByLabel("Senha atual").fill("não é esta");
    await page.getByLabel("Nova senha").fill(NOVA);
    await page.getByRole("button", { name: "Trocar a senha" }).click();
    await expect(page.getByLabel("Senha atual")).toHaveAccessibleDescription("A senha atual está incorreta.");
    await expect(page.getByLabel("Nova senha")).toHaveValue(NOVA);
  });
});
