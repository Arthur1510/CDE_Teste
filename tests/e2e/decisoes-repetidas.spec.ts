import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  abaDaFila,
  abrirItem,
  botao,
  caixa,
  conferirPedidos,
  dialogo,
  enviarEPedir,
  itemDaFila,
  itensDaFila,
  mesa,
  NO_COMPUTADOR,
} from "./apoio/aprovacoes";
import { linhaDoDocumento } from "./apoio/documentos";
import { arquivo, escolher, enviarTudo, naAction, naoPedirAprovacao, resumo } from "./apoio/envio";
import { lateral } from "./apoio/pagina-do-documento";
import { projetoComProjetista } from "./apoio/projeto";
import { mandar, painelDoDocumento } from "./apoio/revisoes";
import { conferirFolgaDeToque } from "./apoio/tela";

test.use({ viewport: NO_COMPUTADOR });

const MOTIVO = "O que precisa ser corrigido";

async function projetoLargo(browser: Browser) {
  const projeto = await projetoComProjetista(browser);
  for (const page of [projeto.projetista, projeto.coordenador]) await page.setViewportSize(NO_COMPUTADOR);
  return { ...projeto, prancha: (folha: string) => `${projeto.codigo}-ARQ-EX-PL-${folha}` };
}

async function abrirNaLista(page: Page, documentos: string, codigo: string) {
  await page.goto(documentos);
  await linhaDoDocumento(page, codigo).getByRole("link").click();
  const painel = painelDoDocumento(page, codigo.replace(/^.*-F/, "Planta F"));
  await expect(painel.getByRole("tab", { name: "Detalhes" })).toBeVisible();
  return painel;
}

/** O histórico da página do documento, do mais novo ao mais antigo. */
async function fatosDe(page: Page, documentos: string, codigo: string) {
  const painel = await abrirNaLista(page, documentos, codigo);
  await painel.getByRole("link", { name: "Abrir", exact: true }).click();
  await lateral(page).getByRole("tab", { name: "Histórico" }).click();
  return lateral(page).getByRole("list", { name: "Envios e mudanças de pasta" }).getByRole("listitem");
}

const contarEnvios = (page: Page, contem: string) => {
  let total = 0;
  page.on("request", (pedido) => {
    if (pedido.method() === "POST" && pedido.postData()?.includes(contem)) total += 1;
  });
  return () => total;
};

test("clicar duas vezes em pedir, aprovar ou publicar decide uma vez só, e só o item à vista (C16, C37)", async ({ browser }) => {
  test.slow();
  const { projetista, coordenador: page, prancha, em } = await projetoLargo(browser);
  await mandar(projetista, em("enviar"), [arquivo(`${prancha("F001")}-R00.dwg`)]);
  const painel = await abrirNaLista(projetista, em("documentos"), prancha("F001"));
  await botao(painel, "Pedir aprovação").click();
  const pedidos = contarEnvios(projetista, '"documentoId"');
  await botao(painel.getByRole("region", { name: "Pedir aprovação da R00" }), "Pedir aprovação").dblclick();
  await expect(projetista.getByText("Aprovação pedida", { exact: true })).toBeVisible();
  expect(pedidos()).toBe(1);
  await enviarEPedir(projetista, em("enviar"), [`${prancha("F002")}-R00.dwg`]);

  await page.goto(em("aprovacoes"));
  await conferirPedidos(page, 2);
  const decisoes = contarEnvios(page, '"submissaoId"');
  await abrirItem(page, "F001");
  await botao(mesa(page, "Planta F001, R00"), "Aprovar").dblclick();
  await expect(mesa(page, "Planta F002, R00")).toContainText("Valendo hoje");
  await conferirPedidos(page, 1);
  expect(decisoes()).toBe(1);
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);

  await abaDaFila(page, /^Publicar/).click();
  await caixa(page, prancha("F001")).check();
  await botao(mesa(page, "1 revisão no lote"), "Publicar 1").click();
  const publicacoes = contarEnvios(page, '"revisaoId"');
  await botao(dialogo(page, "Publicar 1 revisão?"), "Publicar 1").dblclick();
  await expect(mesa(page, "1 publicada")).toContainText("Todos os selecionados passaram.");
  expect(publicacoes()).toBe(1);
});

test("voltar pelo navegador depois de decidir mostra a fila de agora, e não a de antes (C37, C42)", async ({ browser }) => {
  test.slow();
  const { projetista, coordenador: page, prancha, em } = await projetoLargo(browser);
  for (const folha of ["F001", "F002", "F003"]) await enviarEPedir(projetista, em("enviar"), [`${prancha(folha)}-R00.dwg`]);
  await page.goto(em("aprovacoes"));
  await conferirPedidos(page, 3);
  for (const folha of ["F001", "F002"]) {
    await abrirItem(page, folha);
    await expect(mesa(page, `Planta ${folha}, R00`)).toContainText("Valendo hoje");
  }
  await botao(mesa(page, "Planta F002, R00"), "Aprovar").click();
  await expect(mesa(page, "Planta F003, R00")).toContainText("Valendo hoje");
  await conferirPedidos(page, 2);

  await page.goBack();
  await expect(mesa(page, "Planta F001, R00")).toContainText("Valendo hoje");
  await conferirPedidos(page, 2);
  await expect(itemDaFila(page, "F002")).toHaveCount(0);
  await expect(abaDaFila(page, /^Publicar/)).toHaveText("Publicar (1)");

  // Decidida em lote, a que ficou para trás no histórico já não oferece decisão.
  await page.goForward();
  await expect(mesa(page, "Planta F003, R00")).toContainText("Valendo hoje");
  await caixa(page, prancha("F001")).check();
  await botao(mesa(page, "1 pedido no lote"), "Aprovar 1").click();
  await botao(dialogo(page, "Aprovar 1 pedido?"), "Aprovar 1").click();
  await expect(mesa(page, "1 aprovado")).toBeVisible();
  await botao(mesa(page, "1 aprovado"), "Entendi").click();
  await page.goBack();
  await expect(page).toHaveURL(/item=/);
  await conferirPedidos(page, 1);
  await expect(mesa(page, "Já não há o que decidir")).toBeVisible();
  await expect(botao(page, "Aprovar")).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(em("aprovacoes"));
  await conferirPedidos(page, 1);
});

test("se é a resposta que se perde, tentar de novo diz o que houve, sem decidir outra vez (C40)", async ({ browser }) => {
  test.slow();
  const { projetista, coordenador: page, prancha, em } = await projetoLargo(browser);
  for (const folha of ["F001", "F002"]) await enviarEPedir(projetista, em("enviar"), [`${prancha(folha)}-R00.dwg`]);
  await page.goto(em("aprovacoes"));
  await abrirItem(page, "F001");
  const primeira = mesa(page, "Planta F001, R00");
  const perderResposta = (contem: string) =>
    naAction(contem, async (rota) => {
      await rota.fetch();
      await rota.abort();
    });

  const sozinha = perderResposta('"submissaoId"');
  await page.route("**/aprovacoes*", sozinha);
  await botao(primeira, "Aprovar").click();
  await expect(primeira.getByRole("alert")).toContainText("Não foi possível concluir");
  await page.unroute("**/aprovacoes*", sozinha);
  await botao(primeira, "Aprovar").click();
  await expect(primeira.getByRole("alert")).toHaveText("Já aprovada por Carla Coordenadora.");
  await conferirPedidos(page, 1);

  await caixa(page, prancha("F002")).check();
  const doLote = perderResposta('"submissoes"');
  await page.route("**/aprovacoes*", doLote);
  await botao(mesa(page, "1 pedido no lote"), "Aprovar 1").click();
  const confirmacao = dialogo(page, "Aprovar 1 pedido?");
  await botao(confirmacao, "Aprovar 1").click();
  await expect(confirmacao.getByRole("alert")).toContainText("Não foi possível concluir");
  await page.unroute("**/aprovacoes*", doLote);
  await botao(confirmacao, "Voltar").click();
  await conferirPedidos(page, 0);
  await expect(page.getByText("selecionado")).toHaveCount(0);

  for (const folha of ["F001", "F002"]) {
    const fatos = await fatosDe(page, em("documentos"), prancha(folha));
    await expect(fatos).toHaveCount(3);
    await expect(fatos.filter({ hasText: "compartilhou a" })).toHaveCount(1);
  }
});

test("pela página e pelo inspetor, a decisão que chega tarde diz quem decidiu e guarda o texto (C40, C41)", async ({ browser }) => {
  test.slow();
  const { projetista, coordenador: page, prancha, em } = await projetoLargo(browser);
  for (const folha of ["F001", "F002"]) await enviarEPedir(projetista, em("enviar"), [`${prancha(folha)}-R00.dwg`]);
  const TEXTO = "Falta a cota do eixo B\nRever o selo";
  const cancelar = async (folha: string) => {
    const dele = await abrirNaLista(projetista, em("documentos"), prancha(folha));
    await botao(dele, "Cancelar pedido").click();
    await botao(dele.getByRole("region", { name: "Cancelar o pedido da R00?" }), "Cancelar pedido").click();
    await expect(projetista.getByText("Pedido cancelado", { exact: true })).toBeVisible();
  };

  const painel = await abrirNaLista(page, em("documentos"), prancha("F001"));
  await botao(painel, "Devolver").click();
  await painel.getByLabel(MOTIVO).fill(TEXTO);
  await cancelar("F001");
  const formulario = painel.getByRole("region", { name: "Devolver a R00" });
  await botao(formulario, "Devolver").click();
  await expect(formulario.getByRole("alert")).toHaveText("Pedido já cancelado por Pedro Projetista.");
  await expect(formulario.getByLabel(MOTIVO)).toHaveValue(TEXTO);
  await expect(botao(painel, "Aprovar")).toHaveCount(0);

  const outro = await abrirNaLista(page, em("documentos"), prancha("F002"));
  await outro.getByRole("link", { name: "Abrir", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Planta F002" })).toBeVisible();
  await cancelar("F002");
  await botao(page, "Aprovar").click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Pedido já cancelado por Pedro Projetista.");
  await expect(botao(page, "Aprovar")).toHaveCount(0);
});

test("o projetista que age sobre o que mudou é avisado, e o texto digitado fica (C35)", async ({ browser }) => {
  test.slow();
  const { projetista: page, coordenador, prancha, em } = await projetoLargo(browser);
  const f1 = prancha("F001");
  await enviarEPedir(page, em("enviar"), [`${f1}-R00.dwg`]);

  // A coordenação aprova com "Cancelar pedido" já aberto.
  const painel = await abrirNaLista(page, em("documentos"), f1);
  await botao(painel, "Cancelar pedido").click();
  await coordenador.goto(em("aprovacoes"));
  await abrirItem(coordenador, "F001");
  await botao(mesa(coordenador, "Planta F001, R00"), "Aprovar").click();
  await conferirPedidos(coordenador, 0);
  const cancelamento = painel.getByRole("region", { name: "Cancelar o pedido da R00?" });
  await botao(cancelamento, "Cancelar pedido").click();
  await expect(cancelamento.getByRole("alert")).toHaveText("Já aprovada por Carla Coordenadora.");
  await expect(linhaDoDocumento(page, f1)).toContainText("Compartilhado");

  // Em outra aba, a mesma pessoa envia outra versão com "Pedir aprovação" já aberto.
  await mandar(page, em("enviar"), [arquivo(`${f1}-R01.dwg`)]);
  const aberto = await abrirNaLista(page, em("documentos"), f1);
  await botao(aberto, "Pedir aprovação da R01").or(botao(aberto, "Pedir aprovação")).click();
  await aberto.getByLabel("O que mudou (opcional)").fill("Escada deslocada");
  const outraAba = await page.context().newPage();
  await outraAba.goto(em("enviar"));
  await escolher(outraAba, arquivo(`${f1}-R01.dwg`));
  await expect(resumo(outraAba)).toHaveText("1 pronto");
  await naoPedirAprovacao(outraAba);
  await enviarTudo(outraAba, 1);

  const formulario = aberto.getByRole("region", { name: /^Pedir aprovação da R01/ });
  await botao(formulario, "Pedir aprovação").click();
  await expect(formulario.getByRole("alert")).toHaveText(
    "A R01 mudou, e a versão atual é a v2. Confira-a antes de pedir aprovação.",
  );
  await expect(formulario.getByLabel("O que mudou (opcional)")).toHaveValue("Escada deslocada");
  await expect(page.getByRole("heading", { name: "Pedir aprovação da R01 v2" })).toBeVisible();
  await botao(formulario, "Pedir aprovação").click();
  await expect(page.getByText("Aprovação pedida", { exact: true })).toBeVisible();
  await coordenador.goto(em("aprovacoes"));
  await expect(itensDaFila(coordenador)).toHaveCount(1);
  await expect(itemDaFila(coordenador, f1)).toContainText("R01 v2");
});

test("em 360 px, decidir pelo inspetor e pela página cabe na tela, com folga de toque (C41)", async ({ browser }) => {
  test.slow();
  const { projetista, coordenador: page, prancha, em } = await projetoLargo(browser);
  await enviarEPedir(projetista, em("enviar"), [`${prancha("F001")}-R00.dwg`]);
  await page.setViewportSize({ width: 360, height: 640 });
  const painel = await abrirNaLista(page, em("documentos"), prancha("F001"));
  await conferirFolgaDeToque(page, painel);
  await botao(painel, "Devolver").click();
  await expect(painel.getByRole("heading", { name: "Devolver a R00" })).toBeInViewport({ ratio: 1 });
  await conferirFolgaDeToque(page, painel);
  await botao(painel, "Voltar").click();

  await painel.getByRole("link", { name: "Abrir", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Planta F001" })).toBeVisible();
  await conferirFolgaDeToque(page, page.getByRole("main"));
  await botao(page, "Aprovar").click();
  await expect(page.getByText("R00 aprovada e compartilhada", { exact: true })).toBeVisible();
  await botao(page, "Publicar com ressalvas").click();
  const formulario = page.getByRole("region", { name: "Publicar a R00 com ressalvas" });
  await expect(formulario.getByRole("heading")).toBeInViewport({ ratio: 1 });
  await formulario.getByRole("textbox", { name: "Ressalvas" }).fill("Conferir o shaft");
  await conferirFolgaDeToque(page, page.getByRole("main"));
  await botao(formulario, "Publicar com ressalvas").click();
  const confirmacao = dialogo(page, "Publicar a R00 com ressalvas?");
  await expect(confirmacao).toBeInViewport({ ratio: 1 });
  await botao(confirmacao, "Publicar com ressalvas").click();
  await expect(page.getByRole("main")).toContainText("Conferir o shaft");
  await conferirFolgaDeToque(page, page.getByRole("main"));
});
