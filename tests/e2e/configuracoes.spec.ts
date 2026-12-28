import { expect, test } from "@playwright/test";
import { emailNovo } from "./apoio/conta";
import {
  abrirDaLista,
  convidarPelaTela,
  criarContaPeloLink,
  criarEquipePelaTela,
  entrarComo,
  linha,
  linkMostrado,
  outraPessoa,
  projetoComCoordenador,
  projetoNaLista,
  PROJETO_SEMEADO,
} from "./apoio/projeto";

test("o papel do único coordenador aparece desabilitado, com o motivo (C47)", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  await page.goto(`/p/${id}/configuracoes/membros`);
  await page.getByRole("button", { name: "Rafael Coordenador", exact: true }).click();

  const motivo = "O projeto precisa de ao menos um coordenador. Promova outra pessoa antes.";
  const papel = page.getByLabel("Papel");
  await expect(papel).toBeDisabled();
  await expect(papel).toHaveAccessibleDescription(motivo);
  await expect(page.getByRole("complementary").getByText(motivo).last()).toBeVisible();
  const sair = page.getByRole("button", { name: "Sair do projeto" });
  await expect(sair).toBeDisabled();
  await expect(sair).toHaveAccessibleDescription(motivo);

  await page.getByRole("button", { name: "Lia Leitora" }).click();
  await expect(page.getByLabel("Papel")).toBeEnabled();
});

test("gerar um novo link avisa que o anterior deixa de valer, e só o novo vale; cancelar encerra os dois", async ({
  browser,
}) => {
  const { coordenador, em } = await projetoComCoordenador(browser);
  await coordenador.goto(em("configuracoes/membros"));
  const email = emailNovo();
  const primeiro = await convidarPelaTela(coordenador, { email, papel: "Obra" });

  await coordenador.getByRole("button", { name: email }).click();
  await expect(coordenador.getByLabel("Link do convite")).toHaveCount(0);
  await coordenador.getByRole("button", { name: "Gerar novo link" }).click();
  const confirmacao = coordenador.getByRole("region", { name: "Gerar um novo link?" });
  await expect(confirmacao).toContainText("O link anterior deixa de valer.");
  await confirmacao.getByRole("button", { name: "Gerar link" }).click();
  const segundo = await linkMostrado(coordenador);
  expect(segundo).not.toBe(primeiro);

  const visita = await outraPessoa(browser);
  expect((await visita.goto(primeiro!))?.status()).toBe(404);
  expect((await visita.goto(segundo))?.status()).toBe(200);

  await coordenador.getByRole("button", { name: "Cancelar convite" }).click();
  const cancelamento = coordenador.getByRole("region", { name: "Cancelar este convite?" });
  await cancelamento.getByRole("button", { name: "Cancelar convite" }).click();
  await expect(linha(coordenador, email)).toHaveCount(0);
  expect((await visita.goto(segundo))?.status()).toBe(404);
});

test("equipes: editar, erro no campo certo e excluir só quando vazia (C51)", async ({ browser }) => {
  const { coordenador, em } = await projetoComCoordenador(browser);
  await coordenador.goto(em("configuracoes/equipes"));

  await coordenador.getByRole("button", { name: "Nova equipe" }).click();
  await coordenador.getByLabel("Nome").fill("Estrutura");
  await coordenador.getByRole("button", { name: "Criar equipe" }).click();
  await expect(coordenador.getByRole("group", { name: "Disciplinas" })).toHaveAccessibleDescription(
    /Escolha ao menos uma disciplina\./,
  );
  await expect(coordenador.getByLabel("Nome")).toHaveValue("Estrutura");
  await coordenador.getByRole("button", { name: "Fechar" }).click();
  await criarEquipePelaTela(coordenador, "Estrutura", ["EST"]);
  await criarEquipePelaTela(coordenador, "Elétrica", ["ELE"]);

  await coordenador.getByRole("button", { name: "Elétrica" }).click();
  await expect(coordenador.getByLabel("EST")).toBeDisabled();
  await expect(coordenador.getByText("da equipe Estrutura")).toBeVisible();
  await coordenador.getByLabel("PAI").check();
  await coordenador.getByLabel("Nome").fill("Estrutura");
  await coordenador.getByRole("button", { name: "Salvar" }).click();
  await expect(coordenador.getByLabel("Nome")).toHaveAccessibleDescription(/./);
  await expect(coordenador.getByLabel("PAI")).toBeChecked();
  await coordenador.getByLabel("Nome").fill("Elétrica e jardim");
  await coordenador.getByRole("button", { name: "Salvar" }).click();
  await expect(linha(coordenador, "Elétrica e jardim")).toContainText("ELE, PAI");

  await coordenador.getByRole("link", { name: "Membros" }).click();
  await convidarPelaTela(coordenador, { email: emailNovo(), papel: "Projetista", equipe: "Estrutura" });
  await coordenador.getByRole("link", { name: "Equipes" }).click();
  await coordenador.getByRole("button", { name: "Estrutura" }).click();
  await expect(coordenador.getByRole("button", { name: "Excluir equipe" })).toBeDisabled();
  await expect(coordenador.getByText("Cancele os convites pendentes da equipe antes de excluir.")).toBeVisible();

  await coordenador.getByRole("button", { name: "Elétrica e jardim" }).click();
  await coordenador.getByRole("button", { name: "Excluir equipe" }).click();
  await coordenador.getByRole("button", { name: "Voltar" }).click();
  await expect(coordenador.getByRole("button", { name: "Excluir equipe" })).toBeFocused();
  await coordenador.getByRole("button", { name: "Excluir equipe" }).click();
  await coordenador.getByRole("button", { name: "Excluir", exact: true }).click();
  await expect(linha(coordenador, "Elétrica e jardim")).toHaveCount(0);
});

test("quem deixa de coordenar ou sai do projeto é levado a uma tela que ainda é sua", async ({ browser }) => {
  const { coordenador, nome, em } = await projetoComCoordenador(browser);
  await coordenador.goto(em("configuracoes/membros"));
  const link = await convidarPelaTela(coordenador, { email: emailNovo(), papel: "Coordenador" });
  const bruno = await outraPessoa(browser);
  await criarContaPeloLink(bruno, link!, "Bruno");

  await coordenador.reload();
  await coordenador.getByRole("button", { name: "Carla Coordenadora", exact: true }).click();
  await coordenador.getByLabel("Papel").selectOption({ label: "Leitor" });
  await coordenador.getByRole("button", { name: "Salvar" }).click();
  await expect(coordenador).toHaveURL(em("documentos"));
  await expect(coordenador.getByRole("button", { name: /^Conta/ })).toContainText("Leitor");

  await bruno.goto(em("configuracoes/membros"));
  await bruno.getByRole("button", { name: "Carla Coordenadora", exact: true }).click();
  await bruno.getByLabel("Papel").selectOption({ label: "Coordenador" });
  await bruno.getByRole("button", { name: "Salvar" }).click();
  await expect(linha(bruno, "Carla Coordenadora").getByRole("cell").nth(1)).toHaveText("Papel: Coordenador");
  await bruno.getByRole("button", { name: "Bruno", exact: true }).click();
  await bruno.getByRole("button", { name: "Sair do projeto" }).click();
  await bruno.getByRole("region", { name: "Sair deste projeto?" }).getByRole("button", { name: "Sair" }).click();
  await expect(bruno).toHaveURL("/projetos");
  await expect(projetoNaLista(bruno, nome)).toHaveCount(0);
});

test("o nome do projeto muda para todos, e o código não é editável", async ({ browser }) => {
  const { coordenador, codigo, em } = await projetoComCoordenador(browser);
  await coordenador.goto(em("configuracoes/projeto"));
  await expect(coordenador.getByLabel("Código")).not.toBeEditable();
  await coordenador.getByLabel("Nome").fill(`Torre ${codigo}`);
  await coordenador.getByRole("button", { name: "Salvar" }).click();
  await expect(coordenador.getByRole("banner")).toContainText(`Torre ${codigo}`);
});

test("Permissões mostra os quatro papéis, só para consulta", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  await page.goto(`/p/${id}/configuracoes/permissoes`);
  await expect(page.getByRole("columnheader")).toHaveText(["Permissão", "Coordenador", "Projetista", "Obra", "Leitor"]);
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
});
