import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { chamarAction } from "./action";
import { botao, projetoComVizinha } from "./aprovacoes";

export const sino = (page: Page) => page.getByRole("banner").getByRole("link", { name: /^Avisos/ });

const opcaoDe = async (campo: Locator, texto: RegExp) =>
  (await campo.locator("option").filter({ hasText: texto }).first().getAttribute("value"))!;

/** O que o formulário de novo apontamento ofereceria, para criar vários sem preenchê-lo a cada vez. */
export async function dadosDeApontamento(page: Page, em: (caminho: string) => string) {
  await page.goto(em("apontamentos"));
  await botao(page, "Novo apontamento").first().click();
  const painel = page.getByRole("complementary", { name: "Novo apontamento" });
  return {
    disciplinaId: await opcaoDe(painel.getByLabel("Disciplina", { exact: true }), /^ARQ/),
    responsavelId: await opcaoDe(painel.getByLabel("Responsável"), /^Pedro Projetista/),
    pavimento: "Térreo",
    prazo: "2027-12-15",
    visibilidade: "TODAS_EQUIPES",
  };
}

/** Para o projetista: um aviso por apontamento comentado, do "Item 1" em diante, e o de que todos lhe foram atribuídos. */
export async function projetoComComentarios(browser: Browser, quantos: number) {
  const projeto = await projetoComVizinha(browser);
  const { id: projetoId, coordenador, em } = projeto;
  const dados = await dadosDeApontamento(coordenador, em);
  for (let numero = 1; numero <= quantos; numero += 1) {
    const criado = await chamarAction(coordenador, "criarApontamentoAction", { projetoId, ...dados, titulo: `Item ${numero}` });
    const apontamentoId = /"apontamentoId":"([\w-]+)"/.exec(criado)![1];
    const comentado = await chamarAction(coordenador, "comentarApontamentoAction", { projetoId, apontamentoId, texto: "Conferir" });
    expect(comentado).toContain('"ok":true');
  }
  return projeto;
}

/**
 * O servidor continua contando; só o número que ele manda à moldura é trocado, para não gravar cem avisos. Quem o mostra
 * é o componente real, no lugar dele. Vale nas próximas páginas abertas por um link.
 */
export const contarMaisDe99 = (page: Page) =>
  page.route(/\/p\/[\w-]+\/(documentos|avisos)/, async (rota) => {
    if (rota.request().headers()["next-router-prefetch"]) return rota.fallback();
    const resposta = await rota.fetch();
    const corpo = await resposta.text();
    await rota.fulfill({ response: resposta, body: corpo.replace(/"avisosNaoLidos":\d+/g, '"avisosNaoLidos":120') });
  });
