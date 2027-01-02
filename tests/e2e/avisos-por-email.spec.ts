import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { chamarAction } from "./apoio/action";
import { NO_COMPUTADOR } from "./apoio/aprovacoes";
import { dadosDeApontamento, sino } from "./apoio/avisos";
import { cadastrarPelaTela, criarSenhaPelaTela, emailNovo } from "./apoio/conta";
import { naAction } from "./apoio/envio";
import {
  abrirDaLista,
  convidarPelaTela,
  criarContaPeloLink,
  criarEquipePelaTela,
  outraPessoa,
  projetoComCoordenador,
} from "./apoio/projeto";
import { SEGREDO_FALSO_DA_ROTINA } from "./apoio/sentinelas";
import { irComTab } from "./apoio/teclado";
import { sobraNaLargura } from "./apoio/tela";

const MENSAGENS = ".local/e2e/emails";

const conta = (page: Page) => page.getByRole("button", { name: /^Conta/ });
const itemDoMenu = (page: Page) => page.getByRole("menuitem", { name: "Avisos por e-mail", exact: true });
const cartao = (page: Page) => page.getByRole("group", { name: "Avisos por e-mail", exact: true });
const opcao = (page: Page) => cartao(page).getByRole("checkbox", { name: "Receber o resumo diário dos avisos", exact: true });
const confirmacao = (page: Page, texto: string) =>
  page.getByRole("region", { name: /^Confirmações/ }).getByText(texto, { exact: true });

async function entrarComContaNova(page: Page) {
  const email = emailNovo();
  await cadastrarPelaTela(page, email);
  await criarSenhaPelaTela(page, email);
}

async function conferirChegada(page: Page) {
  await expect(page).toHaveURL("/perfil#avisos-por-email");
  await expect(opcao(page)).toBeInViewport();
}

async function escolherPeloMenu(page: Page, ligar: boolean) {
  await conta(page).click();
  await itemDoMenu(page).click();
  await conferirChegada(page);
  await opcao(page).setChecked(ligar);
  await expect(confirmacao(page, ligar ? "Resumo diário ligado" : "Resumo diário desligado")).toBeVisible();
}

async function escolherPeloTecladoNoMenu(page: Page) {
  await irComTab(page, conta(page));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Meus projetos" })).toBeFocused();
  for (const nome of ["Meu perfil e senha", "Avisos por e-mail"]) {
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("menuitem", { name: nome })).toBeFocused();
  }
  await page.keyboard.press("Enter");
  // O foco só se decide quando o menu termina de sair da tela.
  await expect(page.getByRole("menu")).toHaveCount(0);
  await conferirChegada(page);
}

test("o menu da conta leva à opção, e desligar vale ao recarregar e ao voltar para a tela", async ({ page }) => {
  await entrarComContaNova(page);
  await conta(page).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Meus projetos", "Meu perfil e senha", "Avisos por e-mail", "Sair"]);
  await page.keyboard.press("Escape");

  await escolherPeloMenu(page, false);
  await page.reload();
  await expect(opcao(page)).not.toBeChecked();

  await escolherPeloMenu(page, true);
  await page.getByRole("banner").getByRole("link", { name: "Meus projetos" }).click();
  await expect(page).toHaveURL("/projetos");
  await page.goBack();
  await expect(opcao(page)).toBeChecked();
});

test("só com o teclado, a pessoa chega à opção, desliga e continua nela", async ({ page }) => {
  await entrarComContaNova(page);
  await escolherPeloTecladoNoMenu(page);
  await expect(opcao(page)).toBeFocused();
  await expect(opcao(page)).not.toHaveCSS("box-shadow", "none");
  await page.keyboard.press("Space");
  await expect(confirmacao(page, "Resumo diário desligado")).toBeVisible();
  await expect(opcao(page)).toBeFocused();
  await page.reload();
  await expect(opcao(page)).not.toBeChecked();
});

test("de dentro de Meu perfil, o item também leva o foco à opção, quantas vezes for escolhido", async ({ page }) => {
  await entrarComContaNova(page);
  await page.goto("/perfil");
  for (let vez = 0; vez < 2; vez += 1) {
    await escolherPeloTecladoNoMenu(page);
    await expect(opcao(page)).toBeFocused();
  }
  await page.keyboard.press("Space");
  await expect(confirmacao(page, "Resumo diário desligado")).toBeVisible();
  await expect(opcao(page)).toBeFocused();

  // Fechar o menu sem escolher continua a devolver o foco a quem o abriu.
  await irComTab(page, conta(page));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(conta(page)).toBeFocused();
});

test("enquanto salva, a opção não muda de novo; na falha, volta ao que estava gravado e diz o motivo", async ({ page }) => {
  await entrarComContaNova(page);
  await page.goto("/perfil");

  let enviadas = 0;
  let falhar = () => {};
  const solta = new Promise<void>((resolver) => (falhar = resolver));
  await page.route(
    "**/perfil",
    naAction("resumoPorEmail", async (rota) => {
      enviadas += 1;
      await solta;
      await rota.abort();
    }),
  );
  await opcao(page).uncheck();
  await expect(opcao(page)).toBeDisabled();
  await opcao(page).click({ force: true });
  await expect(opcao(page)).not.toBeChecked();
  falhar();

  const erro = cartao(page).getByRole("alert");
  await expect(erro).toHaveText("Não foi possível salvar. Confira a sua conexão e tente de novo.");
  await expect(opcao(page)).toBeChecked();
  await expect(opcao(page)).toHaveAccessibleDescription(/^Não foi possível salvar\./);
  expect(enviadas).toBe(1);
  await page.unroute("**/perfil");

  await opcao(page).uncheck();
  await expect(confirmacao(page, "Resumo diário desligado")).toBeVisible();
  await expect(erro).toHaveCount(0);
  await page.reload();
  await expect(opcao(page)).not.toBeChecked();
});

test("em 360 px, a opção cabe na tela e tem folga para o toque", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await entrarComContaNova(page);
  await conta(page).click();
  // O menu abre com um efeito de zoom: antes do fim dele, o item mede menos.
  await expect.poll(async () => (await itemDoMenu(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await itemDoMenu(page).click();
  await conferirChegada(page);
  expect(await sobraNaLargura(page)).toBe(0);
  const rotulo = cartao(page).locator("label");
  expect((await rotulo.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await rotulo.click();
  await expect(opcao(page)).not.toBeChecked();
});

async function mensagensPara(email: string): Promise<string[]> {
  const nomes = (await readdir(MENSAGENS).catch(() => [])).sort();
  const textos = await Promise.all(nomes.map((nome) => readFile(join(MENSAGENS, nome), "utf8")));
  return textos.filter((texto) => texto.startsWith(`Para: ${email}\n`));
}

async function rodarRotina(request: APIRequestContext) {
  const resposta = await request.get("/api/rotina-diaria", {
    headers: { Authorization: `Bearer ${SEGREDO_FALSO_DA_ROTINA}` },
  });
  expect(resposta.status()).toBe(200);
}

test("a rotina seguinte não escreve a quem desligou, só a quem deixou ligado (C47)", async ({ browser, request }) => {
  test.slow();
  const { id: projetoId, nome, codigo, coordenador, em } = await projetoComCoordenador(browser);
  await coordenador.setViewportSize(NO_COMPUTADOR);
  await coordenador.goto(em("configuracoes/equipes"));
  await criarEquipePelaTela(coordenador, "Projetos", ["Arquitetura"]);

  const entrarNaEquipe = async (chamada: string) => {
    const email = emailNovo();
    await coordenador.goto(em("configuracoes/membros"));
    const link = await convidarPelaTela(coordenador, { email, papel: "Projetista", equipe: "Projetos" });
    const page = await outraPessoa(browser);
    await criarContaPeloLink(page, link!, chamada);
    await abrirDaLista(page, nome);
    return { page, email };
  };
  const desligou = await entrarNaEquipe("Pedro Projetista");
  const deixouLigado = await entrarNaEquipe("Bia Projetista");
  // Antes do aviso: outro teste pode rodar a rotina a qualquer momento.
  await escolherPeloMenu(desligou.page, false);

  // Bia é a autora e Pedro o responsável: o comentário da coordenadora avisa os dois.
  const titulo = `Conferir o shaft ${codigo}`;
  const dados = await dadosDeApontamento(coordenador, em);
  const criado = await chamarAction(deixouLigado.page, "criarApontamentoAction", { projetoId, ...dados, titulo });
  const apontamentoId = /"apontamentoId":"([\w-]+)"/.exec(criado)![1];
  const comentado = await chamarAction(coordenador, "comentarApontamentoAction", { projetoId, apontamentoId, texto: "Conferir" });
  expect(comentado).toContain('"ok":true');

  const comOAviso = async (email: string) => (await mensagensPara(email)).filter((texto) => texto.includes(titulo));
  // A rotina tem um limite de mensagens por execução, e os outros testes também deixam avisos para ela enviar.
  const rodarAteChegarA = (email: string) =>
    expect
      .poll(
        async () => {
          await rodarRotina(request);
          return comOAviso(email);
        },
        { message: `resumo para ${email}`, timeout: 30_000 },
      )
      .toHaveLength(1);

  const antes = await mensagensPara(desligou.email);
  await rodarAteChegarA(deixouLigado.email);
  await rodarRotina(request);
  expect(await mensagensPara(desligou.email)).toEqual(antes);
  expect(await comOAviso(desligou.email)).toEqual([]);

  // No CDE, nada mudou para ele. Ligar de novo prova que só a opção segurava o e-mail.
  await desligou.page.goto(em("avisos"));
  await expect(sino(desligou.page)).toHaveAccessibleName(/^Avisos, \d+ não lidos?$/);
  await expect(desligou.page.getByRole("main").getByText(titulo).first()).toBeVisible();
  await escolherPeloMenu(desligou.page, true);
  await rodarAteChegarA(desligou.email);
});
