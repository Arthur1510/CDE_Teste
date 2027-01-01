import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { DECIDIDOS } from "./apoio/decididos";
import { idDoDocumento, linhaDoDocumento, linhasDaLista } from "./apoio/documentos";
import {
  arquivo,
  campoDaLinha,
  enviarProntos,
  enviarTudo,
  escolher,
  linhaDoLote,
  naAction,
  observarTransferencias,
  opcaoDePedir,
  PENDENTES,
  resumo,
  situacao,
  tabela,
} from "./apoio/envio";
import { abrirPeloInspetor, lateral } from "./apoio/pagina-do-documento";
import { abrirDaLista, abrirDecididos, entrarComo, PROJETO_SEMEADO, projetoComProjetista } from "./apoio/projeto";
import { mandar, painelDoDocumento } from "./apoio/revisoes";
import { acionarPeloTeclado, escreverPeloTeclado } from "./apoio/teclado";
import { conferirFolgaDeToque, sobraNaLargura } from "./apoio/tela";

const NO_COMPUTADOR = { width: 1440, height: 900 };
test.use({ viewport: NO_COMPUTADOR });

const ESPERA = "Recebido. O pedido sai quando os outros arquivos desta prancha chegarem";
const QUEM_LERA = "Quem puder ver a revisão lerá este texto";
const ESPERANDO = /WIP\s*esperando decisão/;

const botao = (dentro: Page | Locator, nome: string) => dentro.getByRole("button", { name: nome, exact: true });
const doPedido = (dentro: Page | Locator) => dentro.getByRole("region", { name: "Pedido de aprovação" });
const oQueMudou = (page: Page, numero: number) => page.getByLabel(`O que mudou na linha ${numero}`);

async function projetoLargo(browser: Browser) {
  const projeto = await projetoComProjetista(browser);
  for (const page of [projeto.projetista, projeto.coordenador]) await page.setViewportSize(NO_COMPUTADOR);
  return { ...projeto, prancha: (folha: string) => `${projeto.codigo}-ARQ-EX-PL-${folha}` };
}

const tabelaCom = (page: Page, texto: string) => tabela(page).getByRole("row").filter({ hasText: texto });

/** Na tela Enviar, só o pedido de aprovação fala de um documento que já tem `id`. */
const DO_PEDIDO = '"documentoId"';

interface PedidoEnviado {
  readonly documentoId: string;
  readonly numero: number;
  readonly versao: number;
  readonly oQueMudou?: string;
}

function observarPedidos(page: Page): PedidoEnviado[] {
  const pedidos: PedidoEnviado[] = [];
  page.on("request", (requisicao) => {
    const corpo = requisicao.method() === "POST" ? requisicao.postData() : null;
    if (corpo?.includes(DO_PEDIDO)) pedidos.push(JSON.parse(corpo)[0]);
  });
  return pedidos;
}

/** O inspetor, pela lista. */
async function abrirNaLista(page: Page, documentos: string, codigo: string) {
  await page.goto(documentos);
  await linhaDoDocumento(page, codigo).getByRole("link").click();
  const painel = painelDoDocumento(page, codigo.replace(/^.*-F/, "Planta F"));
  await expect(painel.getByRole("tab", { name: "Detalhes" })).toBeVisible();
  return painel;
}

test("o pedido vem marcado e sai uma vez por documento, depois do último arquivo; desmarcado, fica só o WIP (C32)", async ({ browser }) => {
  const { projetista: page, prancha, em } = await projetoLargo(browser);
  const [f1, f2, f3] = ["F001", "F002", "F003"].map(prancha);
  const pedidos = observarPedidos(page);
  const segundo = Promise.withResolvers<void>();
  await observarTransferencias(page, (_, ordem) => (ordem === 2 ? segundo.promise : undefined));
  await page.goto(em("enviar"));
  await escolher(page, arquivo(`${f1}-R00.pdf`), arquivo(`${f1}-R00.dwg`));
  await expect(resumo(page)).toHaveText("2 prontos");
  await expect(opcaoDePedir(page)).toBeChecked();

  await enviarProntos(page).click();
  await expect(resumo(page)).toHaveText("1 em envio, 1 enviado, 1 pedido a fazer");
  await expect(tabelaCom(page, ESPERA)).toHaveCount(1);
  await expect(opcaoDePedir(page)).toBeDisabled();
  expect(pedidos).toEqual([]);

  segundo.resolve();
  await expect(resumo(page)).toHaveText("2 enviados");
  for (const numero of [1, 2]) await expect(situacao(page, numero)).toHaveText(/R00 v1.*Aprovação pedida$/);
  await expect(page.getByText("1 pedido de aprovação feito", { exact: true })).toBeVisible();
  expect(pedidos).toEqual([expect.objectContaining({ numero: 0, versao: 1 })]);

  // Outro documento, outro pedido.
  await escolher(page, arquivo(`${f2}-R00.pdf`));
  await enviarTudo(page, 3);
  await expect(situacao(page, 3)).toContainText("Aprovação pedida");
  expect(new Set(pedidos.map(({ documentoId }) => documentoId)).size).toBe(2);
  expect(pedidos).toHaveLength(2);

  await page.reload();
  await escolher(page, arquivo(`${f3}-R00.pdf`), arquivo(`${f3}-R00.dwg`));
  await expect(opcaoDePedir(page)).toBeChecked();
  await opcaoDePedir(page).uncheck();
  await enviarTudo(page, 2);
  for (const numero of [1, 2]) await expect(situacao(page, numero)).toHaveText(/R00 v1$/);
  expect(pedidos).toHaveLength(2);

  await page.goto(em("documentos"));
  await expect(linhasDaLista(page)).toHaveCount(3);
  for (const codigo of [f1, f2]) await expect(linhaDoDocumento(page, codigo)).toContainText(ESPERANDO);
  await expect(linhaDoDocumento(page, f1).getByRole("cell", { name: "PDF, DWG", exact: true })).toBeVisible();
  await expect(linhaDoDocumento(page, f3)).toContainText("WIP");
  await expect(linhaDoDocumento(page, f3)).not.toContainText("esperando decisão");
});

test("com um arquivo por chegar, o pedido espera; tentar de novo, corrigir ou tirar a linha o faz sair (C33)", async ({ browser }) => {
  test.slow();
  const { projetista: page, prancha, em } = await projetoLargo(browser);
  const [f1, f2, f3] = ["F001", "F002", "F003"].map(prancha);
  const pedidos = observarPedidos(page);
  const cairNaPrimeira = () => observarTransferencias(page, (rota, ordem) => (ordem === 1 ? rota.abort() : undefined));

  await cairNaPrimeira();
  await page.goto(em("enviar"));
  // A que não se consegue ler não é de prancha nenhuma, e não segura o pedido das outras.
  await escolher(page, arquivo(`${f1}-R00.pdf`), arquivo(`${f1}-R00.dwg`), arquivo("planta final.pdf"));
  await enviarProntos(page).click();
  await expect(resumo(page)).toHaveText("1 com problema, 1 não enviado, 1 enviado, 1 pedido a fazer");
  await expect(tabelaCom(page, ESPERA)).toHaveCount(1);
  expect(pedidos).toEqual([]);

  const perguntas: string[] = [];
  page.on("dialog", async (dialogo) => {
    perguntas.push(dialogo.message());
    await dialogo.dismiss();
  });
  await page.getByRole("navigation", { name: "Navegação do projeto" }).getByRole("link", { name: "Documentos" }).click();
  expect(perguntas).toEqual([
    "Há pedidos de aprovação por fazer. Se você sair, os arquivos recebidos ficam em WIP, sem pedido. Sair?",
  ]);
  await expect(page).toHaveURL(em("enviar"));

  await page.getByRole("button", { name: /^Tentar de novo, linha/ }).click();
  await expect(tabelaCom(page, "Aprovação pedida")).toHaveCount(2);
  await expect(resumo(page)).toHaveText("1 com problema, 2 enviados");
  expect(pedidos).toHaveLength(1);

  // Tirar a linha que caiu.
  await page.unroute(PENDENTES);
  await cairNaPrimeira();
  await page.reload();
  await escolher(page, arquivo(`${f2}-R00.pdf`), arquivo(`${f2}-R00.dwg`));
  await enviarProntos(page).click();
  await expect(tabelaCom(page, ESPERA)).toHaveCount(1);
  expect(pedidos).toHaveLength(1);
  await tabelaCom(page, "Não enviado").getByRole("button", { name: /^Remover linha/ }).click();
  await expect(resumo(page)).toHaveText("1 enviado");
  await expect(situacao(page, 1)).toContainText("Aprovação pedida");
  expect(pedidos).toHaveLength(2);

  // Corrigir a que está com problema.
  await page.unroute(PENDENTES);
  await page.reload();
  await escolher(page, arquivo(`${f3}-R00.pdf`), arquivo(`${f3}-R00.dwg`));
  const titulo = page.getByLabel("Título da linha 2, opcional");
  await titulo.fill("x".repeat(300));
  await titulo.press("Enter");
  await expect(resumo(page)).toHaveText("1 pronto, 1 com problema");
  await enviarProntos(page).click();
  await expect(situacao(page, 1)).toContainText(ESPERA);
  expect(pedidos).toHaveLength(2);
  await titulo.fill("Planta do térreo");
  await titulo.press("Enter");
  await enviarTudo(page, 2);
  await expect(tabelaCom(page, "Aprovação pedida")).toHaveCount(2);
  expect(pedidos).toHaveLength(3);

  await page.goto(em("documentos"));
  for (const codigo of [f1, f2, f3]) await expect(linhaDoDocumento(page, codigo)).toContainText(ESPERANDO);
  await expect(linhaDoDocumento(page, f3).getByRole("cell", { name: "PDF, DWG", exact: true })).toBeVisible();
});

test("se só o pedido falha, Pedir de novo resolve pelo teclado, sem reenviar nem pedir duas vezes (C33)", async ({ browser }) => {
  const { projetista: page, prancha, em } = await projetoLargo(browser);
  const f1 = prancha("F001");
  const pedidos = observarPedidos(page);
  const transferencias = await observarTransferencias(page, () => undefined);
  // Na primeira, o pedido não chega ao servidor; na segunda, chega, e é a resposta que se perde.
  await page.route(
    `**${em("enviar")}`,
    naAction(DO_PEDIDO, async (rota) => {
      if (pedidos.length > 2) return rota.fallback();
      if (pedidos.length === 2) await rota.fetch();
      await rota.abort();
    }),
  );
  await page.goto(em("enviar"));
  await escolher(page, arquivo(`${f1}-R00.pdf`));
  await enviarProntos(page).click();
  const deNovo = page.getByRole("button", { name: "Pedir de novo, linha 1" });
  await expect(situacao(page, 1)).toContainText("O pedido de aprovação não foi feito. Não foi possível falar com o servidor.");
  await expect(resumo(page)).toHaveText("1 enviado, 1 pedido não feito");
  for (const feitos of [2, 3]) {
    await acionarPeloTeclado(page, deNovo);
    await expect.poll(() => pedidos.length).toBe(feitos);
    // O botão some, e o foco fica na mesma célula.
    await expect(situacao(page, 1).locator(":focus")).toHaveCount(1);
    if (feitos === 2) await expect(deNovo).toBeVisible();
  }
  await expect(situacao(page, 1)).toHaveText(/R00 v1.*Aprovação pedida$/);
  await expect(resumo(page)).toHaveText("1 enviado");
  expect(transferencias()).toBe(1);

  const painel = await abrirNaLista(page, em("documentos"), f1);
  await expect(doPedido(painel)).toContainText("Esperando decisão");
  await painel.getByRole("link", { name: "Abrir", exact: true }).click();
  await lateral(page).getByRole("tab", { name: "Histórico" }).click();
  const fatos = lateral(page).getByRole("list", { name: "Envios e mudanças de pasta" }).getByRole("listitem");
  await expect(fatos).toHaveCount(2);
  await expect(fatos.first()).toContainText("Pedro Projetista pediu a aprovação da R00");
});

test("com a opção marcada, o texto é um só por documento e avisa quem lerá; a outra equipe só o lê depois da aprovação (C34)", async ({ browser }) => {
  test.slow();
  const { projetista: page, coordenador, prancha, em } = await projetoLargo(browser);
  const f1 = prancha("F001");
  await mandar(page, em("enviar"), [arquivo(`${f1}-R00.pdf`)]);
  const pedidos = observarPedidos(page);
  await page.goto(em("enviar"));
  await escolher(page, arquivo(`${f1}-R01.pdf`), arquivo(`${f1}-R01.dwg`));
  await expect(resumo(page)).toHaveText("2 prontos");
  for (const numero of [1, 2]) await expect(oQueMudou(page, numero)).toHaveAccessibleDescription(QUEM_LERA);
  await expect(linhaDoLote(page, 1)).toContainText(QUEM_LERA);
  await opcaoDePedir(page).uncheck();
  await expect(page.getByText(QUEM_LERA)).toHaveCount(0);
  await opcaoDePedir(page).check();

  const escrever = async (numero: number, texto: string) => {
    await oQueMudou(page, numero).fill(texto);
    await oQueMudou(page, numero).press("Enter");
    for (const linha of [1, 2]) await expect(oQueMudou(page, linha)).toHaveValue(texto);
  };
  await escrever(1, "Selo novo");
  await escrever(2, "Selo novo e cota do eixo B");
  await enviarTudo(page, 2);
  expect(pedidos).toEqual([expect.objectContaining({ numero: 1, versao: 1, oQueMudou: "Selo novo e cota do eixo B" })]);
  const daCoordenacao = await abrirNaLista(coordenador, em("documentos"), f1);
  await expect(doPedido(daCoordenacao)).toContainText("O que mudou: Selo novo e cota do eixo B");

  // Aprovada, a outra equipe lê o texto do pedido, e nada além dele. O pedido devolvido não dá sinal.
  const { aprovada, devolvida } = DECIDIDOS;
  const { page: vizinha, em: nosDecididos } = await abrirDecididos(browser, "outraEquipe");
  await vizinha.setViewportSize(NO_COMPUTADOR);
  await expect(linhasDaLista(vizinha)).toHaveCount(1);
  const documentoId = await idDoDocumento(vizinha, aprovada.codigo);
  const painel = await abrirNaLista(vizinha, nosDecididos("documentos"), aprovada.codigo);
  await expect(painel).toContainText(`O que mudou: ${aprovada.oQueMudou}`);
  await painel.getByRole("link", { name: "Abrir", exact: true }).click();
  await expect(lateral(vizinha)).toContainText(`O que mudou: ${aprovada.oQueMudou}`);
  for (const endereco of [`documentos?doc=${documentoId}`, `documentos/${documentoId}?aba=historico`]) {
    for (const headers of [undefined, { RSC: "1" }]) {
      const recebido = await (await vizinha.request.get(nosDecididos(endereco), { headers })).text();
      expect(recebido, endereco).toContain(aprovada.codigo);
      for (const oculto of [devolvida.codigo, "Falta a cota", "Devolvida", "DEVOLVID", "PENDENTE", "pediu", aprovada.anotacao]) {
        expect(recebido, endereco).not.toContain(oculto);
      }
    }
  }
  await vizinha.goto(nosDecididos("documentos?pedido=devolvido"));
  await expect(vizinha.getByText("Nenhum documento com este filtro")).toBeVisible();
});

test("pela página, só com o teclado, o projetista pede com texto, vê a espera e o envio bloqueado, e cancela (C35)", async ({ browser }) => {
  test.slow();
  const { projetista: page, coordenador, prancha, em } = await projetoLargo(browser);
  const f1 = prancha("F001");
  await mandar(page, em("enviar"), [arquivo(`${f1}-R00.pdf`)]);
  await page.goto(em("documentos"));
  await abrirPeloInspetor(page, f1, "Planta F001");
  const endereco = page.url();
  const pedir = botao(page, "Pedir aprovação").first();
  const enviar = botao(page, "Enviar arquivo");
  const formulario = page.getByRole("region", { name: "Pedir aprovação da R00" });

  await acionarPeloTeclado(page, pedir);
  await expect(page.getByRole("heading", { name: "Pedir aprovação da R00" })).toBeFocused();
  await acionarPeloTeclado(page, botao(formulario, "Voltar"));
  await expect(formulario).toHaveCount(0);
  await expect(pedir).toBeFocused();

  await page.keyboard.press("Enter");
  const texto = formulario.getByLabel("O que mudou (opcional)");
  await expect(texto).toHaveAccessibleDescription(new RegExp(QUEM_LERA));
  await texto.fill("x".repeat(1001));
  await acionarPeloTeclado(page, botao(formulario, "Pedir aprovação"));
  await expect(texto).toBeFocused();
  await expect(texto).toHaveAccessibleDescription(/1\.?000/);
  await texto.fill("");
  await escreverPeloTeclado(page, texto, "Cota do eixo B");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Porta do lavabo");
  await acionarPeloTeclado(page, botao(formulario, "Pedir aprovação"));

  await expect(page.getByText("Aprovação pedida", { exact: true })).toBeVisible();
  await expect(formulario).toHaveCount(0);
  await expect(page.locator(":focus")).toHaveCount(1);
  const conferirEspera = async () => {
    await expect(page.getByRole("main")).toContainText(ESPERANDO);
    await expect(doPedido(page)).toContainText("Esperando decisão");
    await expect(doPedido(page)).toContainText("Pedro Projetista pediu a aprovação da R00");
    await expect(doPedido(page)).toContainText("O que mudou: Cota do eixo B\nPorta do lavabo", { useInnerText: true });
    await expect(botao(page, "Pedir aprovação")).toHaveCount(0);
    await expect(enviar).toBeDisabled();
    await expect(enviar).toHaveAccessibleDescription(
      "A R00 espera a decisão da coordenação. Cancele o pedido para enviar outro arquivo.",
    );
  };
  await conferirEspera();
  await page.reload();
  await conferirEspera();

  // Não é só o botão: a tela Enviar também recusa, com o mesmo motivo.
  await page.goto(em("enviar"));
  await escolher(page, arquivo(`${f1}-R01.pdf`));
  await expect(resumo(page)).toHaveText("1 com problema");
  await expect(linhaDoLote(page, 1)).toContainText("A R00 espera a decisão da coordenação. Cancele o pedido para enviar outro arquivo.");

  // A coordenação vê o pedido, sem poder cancelar nem enviar.
  const daCoordenacao = await abrirNaLista(coordenador, em("documentos"), f1);
  await expect(doPedido(daCoordenacao)).toContainText("Cota do eixo B");
  for (const nome of ["Cancelar pedido", "Enviar arquivo", "Pedir aprovação"]) await expect(botao(daCoordenacao, nome)).toHaveCount(0);

  await page.goto(endereco);
  const cancelamento = page.getByRole("region", { name: "Cancelar o pedido da R00?" });
  await acionarPeloTeclado(page, botao(page, "Cancelar pedido"));
  await expect(page.getByRole("heading", { name: "Cancelar o pedido da R00?" })).toBeFocused();
  await acionarPeloTeclado(page, botao(cancelamento, "Cancelar pedido"));
  await expect(page.getByText("Pedido cancelado", { exact: true })).toBeVisible();
  await expect(cancelamento).toHaveCount(0);
  for (const recarregar of [false, true]) {
    if (recarregar) await page.reload();
    await expect(doPedido(page)).toHaveCount(0);
    await expect(page.getByRole("main")).not.toContainText("esperando decisão");
    await expect(pedir).toBeEnabled();
    await expect(enviar).toBeEnabled();
  }
  await enviar.click();
  await expect(page).toHaveURL(em("enviar"));
  await escolher(page, arquivo(`${f1}-R01.pdf`));
  await expect(resumo(page)).toHaveText("1 pronto");
});

test("com um pedido esperando, a arquivada mostra por que não pode ser retomada, também pelo teclado (C35)", async ({ browser }) => {
  const { projetista: page, prancha, em } = await projetoLargo(browser);
  const f1 = prancha("F001");
  await mandar(page, em("enviar"), [arquivo(`${f1}-R00.pdf`)]);
  await page.goto(em("enviar"));
  await escolher(page, arquivo(`${f1}-R01.pdf`));
  await enviarTudo(page, 1);
  const painel = await abrirNaLista(page, em("documentos"), f1);
  await painel.getByRole("tab", { name: "Revisões" }).click();
  await botao(painel, "Arquivadas (1)").click();
  await acionarPeloTeclado(page, botao(painel, "Mais ações da R00"));
  const retomar = page.getByRole("menuitem", { name: /^Retomar esta revisão/ });
  await expect(retomar).toBeFocused();
  await expect(retomar).toBeDisabled();
  await expect(retomar).toHaveAccessibleName(/A R01 espera a decisão da coordenação\. Cancele o pedido para retomar/);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Retomar a R00?" })).toHaveCount(0);
});

test("devolvida, a revisão traz o motivo na lista, no inspetor e na página; a correção abre outra versão e outro pedido (C36)", async ({ browser }) => {
  test.slow();
  const { devolvida, coordenadora } = DECIDIDOS;
  const { page, em } = await abrirDecididos(browser, "projetista");
  await page.setViewportSize(NO_COMPUTADOR);
  const linha = linhaDoDocumento(page, devolvida.codigo);
  await expect(linha).toContainText("Devolvida");
  await expect(linhaDoDocumento(page, DECIDIDOS.aprovada.codigo)).not.toContainText("Devolvida");

  const conferirMotivo = async (dentro: Page | Locator) => {
    await expect(doPedido(dentro)).toContainText("Devolvida");
    await expect(doPedido(dentro)).toContainText(`${coordenadora.nome} devolveu a R00`);
    await expect(doPedido(dentro)).toContainText(`Motivo: ${devolvida.motivo}`, { useInnerText: true });
    await expect(doPedido(dentro)).toContainText(`O que mudou: ${devolvida.oQueMudou}`);
  };
  const painel = await abrirNaLista(page, em("documentos?pedido=devolvido"), devolvida.codigo);
  await expect(linhasDaLista(page)).toHaveCount(1);
  await conferirMotivo(painel);
  await painel.getByRole("link", { name: "Abrir", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: devolvida.titulo })).toBeVisible();
  await conferirMotivo(page);
  await expect(botao(page, "Pedir aprovação")).toBeEnabled();

  const pedidos = observarPedidos(page);
  await botao(page, "Enviar arquivo").click();
  await expect(page).toHaveURL(em("enviar"));
  // Um formato que a v1 não tinha: na versão que a coordenação avaliou não entra mais nada.
  await escolher(page, arquivo(`${devolvida.codigo}-R00.dwg`));
  await expect(campoDaLinha(page, "Revisão", 1).locator("option:checked")).toHaveText("R00, nova versão (v2)");
  await oQueMudou(page, 1).fill("Cota do eixo B incluída");
  await oQueMudou(page, 1).press("Enter");
  await enviarTudo(page, 1);
  await expect(situacao(page, 1)).toHaveText(/R00 v2.*Aprovação pedida$/);
  expect(pedidos).toEqual([expect.objectContaining({ numero: 0, versao: 2, oQueMudou: "Cota do eixo B incluída" })]);

  const depois = await abrirNaLista(page, em("documentos"), devolvida.codigo);
  await expect(linha).toContainText("R00 v2");
  await expect(linha).toContainText(ESPERANDO);
  await expect(linha).not.toContainText("Devolvida");
  await expect(doPedido(depois)).toContainText("pediu a aprovação da R00 v2");
  await expect(doPedido(depois)).not.toContainText("Falta a cota");
  await page.goto(em("documentos?pedido=devolvido"));
  await expect(page.getByText("Nenhum documento com este filtro")).toBeVisible();
});

test("o filtro por pedido fica no endereço e funciona pelo teclado; quem não decide nem envia não o tem (C36)", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  await expect(linhasDaLista(page)).toHaveCount(10);
  const filtrar = async (atual: string, opcao: string) => {
    await acionarPeloTeclado(page, botao(page, atual));
    const item = page.getByRole("menuitem", { name: opcao, exact: true });
    await expect(item).toBeVisible();
    while (!(await item.evaluate((elemento) => elemento === document.activeElement))) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
  };
  await filtrar("Filtrar por pedido", "Esperando decisão");
  await expect(page).toHaveURL(/[?&]pedido=pendente/);
  await expect(linhasDaLista(page)).toHaveCount(1);
  await expect(linhaDoDocumento(page, "RIA-EST-EX-PL-F001")).toContainText("esperando decisão");
  await page.reload();
  await expect(linhasDaLista(page)).toHaveCount(1);

  await filtrar("Filtrar por pedido: Esperando decisão", "Devolvidos");
  await expect(page).toHaveURL(/[?&]pedido=devolvido/);
  await expect(linhaDoDocumento(page, "RIA-HID-EX-PL-F001")).toContainText("Devolvida");
  await expect(linhasDaLista(page)).toHaveCount(1);
  await page.goBack();
  await expect(linhaDoDocumento(page, "RIA-EST-EX-PL-F001")).toBeVisible();
  await acionarPeloTeclado(page, page.getByRole("link", { name: "Limpar filtro" }));
  await expect(linhasDaLista(page)).toHaveCount(10);
  await expect(page).not.toHaveURL(/pedido=/);

  for (const pessoa of ["Obra", "Leitor"]) {
    await page.context().clearCookies();
    await entrarComo(page, pessoa);
    await page.goto(`/p/${id}/documentos`);
    const quantas = await linhasDaLista(page).count();
    expect(quantas).toBeGreaterThan(0);
    await page.goto(`/p/${id}/documentos?pedido=pendente`);
    await expect(linhasDaLista(page)).toHaveCount(quantas);
    await expect(page.getByRole("button", { name: /Filtrar por pedido/ })).toHaveCount(0);
  }
});

test("as ressalvas aparecem na lista e, inteiras, acima do botão de baixar, no inspetor e na página, também em 360 px (parte do C38)", async ({ page }) => {
  const CODIGO = "RIA-ARQ-EX-PL-F002";
  const TITULO = "Planta baixa do pavimento tipo";
  const TEXTO = "Conferir na obra a posição dos shafts.\nO detalhe da escada sai na próxima revisão.";
  for (const pessoa of ["Obra", "Leitor"]) {
    await page.context().clearCookies();
    await entrarComo(page, pessoa);
    const id = await abrirDaLista(page, PROJETO_SEMEADO);
    for (const viewport of [NO_COMPUTADOR, { width: 360, height: 640 }]) {
      await page.setViewportSize(viewport);
      await page.goto(`/p/${id}/documentos`);
      await expect(linhasDaLista(page).filter({ hasText: "Com ressalvas" })).toHaveCount(1);
      await expect(linhaDoDocumento(page, CODIGO)).toContainText("Com ressalvas");
      const conferir = async (dentro: Locator) => {
        await expect(dentro).toContainText(TEXTO, { useInnerText: true });
        const texto = (await dentro.getByText("Conferir na obra").first().boundingBox())!;
        const baixar = (await dentro.getByRole("button", { name: /^Baixar/ }).first().boundingBox())!;
        expect(texto.y + texto.height).toBeLessThanOrEqual(baixar.y);
        expect(await sobraNaLargura(page)).toBe(0);
      };
      await linhaDoDocumento(page, CODIGO).getByRole("link").click();
      const painel = painelDoDocumento(page, TITULO);
      await conferir(painel);
      await painel.getByRole("link", { name: "Abrir", exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name: TITULO })).toBeVisible();
      await conferir(page.getByRole("main"));
    }
  }
});

test("em 360 px, pedir ao enviar, pedir pela página e cancelar cabem na tela, com folga de toque (C32, C33, C35)", async ({ browser }) => {
  test.slow();
  const { projetista: page, prancha, em } = await projetoLargo(browser);
  const f1 = prancha("F001");
  await page.setViewportSize({ width: 360, height: 640 });
  await observarTransferencias(page, (rota, ordem) => (ordem === 1 ? rota.abort() : undefined));
  await page.route(`**${em("enviar")}`, naAction(DO_PEDIDO, (rota) => rota.abort()));
  await page.goto(em("enviar"));
  await escolher(page, arquivo(`${f1}-R00.pdf`), arquivo(`${f1}-R00.dwg`));
  await expect(opcaoDePedir(page)).toBeVisible();
  expect((await page.locator("label").filter({ has: opcaoDePedir(page) }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await enviarProntos(page).click();
  await expect(page.getByText(ESPERA)).toBeVisible();
  await conferirFolgaDeToque(page, page.getByRole("main"));
  await page.getByRole("button", { name: /^Tentar de novo, linha/ }).click();
  await expect(page.getByRole("button", { name: /^Pedir de novo, linha/ }).first()).toBeVisible();
  await conferirFolgaDeToque(page, page.getByRole("main"));
  await page.unroute(`**${em("enviar")}`);
  await page.getByRole("button", { name: /^Pedir de novo, linha/ }).first().click();
  await expect(resumo(page)).toHaveText("2 enviados");

  const painel = await abrirNaLista(page, em("documentos"), f1);
  await expect(doPedido(painel)).toContainText("Esperando decisão");
  await conferirFolgaDeToque(page, painel);
  await botao(painel, "Cancelar pedido").click();
  await expect(painel.getByRole("heading", { name: "Cancelar o pedido da R00?" })).toBeInViewport({ ratio: 1 });
  await conferirFolgaDeToque(page, painel);
  await botao(painel.getByRole("region", { name: "Cancelar o pedido da R00?" }), "Cancelar pedido").click();
  await expect(doPedido(painel)).toHaveCount(0);

  await painel.getByRole("link", { name: "Abrir", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Planta F001" })).toBeVisible();
  await botao(page, "Pedir aprovação").click();
  await expect(page.getByRole("heading", { name: "Pedir aprovação da R00" })).toBeInViewport({ ratio: 1 });
  await conferirFolgaDeToque(page, page.getByRole("main"));
  await botao(page.getByRole("region", { name: "Pedir aprovação da R00" }), "Pedir aprovação").click();
  await expect(doPedido(page)).toContainText("Esperando decisão");
  await conferirFolgaDeToque(page, page.getByRole("main"));
});
