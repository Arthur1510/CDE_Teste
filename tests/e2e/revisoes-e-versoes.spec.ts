import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { chamarAction } from "./apoio/action";
import { emailNovo } from "./apoio/conta";
import { idDoDocumento, linhaDoDocumento, linhasDaLista } from "./apoio/documentos";
import { abrirEnvio, arquivo, campoDaLinha, enviarTudo, escolher, linhaDoLote, resumo, situacao } from "./apoio/envio";
import { lateral, pdf, trocaDeRevisao } from "./apoio/pagina-do-documento";
import {
  abrirDaLista,
  convidarPelaTela,
  criarContaPeloLink,
  criarEquipePelaTela,
  entrarComo,
  outraPessoa,
  PROJETO_SEMEADO,
  projetoComProjetista,
} from "./apoio/projeto";
import { mandar, painelDoDocumento } from "./apoio/revisoes";
import { acionarPeloTeclado, escolherPeloTeclado, escreverPeloTeclado, irComTab } from "./apoio/teclado";
import { sobraNaLargura } from "./apoio/tela";

const NO_COMPUTADOR = { width: 1440, height: 900 };
test.use({ viewport: NO_COMPUTADOR });

const botao = (dentro: Page | Locator, nome: string) => dentro.getByRole("button", { name: nome, exact: true });
const oQueMudou = (page: Page, numero: number) => page.getByLabel(`O que mudou na linha ${numero}`);
const escolhida = (page: Page, numero: number) => campoDaLinha(page, "Revisão", numero).locator("option:checked");
const linhaDe = (dentro: Locator, rxx: string) =>
  dentro.locator("li").filter({ has: dentro.page().getByRole("link", { name: `Abrir a ${rxx}`, exact: true }) });

async function projetoLargo(browser: Browser) {
  const projeto = await projetoComProjetista(browser);
  for (const page of [projeto.projetista, projeto.coordenador]) await page.setViewportSize(NO_COMPUTADOR);
  return { ...projeto, prancha: (folha: string) => `${projeto.codigo}-ARQ-EX-PL-${folha}` };
}

async function abrirRevisoes(page: Page, documentos: string, codigo: string) {
  await page.goto(documentos);
  await linhaDoDocumento(page, codigo).getByRole("link").click();
  const painel = painelDoDocumento(page, /F\d+$/.exec(codigo)![0].replace("F", "Planta F"));
  await painel.getByRole("tab", { name: "Revisões" }).click();
  return painel;
}

async function baixado(page: Page, acionar: () => Promise<unknown>) {
  const espera = page.waitForEvent("download");
  await acionar();
  const download = await espera;
  return { nome: download.suggestedFilename(), texto: await readFile(await download.path(), "utf8") };
}

test("quem envia escolhe entre nova versão e revisão nova, com o efeito à vista, e a escolha vale no envio (C21, C22, C30)", async ({ browser }) => {
  const { projetista: page, prancha, em } = await projetoLargo(browser);
  const [f1, f2, f3] = ["F001", "F002", "F003"].map(prancha);
  await abrirEnvio(page);
  await escolher(page, arquivo(`${f1}-R00.pdf`), arquivo(`${f1}-R00.dwg`), arquivo(`${f2}-R00.pdf`), arquivo(`${f2}-R00.dwg`));
  await expect(situacao(page, 1)).toHaveText(/ProntoPrimeiro envio$/);
  await expect(oQueMudou(page, 1)).toHaveCount(0);
  await enviarTudo(page, 4);

  await page.reload();
  await escolher(
    page,
    arquivo(`${f1}-R00.pdf`),
    arquivo(`${f2}-R01.pdf`),
    arquivo(`${f2}-R01.dwg`),
    arquivo(`${f3}-R00.pdf`),
  );
  await expect(resumo(page)).toHaveText("4 prontos");
  // Já na que o nome do arquivo indica.
  await expect(escolhida(page, 1)).toHaveText("R00, nova versão (v2)");
  await expect(situacao(page, 1)).toHaveText(/ProntoA v1 continua guardada na R00$/);
  await expect(escolhida(page, 2)).toHaveText("R01, revisão nova");
  await expect(situacao(page, 2)).toHaveText(/ProntoA R00 vai para Arquivado$/);
  await expect(campoDaLinha(page, "Revisão", 4)).toHaveCount(0);
  await expect(situacao(page, 4)).toHaveText(/ProntoPrimeiro envio$/);
  await expect(oQueMudou(page, 4)).toHaveCount(0);

  // Trocar em um troca no outro do mesmo documento, e só nele.
  await campoDaLinha(page, "Revisão", 2).selectOption("R00");
  await expect(escolhida(page, 3)).toHaveText("R00, nova versão (v2)");
  await expect(linhaDoLote(page, 3)).toContainText(`Vai como ${f2}-R00.dwg`);
  await expect(situacao(page, 3)).toContainText("A v1 continua guardada na R00");
  await campoDaLinha(page, "Revisão", 3).selectOption("R01");
  await expect(escolhida(page, 2)).toHaveText("R01, revisão nova");
  await expect(escolhida(page, 1)).toHaveText("R00, nova versão (v2)");

  // O texto vale para os que estão vazios, sem apagar o que a pessoa escreveu em outro.
  await oQueMudou(page, 2).fill("Selo e cotas");
  await oQueMudou(page, 2).press("Enter");
  await expect(oQueMudou(page, 3)).toHaveValue("Selo e cotas");
  await expect(oQueMudou(page, 1)).toHaveValue("");
  await oQueMudou(page, 3).fill("Só o carimbo");
  await oQueMudou(page, 3).press("Enter");
  await oQueMudou(page, 2).fill("Selo, cotas e eixos");
  await oQueMudou(page, 2).press("Enter");
  await expect(oQueMudou(page, 3)).toHaveValue("Só o carimbo");
  await oQueMudou(page, 1).fill("x".repeat(201));
  await oQueMudou(page, 1).press("Enter");
  await expect(oQueMudou(page, 1)).toHaveAccessibleDescription(/200/);
  await expect(situacao(page, 1)).toContainText("O que mudou");
  await oQueMudou(page, 1).fill("Porta do lavabo");
  await oQueMudou(page, 1).press("Enter");
  await expect(resumo(page)).toHaveText("4 prontos");
  await enviarTudo(page, 4);

  await page.goto(em("documentos"));
  await expect(linhaDoDocumento(page, f1).getByRole("cell", { name: "R00 v2" })).toBeVisible();
  await expect(linhaDoDocumento(page, f2).getByRole("cell", { name: "R01", exact: true })).toBeVisible();
  const doF1 = await abrirRevisoes(page, em("documentos"), f1);
  await botao(doF1, "2 versões da R00").click();
  await expect(doF1.getByRole("list", { name: "Versões da R00" }).getByRole("listitem")).toHaveText([
    /^v2.*atual.*Porta do lavabo$/,
    /^v1[^a-zA-Z]*$/,
  ]);
  const doF2 = await abrirRevisoes(page, em("documentos"), f2);
  await expect(linhaDe(doF2, "R01")).toContainText("Selo, cotas e eixos");
  await expect(linhaDe(doF2, "R01")).toContainText("Só o carimbo");
});

test("versões e arquivadas começam recolhidas, e cada linha baixa os seus arquivos por um só botão (C24, C25, C27)", async ({ browser }) => {
  test.slow();
  const { projetista: page, coordenador, prancha, em } = await projetoLargo(browser);
  const f1 = prancha("F001");
  const enviar = em("enviar");
  await mandar(page, enviar, [arquivo(`${f1}-R00.pdf`, "R00 v1"), arquivo(`${f1}-R00.dwg`, "DWG da R00")]);
  await mandar(page, enviar, [arquivo(`${f1}-R00.pdf`, "R00 v2")], "Cota da escada");
  await mandar(page, enviar, [arquivo(`${f1}-R01.pdf`, "R01 v1")]);

  const painel = await abrirRevisoes(page, em("documentos"), f1);
  const arquivadas = botao(painel, "Arquivadas (1)");
  await expect(arquivadas).toHaveAttribute("aria-expanded", "false");
  await expect(linhaDe(painel, "R00")).toBeHidden();
  await expect(linhaDe(painel, "R01").getByRole("button", { name: /^Baixar/ })).toHaveCount(1);
  expect(await baixado(page, () => botao(painel, "Baixar PDF da R01").click())).toEqual({ nome: `${f1}-R01.pdf`, texto: "R01 v1" });

  await arquivadas.click();
  await expect(arquivadas).toHaveAttribute("aria-expanded", "true");
  const versoes = botao(painel, "2 versões da R00");
  await expect(versoes).toHaveAttribute("aria-expanded", "false");
  await expect(linhaDe(painel, "R00").getByRole("button", { name: /^Baixar/ })).toHaveCount(1);
  // Pelo botão, e não por haver um menu à vista: o anterior ainda pode estar na animação de fechar.
  const abrirMenu = async (nome: string) => {
    await botao(painel, nome).click();
    await expect(botao(painel, nome)).toHaveAttribute("aria-expanded", "true");
  };
  const pelo = async (nome: string, formato: string) => {
    await abrirMenu(nome);
    return baixado(page, () => page.getByRole("menuitem", { name: `Baixar ${formato}` }).click());
  };
  // A atual herda o DWG da anterior.
  expect(await pelo("Baixar a R00", "PDF")).toEqual({ nome: `${f1}-R00.pdf`, texto: "R00 v2" });
  expect((await pelo("Baixar a R00", "DWG")).texto).toBe("DWG da R00");
  await versoes.click();
  expect((await pelo("Baixar a R00 v1", "PDF")).texto).toBe("R00 v1");

  // O Esc que fecha o menu não fecha o painel.
  await abrirMenu("Baixar a R00");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(botao(painel, "Baixar a R00")).toBeFocused();

  const daR01 = linhaDe(painel, "R01");
  await expect(daR01).toContainText("DWG: na R00");
  await daR01.getByRole("link", { name: "na R00" }).click();
  await expect(page).toHaveURL(/\?rev=R00$/);
  const naPagina = lateral(page);
  await expect(botao(naPagina, "Arquivadas (1)")).toHaveAttribute("aria-expanded", "true");
  await expect(linhaDe(naPagina, "R00")).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("main")).not.toContainText("que não é a atual");

  await botao(naPagina, "2 versões da R00").click();
  await naPagina.getByRole("link", { name: "Abrir a v1 da R00" }).click();
  await expect(page).toHaveURL(/\?rev=R00&versao=1$/);
  await expect(page).toHaveTitle(`${f1} R00 v1 · CDE`);
  await expect(page.getByRole("main")).toContainText("Você está vendo a v1 da R00, que não é a atual.");
  await expect(page.getByRole("button", { name: "Revisão R00, v1. Trocar" })).toHaveText("R00v1");
  await page.reload();
  // Ao abrir pelo endereço, a versão da tela já está à vista.
  await expect(naPagina.getByRole("listitem").filter({ hasText: /^v1/ })).toContainText("na tela");
  expect((await baixado(page, () => botao(page.getByRole("main"), "Baixar PDF").first().click())).texto).toBe("R00 v1");
  await page.getByRole("link", { name: "Abrir a v2", exact: true }).click();
  await expect(page).toHaveURL(/\?rev=R00$/);
  await expect(trocaDeRevisao(page)).toHaveText("R00");

  const documentoId = new URL(page.url()).pathname.split("/").at(-1)!;
  for (const consulta of ["rev=R00&versao=3", "rev=R00&versao=0", "rev=R00&versao=x", "rev=R01&versao=2"]) {
    expect((await page.request.get(em(`documentos/${documentoId}?${consulta}`))).status(), consulta).toBe(404);
  }

  // A abertura registrada é a do arquivo que está na tela.
  await mandar(page, enviar, [pdf(`${f1}-R01.pdf`)]);
  await coordenador.goto(em(`documentos/${documentoId}?rev=R01&versao=1`));
  await expect(coordenador.getByRole("region", { name: "Prancha" }).getByRole("alert")).toBeVisible();
  await coordenador.reload();
  await lateral(coordenador).getByRole("tab", { name: "Histórico" }).click();
  await expect(lateral(coordenador).getByRole("list", { name: "Aberturas e downloads" })).toContainText(
    "Carla Coordenadora abriu o PDF da R01 v1",
  );
});

test("só com o teclado, o projetista escolhe a revisão ao enviar e depois retoma a R00 pelo painel (C22, C23)", async ({ browser }) => {
  test.slow();
  const { projetista: page, coordenador, prancha, em } = await projetoLargo(browser);
  const f1 = prancha("F001");
  await mandar(page, em("enviar"), [arquivo(`${f1}-R00.pdf`)]);
  await page.goto(em("enviar"));
  await escolher(page, arquivo(`${f1}-R00.pdf`), arquivo(`${f1}-R00.dwg`));
  await expect(resumo(page)).toHaveText("2 prontos");
  await escolherPeloTeclado(page, campoDaLinha(page, "Revisão", 1), "R01");
  await expect(escolhida(page, 2)).toHaveText("R01, revisão nova");
  await expect(campoDaLinha(page, "Revisão", 1)).toBeFocused();
  await escreverPeloTeclado(page, oQueMudou(page, 1), "Selo novo");
  await page.keyboard.press("Enter");
  await expect(oQueMudou(page, 2)).toHaveValue("Selo novo");
  await enviarTudo(page, 2);

  await page.goto(em("documentos"));
  await acionarPeloTeclado(page, linhaDoDocumento(page, f1).getByRole("link"));
  const painel = painelDoDocumento(page, "Planta F001");
  await irComTab(page, painel.getByRole("tab", { name: "Detalhes" }));
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await acionarPeloTeclado(page, botao(painel, "Arquivadas (1)"));
  const mais = botao(painel, "Mais ações da R00");
  const pedirRetomada = async () => {
    await acionarPeloTeclado(page, mais);
    await expect(page.getByRole("menuitem", { name: "Retomar esta revisão" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(painel.getByRole("heading", { name: "Retomar a R00?" })).toBeFocused();
  };
  await pedirRetomada();
  await expect(painel).toContainText("A R01 vai para Arquivado");
  await acionarPeloTeclado(page, botao(painel, "Voltar"));
  await expect(mais).toBeFocused();

  await pedirRetomada();
  const motivo = painel.getByLabel("Motivo (opcional)");
  await escreverPeloTeclado(page, motivo, "x".repeat(201));
  await page.keyboard.press("Enter");
  await expect(motivo).toBeFocused();
  await expect(motivo).toHaveAccessibleDescription(/201/);
  await escreverPeloTeclado(page, motivo, "A R01 não foi aprovada");
  await acionarPeloTeclado(page, botao(painel, "Retomar a R00"));

  await expect(page.getByText("R00 retomada", { exact: true })).toBeVisible();
  await expect(painel.getByRole("link", { name: "Abrir a R00", exact: true })).toBeFocused();
  await expect(painel.getByRole("heading", { name: "Retomar a R00?" })).toHaveCount(0);
  await expect(linhaDe(painel, "R00")).toContainText("WIP");
  await expect(linhaDe(painel, "R01")).toContainText("Arquivado");
  await expect(botao(painel, "Mais ações da R01")).toBeVisible();
  await expect(linhaDoDocumento(page, f1)).toContainText("R00");
  await expect(linhaDoDocumento(page, f1)).not.toContainText("R01");

  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Planta F001" })).toBeVisible();
  await irComTab(page, page.getByRole("tab", { name: "Revisões (2)" }));
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  const fatos = lateral(page).getByRole("list", { name: "Envios e mudanças de pasta" }).getByRole("listitem");
  await expect(fatos.first()).toContainText("Pedro Projetista arquivou a R01 e retomou a R00");
  await expect(fatos.first()).toContainText("Motivo: A R01 não foi aprovada");
  await expect(fatos.filter({ hasText: "enviou a R01 e arquivou a R00" })).toHaveCount(1);
  await expect(fatos.filter({ hasText: "O que mudou: Selo novo" })).toHaveCount(2);

  // A coordenação vê as duas, sem a ação.
  const daCoordenacao = await abrirRevisoes(coordenador, em("documentos"), f1);
  await botao(daCoordenacao, "Arquivadas (1)").click();
  await expect(linhaDe(daCoordenacao, "R01")).toContainText("Selo novo");
  await expect(daCoordenacao.getByRole("button", { name: /^Mais ações/ })).toHaveCount(0);
});

test("a coordenação vê versões e arquivadas; a outra equipe e o leitor não recebem nenhum sinal delas (C18, C26)", async ({ browser }) => {
  test.slow();
  const { projetista, coordenador, prancha, em, nome, id: projetoId } = await projetoLargo(browser);
  const f1 = prancha("F001");
  await mandar(projetista, em("enviar"), [arquivo(`${f1}-R00.pdf`)]);
  await mandar(projetista, em("enviar"), [arquivo(`${f1}-R00.pdf`)], "Cota reservada");
  await mandar(projetista, em("enviar"), [arquivo(`${f1}-R01.pdf`)], "Selo reservado");
  await mandar(projetista, em("enviar"), [arquivo(`${f1}-R01.pdf`)], "Eixo reservado");

  const painel = await abrirRevisoes(coordenador, em("documentos"), f1);
  await botao(painel, "2 versões da R01").click();
  await expect(painel).toContainText("Eixo reservado");
  await botao(painel, "Arquivadas (1)").click();
  await expect(linhaDe(painel, "R00")).toContainText("Arquivado");
  await expect(painel.getByRole("button", { name: /^Mais ações/ })).toHaveCount(0);
  await coordenador.goto(em("documentos"));
  await expect(linhasDaLista(coordenador)).toHaveCount(1);
  const documentoId = await idDoDocumento(coordenador, f1);

  // Uma pessoa de outra equipe, com o WIP liberado: vê a R01, e nada diz que ela tem versões ou que houve uma R00.
  await coordenador.goto(em("configuracoes/equipes"));
  await criarEquipePelaTela(coordenador, "Instalações", ["Hidrossanitário"]);
  await coordenador.goto(em("configuracoes/membros"));
  const entrar = async (pessoa: string, papel: string, equipe?: string) => {
    const link = await convidarPelaTela(coordenador, { email: emailNovo(), papel, equipe });
    const page = await outraPessoa(browser);
    await criarContaPeloLink(page, link!, pessoa);
    await abrirDaLista(page, nome);
    return page;
  };
  const instalador = await entrar("Ivo Instalador", "Projetista", "Instalações");
  const leitor = await entrar("Lia Leitora", "Leitor");
  await coordenador.goto(em("documentos"));
  await coordenador.getByRole("navigation", { name: "Pastas" }).filter({ visible: true }).getByRole("link", { name: /^Arquitetura/ }).first().click();
  await expect(coordenador).toHaveURL(/disciplina=/);
  await botao(coordenador, "Acesso à pasta").click();
  await coordenador.getByLabel("Equipe ou pessoa").selectOption({ label: "Instalações" });
  await coordenador.getByRole("checkbox", { name: "Em elaboração (WIP)" }).check();
  await botao(coordenador, "Liberar acesso").click();
  await expect(coordenador.getByText("Acesso liberado")).toBeVisible();

  const recebidos = async (page: Page, endereco: string) => [
    await (await page.request.get(endereco)).text(),
    await (await page.request.get(endereco, { headers: { RSC: "1" } })).text(),
  ];
  const enderecos = [
    em("documentos"),
    em(`documentos?doc=${documentoId}`),
    em(`documentos/${documentoId}`),
    em(`documentos/${documentoId}?aba=historico`),
    em(`documentos/${documentoId}/fases`),
  ];
  const SINAIS = /reservad[oa]|versoes|versaoAnterior|"versao\\?":\\?"v|oQueMudou|soNaAnterior|"nota\\?"|retomar|Arquivadas|\bv[12]\b/;
  const daCoordenacao = (await Promise.all(enderecos.map((endereco) => recebidos(coordenador, endereco)))).flat();
  // O exame reconhece o que procura.
  expect(daCoordenacao.filter((texto) => SINAIS.test(texto)).length).toBeGreaterThanOrEqual(8);
  for (const endereco of enderecos) {
    for (const recebido of await recebidos(instalador, endereco)) {
      expect(recebido, endereco).toContain("F001");
      expect(SINAIS.exec(recebido)?.[0], endereco).toBeUndefined();
      if (endereco.endsWith("/fases")) continue;
      expect(recebido, endereco).not.toContain("R00");
    }
  }
  const inexistente = await instalador.request.get(em(`documentos/${documentoId}?rev=R77`));
  expect(inexistente.status()).toBe(404);
  for (const consulta of ["rev=R00", "rev=R01&versao=1", "rev=R01&versao=2"]) {
    expect((await instalador.request.get(em(`documentos/${documentoId}?${consulta}`))).status(), consulta).toBe(404);
  }
  for (const endereco of enderecos.slice(0, 2)) {
    for (const recebido of await recebidos(leitor, endereco)) expect(recebido).not.toMatch(/PL-F001|reservad[oa]|Arquivadas/);
  }
  expect((await leitor.request.get(em(`documentos/${documentoId}`))).status()).toBe(404);
  const negada = await chamarAction(instalador, "retomarRevisao", { projetoId, documentoId, revisaoId: "x" });
  expect(negada).toContain("NAO_ENCONTRADO");
});

test("a arquivada e as versões do projeto semeado não chegam à outra equipe (C18, C26)", async ({ page }) => {
  await entrarComo(page, "Projetista · Estrutura");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  await expect(linhasDaLista(page).first()).toBeVisible();
  const documentoId = await idDoDocumento(page, "RIA-ARQ-EX-PL-F001");
  for (const endereco of [`/p/${id}/documentos?doc=${documentoId}`, `/p/${id}/documentos/${documentoId}?aba=historico`]) {
    for (const cabecalhos of [undefined, { RSC: "1" }]) {
      const recebido = await (await page.request.get(endereco, { headers: cabecalhos })).text();
      expect(recebido).toContain("Planta baixa do térreo");
      expect(/versaoAnterior|versoes|oQueMudou|soNaAnterior|retomar|Arquivadas|rev=R0[02]/.exec(recebido)?.[0], endereco).toBeUndefined();
    }
  }
});

test("em 360 px, enviar, versões, arquivadas e retomar cabem na tela, com folga de toque", async ({ browser }) => {
  test.slow();
  const { projetista: page, prancha, em } = await projetoLargo(browser);
  const f1 = prancha("F001");
  await mandar(page, em("enviar"), [arquivo(`${f1}-R00.pdf`), arquivo(`${f1}-R00.dwg`)]);
  await mandar(page, em("enviar"), [arquivo(`${f1}-R00.pdf`)], "Cota da escada corrigida depois da reunião com a estrutura");
  await page.setViewportSize({ width: 360, height: 640 });

  const folgas = async (dentro: Locator) => {
    expect(await sobraNaLargura(page)).toBe(0);
    for (const alvo of await dentro.locator("a:visible, button:visible, select:visible, input:visible:not([type=file])").all()) {
      const { width, height, x } = (await alvo.boundingBox())!;
      const nome = await alvo.evaluate((elemento) => elemento.outerHTML.slice(0, 160));
      expect(Math.min(width, height), nome).toBeGreaterThanOrEqual(44);
      expect(x + width, nome).toBeLessThanOrEqual(360);
    }
  };
  await page.goto(em("enviar"));
  await escolher(page, arquivo(`${f1}-R01.pdf`), arquivo(`${f1}-R01.dwg`));
  await expect(resumo(page)).toHaveText("2 prontos");
  // Em cartões, a tabela não tem a linha dos títulos.
  const [primeira, segunda] = [0, 1];
  await folgas(linhaDoLote(page, primeira));
  await campoDaLinha(page, "Revisão", 1).selectOption("R00");
  await expect(situacao(page, primeira)).toContainText("A v2 continua guardada na R00");
  await campoDaLinha(page, "Revisão", 1).selectOption("R01");
  await expect(situacao(page, segunda)).toContainText("A R00 vai para Arquivado");
  await enviarTudo(page, 2);

  const painel = await abrirRevisoes(page, em("documentos"), f1);
  await botao(painel, "Arquivadas (1)").click();
  await botao(painel, "2 versões da R00").click();
  await folgas(painel.getByRole("tabpanel"));
  await botao(painel, "Mais ações da R00").click();
  await page.getByRole("menuitem", { name: "Retomar esta revisão" }).click();
  await expect(painel.getByRole("heading", { name: "Retomar a R00?" })).toBeFocused();
  await expect(painel.getByRole("heading", { name: "Retomar a R00?" })).toBeInViewport({ ratio: 1 });
  await folgas(painel.getByRole("tabpanel"));
  await botao(painel, "Retomar a R00").click();
  await expect(painel.getByRole("link", { name: "Abrir a R00", exact: true })).toBeFocused();

  await botao(painel, "2 versões da R00").click();
  await painel.getByRole("link", { name: "Abrir a v1 da R00" }).click();
  await expect(page.getByText("Você está vendo a v1 da R00, que não é a atual.")).toBeVisible();
  await folgas(page.getByRole("main"));
});
