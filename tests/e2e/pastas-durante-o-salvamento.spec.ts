import { expect, test, type Page } from "@playwright/test";
import { irParaAba, projetoComCoordenador } from "./apoio/projeto";

const salvar = (page: Page) => page.getByRole("button", { name: "Salvar pastas" });
const avisoDeSucesso = (page: Page) => page.getByText("Pastas salvas", { exact: true });

async function salvarDeNovo(page: Page) {
  const resposta = page.waitForResponse((recebida) => recebida.request().method() === "POST");
  await salvar(page).click();
  await (await resposta).finished();
  await expect(salvar(page)).toBeEnabled();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
}

/** Salva e segura a resposta: ao voltar daqui, o servidor já gravou, e a tela ainda não sabe. */
async function salvarSemResposta(page: Page) {
  const gravado = Promise.withResolvers<void>();
  const liberada = Promise.withResolvers<void>();
  const segurar: Parameters<Page["route"]>[1] = async (rota) => {
    if (rota.request().method() !== "POST") return rota.fallback();
    const response = await rota.fetch();
    gravado.resolve();
    await liberada.promise;
    await rota.fulfill({ response });
  };
  await page.route("**/configuracoes/pastas", segurar);
  await salvar(page).click();
  await gravado.promise;
  await expect(salvar(page)).toBeDisabled();
  return async () => {
    liberada.resolve();
    // O botão só volta depois que a tela recebe a versão nova do servidor.
    await expect(salvar(page)).toBeEnabled();
    await page.unroute("**/configuracoes/pastas", segurar);
  };
}

test("o que se marca enquanto as pastas são salvas continua na tela, e salvar de novo funciona (C48)", async ({
  browser,
}) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/pastas"));
  const obra = page.getByRole("group", { name: "Fases que a obra recebe" });

  await page.getByLabel("Legal em Arquitetura").check();
  const receberResposta = await salvarSemResposta(page);
  await page.getByLabel("Legal em Estrutura").check();
  await page.getByLabel("Fase, depois disciplina").check();
  await obra.getByLabel("Pré-executivo").check();
  await receberResposta();

  const conferir = async () => {
    for (const nome of ["Arquitetura", "Estrutura"]) await expect(page.getByLabel(`Legal em ${nome}`)).toBeChecked();
    await expect(page.getByLabel("Fase, depois disciplina")).toBeChecked();
    await expect(obra.getByLabel("Pré-executivo")).toBeChecked();
  };
  await conferir();

  await salvarDeNovo(page);
  await page.reload();
  await conferir();
});

test("a versão que outra pessoa salva logo depois da minha substitui a tela (C48)", async ({ browser }) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/pastas"));
  await page.getByLabel("Legal em Arquitetura").check();
  const receberResposta = await salvarSemResposta(page);
  await page.getByLabel("Legal em Estrutura").check();

  const outraAba = await page.context().newPage();
  await outraAba.goto(em("configuracoes/pastas"));
  await outraAba.getByLabel("Fase, depois disciplina").check();
  await salvar(outraAba).click();
  await expect(avisoDeSucesso(outraAba)).toBeVisible();
  await irParaAba(outraAba, "Disciplinas");
  await outraAba.getByRole("button", { name: "Cadastrar disciplinas" }).click();
  const linhaNova = outraAba.getByRole("group", { name: "Linha 1", exact: true });
  await linhaNova.getByLabel("Código").fill("GAS");
  await linhaNova.getByLabel("Nome").fill("Gás");
  await outraAba.getByRole("button", { name: "Cadastrar disciplina", exact: true }).click();
  await expect(outraAba.getByRole("row").filter({ hasText: "Gás" })).toBeVisible();

  await receberResposta();
  await expect(page.getByLabel("Fase, depois disciplina")).toBeChecked();
  await expect(page.getByLabel("Legal em Arquitetura")).toBeChecked();
  await expect(page.getByLabel("Legal em Estrutura")).not.toBeChecked();
  await expect(page.getByLabel("Executivo em Gás", { exact: true })).toBeChecked();

  await page.getByLabel("Legal em Gás").check();
  await salvarDeNovo(page);
  await page.reload();
  await expect(page.getByLabel("Fase, depois disciplina")).toBeChecked();
  await expect(page.getByLabel("Legal em Gás")).toBeChecked();
});
