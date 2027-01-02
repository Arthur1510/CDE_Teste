import { expect, test } from "@playwright/test";
import { cadastrarPelaTela, criarSenhaPelaTela, emailNovo, entrarPelaTela, SENHA } from "./apoio/conta";
import {
  abrirDaLista,
  convidarPelaTela,
  criarContaPeloLink,
  criarEquipePelaTela,
  entrarComo,
  itensDoMenu,
  linha,
  linkMostrado,
  outraPessoa,
  preencherProjeto,
  projetoComCoordenador,
  projetoNaLista,
  projetoNovo,
  PROJETO_SEMEADO,
} from "./apoio/projeto";

test("o administrador cria o projeto e convida; o coordenador cria a conta pelo link e chega ao projeto (C42)", async ({
  page,
  browser,
}) => {
  await entrarComo(page, "Administrador geral");
  const { nome, codigo } = projetoNovo();
  await preencherProjeto(page, { nome, codigo, email: emailNovo() });

  const link = await linkMostrado(page);
  expect(link).toMatch(new RegExp(`^${new URL(page.url()).origin}/convite/[\\w-]{43}$`));
  const token = link.split("/").at(-1)!;
  const guardado = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href]));
  expect(guardado + JSON.stringify(await page.context().cookies())).not.toContain(token);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copiar link" }).click();
  await expect(page.getByText("Link copiado")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);

  await page.getByRole("button", { name: "Fechar" }).click();
  await expect(page.getByRole("button", { name: "Novo projeto" })).toBeFocused();
  await page.reload();
  await expect(projetoNaLista(page, nome)).toContainText("Não é membro");
  expect(await page.content()).not.toContain(token);

  const coordenador = await outraPessoa(browser);
  await criarContaPeloLink(coordenador, link, "Carla Coordenadora");
  await expect(projetoNaLista(coordenador, nome)).toContainText("Coordenador");
  await abrirDaLista(coordenador, nome);
  await expect(coordenador.getByRole("heading", { name: "Documentos" })).toBeVisible();
  await expect(coordenador.getByRole("button", { name: /^Conta/ })).toContainText("Carla CoordenadoraCoordenador");
});

test("o administrador que se indica coordenador entra no projeto na hora, sem link", async ({ page }) => {
  await entrarComo(page, "Administrador geral");
  const { nome, codigo } = projetoNovo();
  await preencherProjeto(page, { nome, codigo, email: "admin@teste.local" });
  await expect(projetoNaLista(page, nome)).toContainText("Coordenador");
  await expect(page.getByLabel("Link do convite")).toHaveCount(0);
});

test("equipe, convite e cadastro: a pessoa encontra o projeto com papel e equipe corretos (C43)", async ({ browser }) => {
  const { coordenador, nome, em } = await projetoComCoordenador(browser);
  await coordenador.goto(em("configuracoes/equipes"));
  await expect(coordenador.getByText("Ainda não há equipes")).toBeVisible();
  await criarEquipePelaTela(coordenador, "Estrutura", ["EST", "FUN"]);
  await expect(linha(coordenador, "Estrutura")).toContainText("EST, FUN");

  await coordenador.getByRole("link", { name: "Membros" }).click();
  const email = emailNovo();
  expect(await convidarPelaTela(coordenador, { email, papel: "Projetista", equipe: "Estrutura" })).toContain("/convite/");
  await expect(linha(coordenador, email)).toContainText("Convite pendente");

  const projetista = await outraPessoa(browser);
  await cadastrarPelaTela(projetista, email);
  await criarSenhaPelaTela(projetista, email);
  await expect(projetoNaLista(projetista, nome)).toContainText("Projetista · Estrutura");

  await coordenador.reload();
  await expect(linha(coordenador, email)).toContainText("Estrutura");
  await expect(linha(coordenador, email)).not.toContainText("Convite pendente");
});

test("a mesma pessoa vê o menu de cada projeto ao alternar entre eles (C48)", async ({ page, browser }) => {
  const admin = await outraPessoa(browser);
  await entrarComo(admin, "Administrador geral");
  const { nome, codigo } = projetoNovo();
  await preencherProjeto(admin, { nome, codigo, email: "projetista.pai@teste.local" });
  await expect(projetoNaLista(admin, nome)).toBeVisible();

  await entrarComo(page, "Projetista · Paisagismo");
  for (const [projeto, papel, menu] of [
    [nome, "Coordenador", ["Documentos", "Aprovações", "Apontamentos", "Auditoria", "Configurações"]],
    [PROJETO_SEMEADO, "Projetista", ["Documentos", /^Apontamentos\d*$/]],
    [nome, "Coordenador", ["Documentos", "Aprovações", "Apontamentos", "Auditoria", "Configurações"]],
  ] as const) {
    await page.getByRole("link", { name: projeto }).click();
    await expect(page.getByRole("heading", { name: "Documentos" })).toBeVisible();
    await expect(page.getByRole("banner")).toContainText(projeto);
    await expect(page.getByRole("button", { name: /^Conta/ })).toContainText(papel);
    await expect(itensDoMenu(page)).toHaveText([...menu]);
    await page.getByRole("banner").getByRole("link", { name: projeto }).click();
    await expect(page).toHaveURL("/projetos");
  }
});

test("conta sem projetos é orientada a pedir um convite, e só o administrador vê Novo projeto (C49)", async ({ page }) => {
  const email = emailNovo();
  await cadastrarPelaTela(page, email);
  await criarSenhaPelaTela(page, email);
  await expect(page.getByText("Você ainda não participa de nenhum projeto")).toBeVisible();
  await expect(page.getByText("Peça à coordenação do projeto um convite para")).toContainText(email);
  await expect(page.getByRole("button", { name: "Novo projeto" })).toHaveCount(0);

  for (const [usuario, vezes] of [
    ["Coordenador", 0],
    ["Projetista · Estrutura", 0],
    ["Administrador geral", 1],
  ] as const) {
    await page.context().clearCookies();
    await entrarComo(page, usuario);
    await expect(projetoNaLista(page, PROJETO_SEMEADO)).toBeVisible();
    await expect(page.getByRole("button", { name: "Novo projeto" })).toHaveCount(vezes);
  }
});

test("Meu perfil muda o nome mostrado e troca a senha", async ({ page }) => {
  const email = emailNovo();
  await cadastrarPelaTela(page, email);
  await criarSenhaPelaTela(page, email);
  await page.getByRole("button", { name: /^Conta/ }).click();
  await page.getByRole("menuitem", { name: "Meu perfil e senha" }).click();

  await page.getByLabel("Nome").fill("Ana Souza");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("button", { name: /^Conta/ })).toContainText("Ana Souza");

  const novaSenha = "outra senha bem longa";
  await page.getByLabel("Senha atual").fill("não é esta");
  await page.getByLabel("Nova senha").fill(novaSenha);
  await page.getByRole("button", { name: "Trocar a senha" }).click();
  await expect(page.getByLabel("Senha atual")).toHaveAccessibleDescription("A senha atual está incorreta.");
  await page.getByLabel("Senha atual").fill(SENHA);
  await page.getByLabel("Nova senha").fill(novaSenha);
  await page.getByRole("button", { name: "Trocar a senha" }).click();
  await expect(page.getByText("Senha trocada")).toBeVisible();
  await expect(page.getByLabel("Nova senha")).toHaveValue("");

  await page.context().clearCookies();
  await page.goto("/entrar");
  await entrarPelaTela(page, email, novaSenha);
  await expect(page).toHaveURL("/projetos");
});

test("depois de sair, voltar no navegador não mostra a tela anterior", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  await abrirDaLista(page, PROJETO_SEMEADO);
  await page.getByRole("button", { name: /^Conta/ }).click();
  await page.getByRole("menuitem", { name: "Sair" }).click();
  await expect(page).toHaveURL("/entrar");
  await page.goBack();
  await expect(page).toHaveURL(/\/entrar/);
  await expect(page.getByText(PROJETO_SEMEADO)).toHaveCount(0);
});

test.describe("erros (C51)", () => {
  test("o código repetido é apontado no campo, e o resto do formulário permanece", async ({ page }) => {
    await entrarComo(page, "Administrador geral");
    const email = emailNovo();
    await preencherProjeto(page, { nome: "Obra repetida", codigo: "RIA", email });
    await expect(page.getByLabel("Código")).toHaveAccessibleDescription(/Já existe um projeto com este código/);
    await expect(page.getByLabel("Código")).toBeFocused();
    await expect(page.getByLabel("Nome")).toHaveValue("Obra repetida");
    await expect(page.getByLabel("Código")).toHaveValue("RIA");
    await expect(page.getByLabel("E-mail do coordenador")).toHaveValue(email);
  });

  test("se o servidor cair no meio, o aviso fica no formulário, e tentar de novo funciona", async ({ page }) => {
    await entrarComo(page, "Administrador geral");
    const { nome, codigo } = projetoNovo();
    const email = emailNovo();
    await page.route("/projetos", (rota) =>
      rota.request().method() === "POST" ? rota.fulfill({ status: 500, body: "falha" }) : rota.continue(),
    );
    await preencherProjeto(page, { nome, codigo, email });
    const painel = page.getByRole("complementary", { name: "Novo projeto" });
    await expect(painel.getByRole("alert")).toContainText("Não foi possível concluir");
    await expect(painel.getByRole("alert")).toBeFocused();
    await expect(page.getByLabel("Nome")).toHaveValue(nome);
    await expect(page.getByLabel("Código")).toHaveValue(codigo);
    await expect(page.getByLabel("E-mail do coordenador")).toHaveValue(email);

    await page.unroute("/projetos");
    await page.getByRole("button", { name: "Criar projeto" }).click();
    await expect(page.getByLabel("Link do convite")).toBeVisible();
  });
});
