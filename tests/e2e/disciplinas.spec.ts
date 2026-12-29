import { expect, test, type Page } from "@playwright/test";
import { criarEquipePelaTela, irParaAba, linha, projetoComCoordenador } from "./apoio/projeto";

const AVISO = "Sem equipe: ninguém pode enviar";
const painelDeCadastro = (page: Page) => page.getByRole("complementary", { name: "Cadastrar disciplinas" });
const linhaDoCadastro = (page: Page, numero: number) =>
  painelDeCadastro(page).getByRole("group", { name: `Linha ${numero}`, exact: true });

async function preencher(page: Page, numero: number, codigo: string, nome: string) {
  await linhaDoCadastro(page, numero).getByLabel("Código").fill(codigo);
  await linhaDoCadastro(page, numero).getByLabel("Nome").fill(nome);
}

test("três disciplinas de uma vez, uma por sugestão e uma com equipe, chegam a Equipes e Pastas (C30)", async ({
  browser,
}) => {
  const { coordenador, em } = await projetoComCoordenador(browser);
  await coordenador.goto(em("configuracoes/equipes"));
  await criarEquipePelaTela(coordenador, "Instalações", ["ELE"]);
  await coordenador.getByRole("link", { name: "Falta uma disciplina?" }).click();
  await expect(coordenador).toHaveURL(em("configuracoes/disciplinas"));

  await coordenador.getByRole("button", { name: "Cadastrar disciplinas" }).click();
  const sugestoes = painelDeCadastro(coordenador).getByRole("group", { name: "Sugestões" });
  await sugestoes.getByRole("button", { name: "Climatização" }).click();
  await expect(linhaDoCadastro(coordenador, 1).getByLabel("Código")).toHaveValue("CLI");
  await expect(linhaDoCadastro(coordenador, 1).getByLabel("Nome")).toHaveValue("Climatização");
  await expect(sugestoes.getByRole("button", { name: "Climatização" })).toBeDisabled();

  const adicionar = painelDeCadastro(coordenador).getByRole("button", { name: "Adicionar linha" });
  await adicionar.click();
  await expect(linhaDoCadastro(coordenador, 2).getByLabel("Código")).toBeFocused();
  await preencher(coordenador, 2, "DRE", "Drenagem");
  await linhaDoCadastro(coordenador, 2).getByLabel("Equipe").selectOption({ label: "Instalações" });
  await adicionar.click();
  await preencher(coordenador, 3, "ACU", "Acústica");
  await painelDeCadastro(coordenador).getByRole("button", { name: "Cadastrar 3 disciplinas" }).click();

  await expect(painelDeCadastro(coordenador)).toHaveCount(0);
  for (const vez of ["depois de cadastrar", "depois de recarregar"]) {
    await expect(linha(coordenador, "Climatização"), vez).toContainText(AVISO);
    await expect(linha(coordenador, "Drenagem"), vez).toContainText("Instalações");
    await expect(linha(coordenador, "Acústica"), vez).toContainText("ACU");
    await coordenador.reload();
  }

  await irParaAba(coordenador, "Equipes");
  for (const vez of ["ao chegar", "depois de recarregar"]) {
    await expect(linha(coordenador, "Instalações"), vez).toContainText("DRE");
    await coordenador.getByRole("button", { name: "Nova equipe" }).click();
    const nova = coordenador.getByRole("complementary", { name: "Nova equipe" });
    for (const codigo of ["CLI", "ACU"]) await expect(nova.getByLabel(codigo), vez).toBeEnabled();
    await expect(nova.getByLabel("DRE"), vez).toBeDisabled();
    await coordenador.reload();
  }

  await irParaAba(coordenador, "Pastas");
  for (const vez of ["ao chegar", "depois de recarregar"]) {
    for (const nome of ["Climatização", "Drenagem", "Acústica"]) {
      await expect(coordenador.getByLabel(`Executivo em ${nome}`, { exact: true }), vez).toBeChecked();
      await expect(coordenador.getByLabel(`Legal em ${nome}`), vez).not.toBeChecked();
      await expect(coordenador.getByRole("list", { name: "Prévia das pastas" }), vez).toContainText(nome);
    }
    await coordenador.reload();
  }
});

test("código repetido na segunda linha: o erro aparece nela, e nada do que foi digitado se perde (C31)", async ({
  browser,
}) => {
  const { coordenador, em } = await projetoComCoordenador(browser);
  await coordenador.goto(em("configuracoes/equipes"));
  await criarEquipePelaTela(coordenador, "Instalações", ["ELE"]);
  await irParaAba(coordenador, "Disciplinas");
  await coordenador.getByRole("button", { name: "Cadastrar disciplinas" }).click();
  const painel = painelDeCadastro(coordenador);

  // A primeira sai antes do envio: o erro precisa achar a linha certa mesmo com as posições mudadas.
  await preencher(coordenador, 1, "XXX", "Descartada");
  for (const [numero, codigo, nome] of [
    [2, "DRE", "Drenagem"],
    [3, "ARQ", "Arquitetura de novo"],
  ] as const) {
    await painel.getByRole("button", { name: "Adicionar linha" }).click();
    await preencher(coordenador, numero, codigo, nome);
  }
  await painel.getByRole("button", { name: "Remover a linha 1" }).click();
  await expect(painel.getByRole("button", { name: "Adicionar linha" })).toBeFocused();
  await linhaDoCadastro(coordenador, 2).getByLabel("Equipe").selectOption({ label: "Instalações" });
  await painel.getByRole("button", { name: "Cadastrar 2 disciplinas" }).click();

  const repetido = linhaDoCadastro(coordenador, 2).getByLabel("Código");
  await expect(repetido).toHaveAccessibleDescription(/ARQ/);
  await expect(repetido).toBeFocused();
  await expect(painel.getByRole("alert")).toHaveCount(1);
  await expect(linhaDoCadastro(coordenador, 1).getByRole("alert")).toHaveCount(0);
  await expect(linhaDoCadastro(coordenador, 1).getByLabel("Código")).toHaveValue("DRE");
  await expect(linhaDoCadastro(coordenador, 1).getByLabel("Nome")).toHaveValue("Drenagem");
  await expect(repetido).toHaveValue("ARQ");
  await expect(linhaDoCadastro(coordenador, 2).getByLabel("Nome")).toHaveValue("Arquitetura de novo");
  await expect(linhaDoCadastro(coordenador, 2).getByLabel("Equipe").locator("option:checked")).toHaveText(
    "Instalações",
  );

  await repetido.fill("ARN");
  await painel.getByRole("button", { name: "Cadastrar 2 disciplinas" }).click();
  await expect(linha(coordenador, "Arquitetura de novo")).toContainText("Instalações");
  await expect(linha(coordenador, "Drenagem")).toHaveCount(1);
});

test("o aviso de disciplina sem equipe some quando ela recebe uma, e a última da equipe não sai dela (C32)", async ({
  browser,
}) => {
  const { coordenador, em } = await projetoComCoordenador(browser);
  await coordenador.goto(em("configuracoes/equipes"));
  await criarEquipePelaTela(coordenador, "Instalações", ["ELE"]);
  await irParaAba(coordenador, "Disciplinas");

  await expect(linha(coordenador, "Paisagismo")).toContainText(AVISO);
  await coordenador.getByRole("button", { name: "Paisagismo" }).click();
  const paisagismo = coordenador.getByRole("complementary", { name: "Paisagismo" });
  await paisagismo.getByLabel("Equipe").selectOption({ label: "Instalações" });
  await paisagismo.getByRole("button", { name: "Salvar" }).click();
  await expect(linha(coordenador, "Paisagismo")).toContainText("Instalações");
  await expect(linha(coordenador, "Paisagismo")).not.toContainText(AVISO);

  await coordenador.getByRole("button", { name: "Paisagismo" }).click();
  await paisagismo.getByRole("button", { name: "Excluir disciplina" }).click();
  await paisagismo.getByRole("button", { name: "Excluir", exact: true }).click();
  await expect(linha(coordenador, "Paisagismo")).toHaveCount(0);

  await linha(coordenador, "ELE").getByRole("button").click();
  const ultima = coordenador.getByRole("complementary");
  await expect(ultima.getByLabel("Equipe")).toBeDisabled();
  await expect(ultima.getByLabel("Equipe")).toHaveAccessibleDescription(/Instalações/);
  await expect(ultima.getByRole("button", { name: "Excluir disciplina" })).toBeDisabled();
  await ultima.getByLabel("Nome").fill("Elétrica e dados");
  await ultima.getByRole("button", { name: "Salvar" }).click();
  await expect(linha(coordenador, "Elétrica e dados")).toContainText("Instalações");
});

/** Salva com o painel aberto e espera a resposta: até lá, a tela ainda mostra o resultado do envio anterior. */
async function salvarPainel(page: Page) {
  const resposta = page.waitForResponse((recebida) => recebida.request().method() === "POST");
  await page.getByRole("complementary").getByRole("button", { name: "Salvar" }).click();
  await (await resposta).finished();
}

test("salvar o nome de uma disciplina não desfaz a troca de equipe de outra pessoa (C47)", async ({ browser }) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/equipes"));
  await criarEquipePelaTela(page, "Instalações", ["ELE"]);
  const outraAba = await page.context().newPage();
  const painel = page.getByRole("complementary", { name: "Paisagismo" });
  for (const tela of [page, outraAba]) {
    await tela.goto(em("configuracoes/disciplinas"));
    await tela.getByRole("button", { name: "Paisagismo" }).click();
  }
  await outraAba.getByRole("complementary").getByLabel("Equipe").selectOption({ label: "Instalações" });
  await outraAba.getByRole("button", { name: "Salvar" }).click();
  await expect(linha(outraAba, "Paisagismo")).toContainText("Instalações");

  await painel.getByLabel("Nome").fill("Jardins");
  await salvarPainel(page);
  const aviso = painel.getByRole("alert");
  await expect(aviso).toContainText("Outra pessoa mudou esta disciplina.");
  await expect(aviso).toBeFocused();
  await expect(painel.getByLabel("Nome")).toHaveValue("Jardins");

  // A lista já mostra a mudança, mas o painel continua com o que mostrava: insistir não pode desfazê-la.
  await expect(linha(page, "Paisagismo")).toContainText("Instalações");
  await expect(painel.getByLabel("Equipe").locator("option:checked")).toHaveText("Sem equipe");
  await salvarPainel(page);
  await expect(aviso).toBeVisible();

  await page.reload();
  await expect(linha(page, "Paisagismo")).toContainText("Instalações");
  await expect(linha(page, "Jardins")).toHaveCount(0);
});

test("depois do conflito, reabrir o painel mostra o estado atual e permite salvar (C47)", async ({ browser }) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/equipes"));
  await criarEquipePelaTela(page, "Instalações", ["ELE"]);
  await page.getByRole("button", { name: "Instalações" }).click();
  const outraAba = await page.context().newPage();
  await outraAba.goto(em("configuracoes/disciplinas"));
  await outraAba.getByRole("button", { name: "Hidrossanitário" }).click();
  await outraAba.getByRole("complementary").getByLabel("Equipe").selectOption({ label: "Instalações" });
  await outraAba.getByRole("button", { name: "Salvar" }).click();
  await expect(linha(outraAba, "Hidrossanitário")).toContainText("Instalações");

  const painel = page.getByRole("complementary", { name: "Instalações" });
  await painel.getByLabel("Nome").fill("Prediais");
  await salvarPainel(page);
  await expect(painel.getByRole("alert")).toContainText("Outra pessoa mudou esta equipe ou as disciplinas dela.");
  await expect(linha(page, "Instalações")).toContainText("HID");
  await expect(painel.getByLabel("HID")).not.toBeChecked();

  await painel.getByRole("button", { name: "Fechar" }).click();
  await page.getByRole("button", { name: "Instalações" }).click();
  await expect(painel.getByLabel("HID")).toBeChecked();
  await painel.getByLabel("Nome").fill("Prediais");
  await painel.getByRole("button", { name: "Salvar" }).click();
  await expect(linha(page, "Prediais")).toContainText("HID");
  await page.reload();
  await expect(linha(page, "Prediais")).toContainText("ELE");
  await expect(linha(page, "Prediais")).toContainText("HID");
});

for (const alvo of ["nova", "existente"] as const) {
  test(`a disciplina que outra equipe recebeu pode ser desmarcada, e a equipe ${alvo} é salva sem ela (C47)`, async ({
    browser,
  }) => {
    const { coordenador: page, em } = await projetoComCoordenador(browser);
    await page.goto(em("configuracoes/equipes"));
    await criarEquipePelaTela(page, "Instalações", ["ELE"]);
    if (alvo === "existente") await criarEquipePelaTela(page, "Estrutura", ["EST"]);
    await page.getByRole("button", { name: alvo === "nova" ? "Nova equipe" : "Estrutura" }).click();
    const painel = page.getByRole("complementary", { name: alvo === "nova" ? "Nova equipe" : "Estrutura" });
    const hidro = painel.getByLabel("HID");
    const salvar = painel.getByRole("button", { name: alvo === "nova" ? "Criar equipe" : "Salvar" });
    await painel.getByLabel("Nome").fill("Prediais");
    await painel.getByLabel("PAI").check();
    await hidro.check();

    const outraAba = await page.context().newPage();
    await outraAba.goto(em("configuracoes/disciplinas"));
    await outraAba.getByRole("button", { name: "Hidrossanitário" }).click();
    await outraAba.getByRole("complementary").getByLabel("Equipe").selectOption({ label: "Instalações" });
    await outraAba.getByRole("button", { name: "Salvar" }).click();
    await expect(linha(outraAba, "Hidrossanitário")).toContainText("Instalações");

    await salvar.click();
    await expect(painel.getByRole("alert")).toContainText("já pertence à equipe Instalações");
    await expect(painel.locator("label").filter({ hasText: "Hidrossanitário" })).toContainText("da equipe Instalações");
    await expect(hidro).toBeChecked();
    await expect(hidro).toBeEnabled();

    await hidro.press("Space");
    await expect(hidro).not.toBeChecked();
    await expect(hidro).toBeDisabled();
    await expect(hidro).toBeFocused();
    await hidro.press("Space");
    await expect(hidro).not.toBeChecked();
    await expect(painel.getByLabel("Nome")).toHaveValue("Prediais");
    await expect(painel.getByLabel("PAI")).toBeChecked();

    await salvar.click();
    await expect(linha(page, "Prediais")).toContainText("PAI");
    await page.reload();
    await expect(linha(page, "Prediais")).toContainText("PAI");
    await expect(linha(page, "Prediais")).not.toContainText("HID");
    await expect(linha(page, "Instalações")).toContainText("HID");
  });
}

test("a equipe escolhida no cadastro e excluída por outra pessoa continua à vista, para ser trocada (C47)", async ({
  browser,
}) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/equipes"));
  await criarEquipePelaTela(page, "Instalações", ["ELE"]);
  await irParaAba(page, "Disciplinas");
  await page.getByRole("button", { name: "Cadastrar disciplinas" }).click();
  await preencher(page, 1, "DRE", "Drenagem");
  const equipe = linhaDoCadastro(page, 1).getByLabel("Equipe");
  await equipe.selectOption({ label: "Instalações" });

  const outraAba = await page.context().newPage();
  await outraAba.goto(em("configuracoes/equipes"));
  await outraAba.getByRole("button", { name: "Instalações" }).click();
  await outraAba.getByRole("button", { name: "Excluir equipe" }).click();
  await outraAba.getByRole("button", { name: "Excluir", exact: true }).click();
  await expect(linha(outraAba, "Instalações")).toHaveCount(0);

  const cadastrar = painelDeCadastro(page).getByRole("button", { name: "Cadastrar disciplina", exact: true });
  await cadastrar.click();
  await expect(painelDeCadastro(page).getByRole("alert")).toBeVisible();
  await expect(equipe.locator("option:checked")).toHaveText("Equipe excluída");
  await expect(linhaDoCadastro(page, 1).getByLabel("Nome")).toHaveValue("Drenagem");
  await equipe.selectOption({ label: "Sem equipe" });
  await cadastrar.click();
  await expect(linha(page, "Drenagem")).toContainText(AVISO);
});
