import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { cadastrarPelaTela, criarSenhaPelaTela, emailNovo } from "./apoio/conta";
import {
  abrirDaLista,
  convidarPelaTela,
  criarContaPeloLink,
  entrarComo,
  itensDoMenu,
  linha,
  outraPessoa,
  projetoComCoordenador,
  projetoNaLista,
  PROJETO_SEMEADO,
} from "./apoio/projeto";
import { conteudo } from "./apoio/tela";

const CONFIGURACOES = ["projeto", "equipes", "membros", "permissoes"].map((aba) => `configuracoes/${aba}`);

/** O que não pode aparecer em uma resposta 404, nem no HTML nem nos dados que o acompanham. */
const SEGREDOS = [PROJETO_SEMEADO, "Rafael Coordenador", "coordenador@teste.local", "Lia Leitora", "Estrutura"];

async function idDoProjetoSemeado(page: Page): Promise<string> {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  await page.context().clearCookies();
  return id;
}

async function abrir(page: Page, endereco: string) {
  const resposta = await page.goto(endereco);
  const corpo = await resposta!.text();
  for (const segredo of SEGREDOS) expect(corpo, endereco).not.toContain(segredo);
  return { status: resposta!.status(), titulo: await page.title(), texto: await conteudo(page) };
}

/**
 * O que o aplicativo busca ao navegar por dentro. O Next.js responde 200 a estes pedidos também quando a tela é
 * "Não encontrado"; o que importa é nada os diferenciar dos de um projeto que não existe.
 */
async function dadosDaNavegacao(page: Page, projetoId: string, tela: string) {
  const resposta = await page.request.get(`/p/${projetoId}/${tela}`, { headers: { RSC: "1" } });
  const corpo = await resposta.text();
  expect(corpo).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
  // Fora o endereço pedido e o identificador que o Next.js sorteia a cada resposta, tudo tem de ser igual.
  const comparavel = corpo.replaceAll(projetoId, "ID").replace(/"[\w-]{21}[vm]"/g, '"SORTEADO"');
  // A ordem das partes depende de qual ficou pronta antes.
  return { status: resposta.status(), partes: comparavel.split("\n").sort() };
}

/** Todos recebem a tela de um projeto que não existe, também na navegação pelo próprio aplicativo. */
async function conferirNaoEncontrado(page: Page, projetoId: string, telas: readonly string[]) {
  const inexistente = await abrir(page, `/p/${randomUUID()}/documentos`);
  expect(inexistente).toEqual({
    status: 404,
    titulo: "Não encontrado · CDE",
    texto: expect.stringContaining("Este endereço não existe ou você não tem acesso a ele."),
  });
  for (const tela of telas) {
    const endereco = `/p/${projetoId}/${tela}`;
    expect(await abrir(page, endereco), endereco).toEqual(inexistente);

    expect(await dadosDaNavegacao(page, projetoId, tela)).toEqual(await dadosDaNavegacao(page, randomUUID(), tela));
  }
}

for (const [papel, menu] of [
  // Com o número de pedidos à espera.
  ["Coordenador", ["Documentos", /^Aprovações\d+$/, /^Apontamentos\d*$/, "Auditoria", "Configurações"]],
  ["Projetista · Estrutura", ["Documentos", /^Apontamentos\d*$/]],
  ["Obra", ["Documentos"]],
  ["Leitor", ["Documentos"]],
] as const) {
  test(`${papel} vê só os seus itens de menu, e todos levam a telas que existem (C44)`, async ({ page }) => {
    await entrarComo(page, papel);
    await abrirDaLista(page, PROJETO_SEMEADO);
    await expect(itensDoMenu(page)).toHaveText([...menu]);
    await expect(page.locator(".lucide-lock, [aria-disabled=true]")).toHaveCount(0);

    const enderecos = await page.getByRole("link").evaluateAll((links) => links.map((a) => (a as HTMLAnchorElement).href));
    for (const endereco of enderecos) expect((await page.request.get(endereco)).status(), endereco).toBe(200);
  });
}

for (const papel of ["Projetista · Estrutura", "Obra", "Leitor"]) {
  test(`${papel} que digita o endereço de Configurações recebe 404 (C45)`, async ({ page }) => {
    const id = await idDoProjetoSemeado(page);
    await entrarComo(page, papel);
    await conferirNaoEncontrado(page, id, ["aprovacoes", "auditoria", ...CONFIGURACOES]);
  });
}

test("quem não é membro recebe 404 em qualquer tela do projeto (C45)", async ({ page }) => {
  const id = await idDoProjetoSemeado(page);
  const email = emailNovo();
  await cadastrarPelaTela(page, email);
  await criarSenhaPelaTela(page, email);
  await conferirNaoEncontrado(page, id, ["documentos", "aprovacoes", "auditoria", ...CONFIGURACOES]);
});

test("sem sessão, o endereço do projeto leva ao login e depois de volta a ele", async ({ page }) => {
  const id = await idDoProjetoSemeado(page);
  await page.goto(`/p/${id}/configuracoes/equipes`);
  await expect(page).toHaveURL(`/entrar?voltar=${encodeURIComponent(`/p/${id}/configuracoes/equipes`)}`);
  await page.getByLabel("Coordenador", { exact: true }).check();
  await page.getByRole("button", { name: "Entrar como usuário de teste" }).click();
  await expect(page).toHaveURL(`/p/${id}/configuracoes/equipes`);
});

test("o administrador que não é membro usa Projeto, Equipes e Membros e não tem Documentos (C46)", async ({ page }) => {
  await entrarComo(page, "Administrador geral");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  await expect(itensDoMenu(page)).toHaveText(["Configurações"]);
  const abas = page.getByRole("navigation", { name: "Configurações" }).getByRole("link");
  await expect(abas).toHaveText(["Projeto", "Equipes", "Membros"]);

  for (const [aba, esperado] of [
    ["projeto", page.getByLabel("Nome")],
    ["equipes", page.getByRole("button", { name: "Nova equipe" })],
    ["membros", page.getByRole("button", { name: "Convidar" })],
  ] as const) {
    expect((await page.goto(`/p/${id}/configuracoes/${aba}`))?.status()).toBe(200);
    await expect(esperado).toBeEnabled();
  }
  await conferirNaoEncontrado(page, id, ["documentos", "aprovacoes", "auditoria", "configuracoes/permissoes"]);
});

test("mudar o papel ou remover vale já na requisição seguinte da pessoa (C29)", async ({ browser }) => {
  const { id, nome, coordenador, em } = await projetoComCoordenador(browser);
  await coordenador.goto(em("configuracoes/membros"));
  const email = emailNovo();
  const link = await convidarPelaTela(coordenador, { email, papel: "Coordenador" });
  const bruno = await outraPessoa(browser);
  await criarContaPeloLink(bruno, link!, "Bruno");
  await abrirDaLista(bruno, nome);
  await expect(itensDoMenu(bruno)).toHaveText(["Documentos", "Aprovações", "Apontamentos", "Auditoria", "Configurações"]);

  await coordenador.reload();
  await coordenador.getByRole("button", { name: "Bruno" }).click();
  await coordenador.getByLabel("Papel").selectOption({ label: "Leitor" });
  await coordenador.getByRole("button", { name: "Salvar" }).click();
  await expect(linha(coordenador, "Bruno")).toContainText("Leitor");

  // Pelo próprio aplicativo, com a tela que ele já tinha aberta.
  await itensDoMenu(bruno).filter({ hasText: "Configurações" }).click();
  await expect(bruno.getByRole("heading", { name: "Não encontrado" })).toBeVisible();
  await bruno.goto(em("documentos"));
  await expect(itensDoMenu(bruno)).toHaveText(["Documentos"]);

  await coordenador.getByRole("button", { name: "Bruno" }).click();
  await coordenador.getByRole("button", { name: "Remover do projeto" }).click();
  await coordenador.getByRole("region", { name: "Remover Bruno?" }).getByRole("button", { name: "Remover" }).click();
  await expect(linha(coordenador, "Bruno")).toHaveCount(0);
  expect((await bruno.goto(`/p/${id}/documentos`))?.status()).toBe(404);
  await bruno.goto("/projetos");
  await expect(projetoNaLista(bruno, nome)).toHaveCount(0);
});
