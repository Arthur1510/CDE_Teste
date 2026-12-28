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
