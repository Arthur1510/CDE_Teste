import { expect, type Browser, type Locator, type Page, type Route } from "@playwright/test";
import { emailNovo } from "./conta";
import { arquivo, enviarTudo, escolher, situacao, type ArquivoDeTeste } from "./envio";
import {
  abrirDaLista,
  convidarPelaTela,
  criarContaPeloLink,
  criarEquipePelaTela,
  itensDoMenu,
  linha,
  outraPessoa,
  projetoComCoordenador,
  projetoComProjetista,
} from "./projeto";

export const NO_COMPUTADOR = { width: 1440, height: 900 };

export const botao = (dentro: Page | Locator, nome: string) => dentro.getByRole("button", { name: nome, exact: true });
export const fila = (page: Page) => page.getByRole("table", { name: /^(Pedidos|Compartilhadas)$/ });
export const itensDaFila = (page: Page) => fila(page).getByRole("row").filter({ has: page.getByRole("cell") });
export const itemDaFila = (page: Page, texto: string) => itensDaFila(page).filter({ hasText: texto });
/** Pelo título dela, como "Planta F001, R00". */
export const mesa = (page: Page, titulo: string | RegExp) => page.getByRole("region", { name: titulo });
export const abaDaFila = (page: Page, nome: RegExp) =>
  page.getByRole("navigation", { name: "Aprovações" }).getByRole("link", { name: nome });
export const dialogo = (page: Page, nome: string) => page.getByRole("alertdialog", { name: nome });
export const caixa = (page: Page, codigo: string) => page.getByRole("checkbox", { name: new RegExp(`^Selecionar ${codigo} `) });
export const itemAprovacoes = (page: Page) => itensDoMenu(page).filter({ hasText: "Aprovações" });

/** O número do menu e o da aba, que contam a mesma coisa, e as linhas da fila. */
export async function conferirPedidos(page: Page, total: number) {
  await expect(itemAprovacoes(page)).toHaveAccessibleName(total === 0 ? "Aprovações" : `Aprovações, ${total} para decidir`);
  await expect(itemAprovacoes(page).locator("strong")).toHaveText(total === 0 ? [] : [String(total)]);
  await expect(abaDaFila(page, /^Pedidos/)).toHaveText(`Pedidos (${total})`);
  await expect(itensDaFila(page)).toHaveCount(total);
}

/** Na tela Enviar, com a opção de pedir, que vem marcada. Um lote por chamada. */
export async function enviarEPedir(page: Page, enviar: string, arquivos: readonly (string | ArquivoDeTeste)[], oQueMudou?: string) {
  await page.goto(enviar);
  await escolher(page, ...arquivos.map((um) => (typeof um === "string" ? arquivo(um) : um)));
  if (oQueMudou) {
    await page.getByLabel("O que mudou na linha 1").fill(oQueMudou);
    await page.keyboard.press("Enter");
  }
  await enviarTudo(page, arquivos.length);
  await expect(situacao(page, 1)).toContainText("Aprovação pedida");
}

type Projeto = Awaited<ReturnType<typeof projetoComProjetista>>;

export async function convidar(
  browser: Browser,
  { coordenador, em, nome }: Pick<Projeto, "coordenador" | "em" | "nome">,
  { chamada, papel, equipe }: { chamada: string; papel: string; equipe?: string },
): Promise<Page> {
  const [page] = await convidarVarios(browser, { coordenador, em, nome }, [{ chamada, papel, equipe }]);
  return page;
}

/** Gera todos os convites em uma única visita a Membros e cria as contas em paralelo. */
export async function convidarVarios(
  browser: Browser,
  { coordenador, em, nome }: Pick<Projeto, "coordenador" | "em" | "nome">,
  pessoas: readonly { chamada: string; papel: string; equipe?: string }[],
): Promise<Page[]> {
  await coordenador.goto(em("configuracoes/membros"));
  const links: { link: string; chamada: string }[] = [];
  for (const { chamada, papel, equipe } of pessoas) {
    const link = await convidarPelaTela(coordenador, { email: emailNovo(), papel, equipe });
    links.push({ link: link!, chamada });
  }
  return Promise.all(
    links.map(async ({ link, chamada }) => {
      const page = await outraPessoa(browser);
      await page.setViewportSize(NO_COMPUTADOR);
      await criarContaPeloLink(page, link, chamada);
      await abrirDaLista(page, nome);
      return page;
    }),
  );
}

/** `projetoComProjetista` e, em outra equipe, a do Hidrossanitário, a Estela. */
export async function projetoComVizinha(browser: Browser) {
  const projeto = await projetoComCoordenador(browser);
  await projeto.coordenador.setViewportSize(NO_COMPUTADOR);
  await projeto.coordenador.goto(projeto.em("configuracoes/equipes"));
  await criarEquipePelaTela(projeto.coordenador, "Projetos", ["Arquitetura", "Estrutura"]);
  await criarEquipePelaTela(projeto.coordenador, "Vizinhos", ["Hidrossanitário"]);
  const [projetista, vizinha] = await convidarVarios(browser, projeto, [
    { chamada: "Pedro Projetista", papel: "Projetista", equipe: "Projetos" },
    { chamada: "Estela Vizinha", papel: "Projetista", equipe: "Vizinhos" },
  ]);
  return {
    ...projeto,
    projetista,
    vizinha,
    prancha: (folha: string) => `${projeto.codigo}-ARQ-EX-PL-${folha}`,
    daVizinha: (folha: string) => `${projeto.codigo}-HID-EX-PL-${folha}`,
  };
}

/** Quem enviou como projetista passa a decidir sobre o que é seu. */
export async function tornarCoordenador({ coordenador, em }: Pick<Projeto, "coordenador" | "em">, nome: string) {
  await coordenador.goto(em("configuracoes/membros"));
  await linha(coordenador, nome).getByRole("button", { name: nome }).click();
  await coordenador.getByLabel("Papel").selectOption({ label: "Coordenador" });
  await coordenador.getByRole("button", { name: "Salvar" }).click();
  await expect(linha(coordenador, nome)).toContainText("Coordenador");
}

/** O servidor manda primeiro a moldura e o esqueleto. Aqui a resposta para nesse ponto. */
export async function abrirSoComOEsqueleto(page: Page, endereco: string) {
  await page.route(endereco, async (rota) => {
    const resposta = await rota.fetch();
    const html = await resposta.text();
    const fim = html.indexOf('<div hidden id="S:');
    expect(fim).toBeGreaterThan(0);
    await rota.fulfill({ response: resposta, body: html.slice(0, fim) });
  });
  await page.goto(endereco, { waitUntil: "commit" });
  // Antes do estilo, o esqueleto já está na página, mas em outro lugar.
  await page.waitForFunction(() => {
    const estilos = [...document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]")];
    return estilos.length > 0 && estilos.every(({ sheet }) => sheet);
  });
}

/** A conexão cai no meio da resposta, depois da moldura e antes da lista. A busca antecipada do Next não traz a lista. */
const cairAntesDe = (trecho: string) => async (rota: Route) => {
  if (rota.request().headers()["next-router-prefetch"]) return rota.fallback();
  const resposta = await rota.fetch();
  const corpo = await resposta.text();
  const lista = corpo.indexOf(trecho);
  expect(lista).toBeGreaterThan(0);
  await rota.fulfill({ response: resposta, body: corpo.slice(0, corpo.lastIndexOf("\n", lista) + 1) });
};
export const cairNaAbaPublicar = async (page: Page) => page.route(/aba=publicar/, cairAntesDe('"lista":"PUBLICACAO'));
export const cairEmTodosOsAvisos = async (page: Page) => page.route(/filtro=todos/, cairAntesDe('"temNaoLidos":'));

export async function abrirItem(page: Page, codigo: string) {
  await itemDaFila(page, codigo).getByRole("link").click();
}
