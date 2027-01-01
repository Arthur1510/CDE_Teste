import { randomBytes } from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type BrowserContextOptions, type Page, type TestInfo } from "@playwright/test";
import { SENHA_DE_TESTE } from "@/infra/local/usuarios-de-teste";
import { emailNovo, entrarPelaTela, SENHA } from "./conta";
import { DECIDIDOS } from "./decididos";

/** O que `npm run db:semear` cria. Os testes só o consultam; quem altera algo parte de um projeto próprio. */
export const PROJETO_SEMEADO = "Residencial Ipê Amarelo";

export async function entrarComo(page: Page, usuarioDeTeste: string) {
  await page.goto("/entrar");
  await page.getByLabel(usuarioDeTeste, { exact: true }).check();
  await page.getByRole("button", { name: "Entrar como usuário de teste" }).click();
  await expect(page).toHaveURL("/projetos");
}

/** Cartões para quem participa dos projetos; linhas para quem administra todos. */
export const projetoNaLista = (page: Page, nome: string) =>
  page.getByRole("row").or(page.getByRole("listitem")).filter({ hasText: nome });
export const linha = (page: Page, texto: string) => page.getByRole("row").filter({ hasText: texto });

export async function abrirDaLista(page: Page, nome: string): Promise<string> {
  await page.goto("/projetos");
  await page.getByRole("link", { name: nome }).click();
  await expect(page).toHaveURL(/\/p\/[\w-]+\/(documentos|configuracoes\/projeto)$/);
  return /\/p\/([\w-]+)\//.exec(page.url())![1];
}

export const itensDoMenu = (page: Page) =>
  page.getByRole("navigation", { name: "Navegação do projeto" }).getByRole("link");

/** Espera a troca: até lá, as linhas da aba anterior ainda estão na tela. */
export async function irParaAba(page: Page, aba: string) {
  const link = page.getByRole("navigation", { name: "Configurações" }).getByRole("link", { name: aba, exact: true });
  await link.click();
  await expect(link).toHaveAttribute("aria-current", "page");
}

const sessoes: { doTeste: TestInfo | null; abertas: BrowserContext[] } = { doTeste: null, abertas: [] };

/**
 * Um navegador sem relação com os outros. O Playwright não fecha os criados à mão, e centenas deles travam o CI:
 * os de um teste se fecham quando o seguinte abre o primeiro.
 */
export async function outraPessoa(browser: Browser, opcoes?: BrowserContextOptions): Promise<Page> {
  const anteriores = sessoes.doTeste === test.info() ? [] : sessoes.abertas.splice(0);
  sessoes.doTeste = test.info();
  await Promise.all(anteriores.map((sessao) => sessao.close()));
  const sessao = await browser.newContext(opcoes);
  sessoes.abertas.push(sessao);
  return sessao.newPage();
}

export async function preencherProjeto(page: Page, dados: { nome: string; codigo: string; email: string }) {
  await page.getByRole("button", { name: "Novo projeto" }).click();
  await page.getByLabel("Nome").fill(dados.nome);
  await page.getByLabel("Código").fill(dados.codigo);
  await page.getByLabel("E-mail do coordenador").fill(dados.email);
  await page.getByRole("button", { name: "Criar projeto" }).click();
}

export function projetoNovo() {
  const codigo = randomBytes(3).toString("hex").toUpperCase();
  return { codigo, nome: `Obra ${codigo}` };
}

export const linkMostrado = (page: Page) => page.getByLabel("Link do convite").inputValue();

export async function criarContaPeloLink(page: Page, link: string, nome: string) {
  await page.goto(link);
  await page.getByLabel("Nome").fill(nome);
  await page.getByLabel("Crie uma senha").fill(SENHA);
  await page.getByRole("button", { name: "Criar conta e entrar no projeto" }).click();
  await expect(page).toHaveURL("/projetos");
}

let sessaoDoAdmin: Promise<BrowserContextOptions["storageState"]> | null = null;

/** Reaproveita o login do administrador geral no mesmo worker, evitando repetir scrypt + /entrar a cada projeto. */
function obterSessaoDoAdmin(browser: Browser) {
  return (sessaoDoAdmin ??= (async () => {
    const contexto = await browser.newContext();
    try {
      const page = await contexto.newPage();
      await entrarComo(page, "Administrador geral");
      return await contexto.storageState();
    } finally {
      await contexto.close();
    }
  })());
}

/** Projeto próprio do teste, com a sessão do coordenador, que acabou de criar a conta pelo link. */
export async function projetoComCoordenador(browser: Browser) {
  const admin = await outraPessoa(browser, { storageState: await obterSessaoDoAdmin(browser) });
  await admin.goto("/projetos");
  const { nome, codigo } = projetoNovo();
  await preencherProjeto(admin, { nome, codigo, email: emailNovo() });
  const coordenador = await outraPessoa(browser);
  await criarContaPeloLink(coordenador, await linkMostrado(admin), "Carla Coordenadora");
  const id = await abrirDaLista(coordenador, nome);
  return { id, nome, codigo, admin, coordenador, em: (tela: string) => `/p/${id}/${tela}` };
}

export async function criarEquipePelaTela(page: Page, nome: string, disciplinas: string[]) {
  await page.getByRole("button", { name: "Nova equipe" }).click();
  const painel = page.getByRole("complementary", { name: "Nova equipe" });
  await painel.getByLabel("Nome").fill(nome);
  for (const disciplina of disciplinas) await painel.getByLabel(disciplina).check();
  await painel.getByRole("button", { name: "Criar equipe" }).click();
  await expect(linha(page, nome)).toBeVisible();
}

/** Em Membros. Devolve o link, ou nulo se a pessoa entrou na hora. */
export async function convidarPelaTela(
  page: Page,
  { email, papel, equipe }: { email: string; papel: string; equipe?: string },
): Promise<string | null> {
  await page.getByRole("button", { name: "Convidar", exact: true }).click();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Papel").selectOption({ label: papel });
  if (equipe) await page.getByLabel("Equipe").selectOption({ label: equipe });
  await page.getByRole("button", { name: "Criar convite" }).click();
  await expect(page.getByRole("heading", { name: "Convite criado" })).toBeVisible();
  const link = (await page.getByLabel("Link do convite").count()) > 0 ? await linkMostrado(page) : null;
  await page.getByRole("button", { name: "Fechar" }).click();
  return link;
}

export async function abrirDecididos(browser: Browser, quem: "projetista" | "coordenadora" | "outraEquipe") {
  const page = await outraPessoa(browser);
  await page.goto("/entrar");
  await entrarPelaTela(page, DECIDIDOS[quem].email, SENHA_DE_TESTE);
  await expect(page).toHaveURL("/projetos");
  const id = await abrirDaLista(page, DECIDIDOS.nome);
  return { page, em: (tela: string) => `/p/${id}/${tela}` };
}

/** Projeto próprio do teste, com um projetista da Arquitetura e da Estrutura, na sessão dele. */
export async function projetoComProjetista(browser: Browser) {
  const projeto = await projetoComCoordenador(browser);
  const { coordenador, nome, em } = projeto;
  await coordenador.goto(em("configuracoes/equipes"));
  await criarEquipePelaTela(coordenador, "Projetos", ["Arquitetura", "Estrutura"]);
  await coordenador.goto(em("configuracoes/membros"));
  const link = await convidarPelaTela(coordenador, { email: emailNovo(), papel: "Projetista", equipe: "Projetos" });
  const projetista = await outraPessoa(browser);
  await criarContaPeloLink(projetista, link!, "Pedro Projetista");
  await abrirDaLista(projetista, nome);
  return { ...projeto, projetista };
}
