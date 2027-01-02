import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  abaDaFila,
  abrirItem,
  abrirSoComOEsqueleto,
  botao,
  cairNaAbaPublicar,
  caixa,
  conferirPedidos,
  convidar,
  dialogo,
  enviarEPedir,
  fila,
  itemAprovacoes,
  itemDaFila,
  itensDaFila,
  mesa,
  NO_COMPUTADOR,
  projetoComVizinha,
  tornarCoordenador,
} from "./apoio/aprovacoes";
import { linhaDoDocumento, linhasDaLista } from "./apoio/documentos";
import { enviarTudo, escolher, arquivo, naoPedirAprovacao, naAction } from "./apoio/envio";
import { abrirPeloInspetor, esperarDesenho, lateral, pdf, prancha as visualizador } from "./apoio/pagina-do-documento";
import { abrirDaLista, entrarComo, outraPessoa, PROJETO_SEMEADO, projetoComCoordenador, projetoComProjetista } from "./apoio/projeto";
import { mandar, painelDoDocumento } from "./apoio/revisoes";
import { acionarPeloTeclado, escreverPeloTeclado, irComTab } from "./apoio/teclado";
import { conferirFolgaDeToque, sobraNaLargura } from "./apoio/tela";

test.use({ viewport: NO_COMPUTADOR });

const doPedido = (dentro: Page | Locator) => dentro.getByRole("region", { name: "Pedido de aprovação" });
const quemPassaAVer = (dentro: Page | Locator) => dentro.getByRole("region", { name: /^Quem passa a ver/ });
const MOTIVO = "O que precisa ser corrigido";
const maisAbaixo = (dentro: Locator) => dentro.locator("[data-slot=ha-mais-abaixo]");

/** À vista na mesa, e não por baixo do rodapé nem do aviso de que há mais. */
async function conferirAVista(aberta: Locator, parte: Locator, onde: string) {
  await expect(parte, onde).toBeInViewport({ ratio: 1 });
  const { y, height } = (await parte.boundingBox())!;
  const rodape = (await botao(aberta, "Aprovar").boundingBox())!.y;
  const sinal = (await maisAbaixo(aberta).count()) > 0 ? (await maisAbaixo(aberta).boundingBox())!.y : rodape;
  expect(y + height, onde).toBeLessThanOrEqual(Math.min(rodape, sinal));
}
/** Pelo papel: o formulário, "Publicar a R00 com ressalvas", também atende por "Ressalvas". */
const campoDasRessalvas = (dentro: Page | Locator) => dentro.getByRole("textbox", { name: "Ressalvas" });

async function abrirNaLista(page: Page, documentos: string, codigo: string) {
  await page.goto(documentos);
  await linhaDoDocumento(page, codigo).getByRole("link").click();
  const painel = painelDoDocumento(page, codigo.replace(/^.*-F/, "Planta F"));
  await expect(painel.getByRole("tab", { name: "Detalhes" })).toBeVisible();
  return painel;
}

test("só com o teclado, a coordenação percorre a fila, lê quem passa a ver, aprova um e devolve outro com motivo (C37)", async ({ browser }) => {
  test.slow();
  const { projetista, coordenador: page, vizinha, prancha, em } = await projetoComVizinha(browser);
  for (const folha of ["F001", "F002", "F003"]) await enviarEPedir(projetista, em("enviar"), [`${prancha(folha)}-R00.dwg`]);

  await page.goto(em("documentos"));
  await acionarPeloTeclado(page, itemAprovacoes(page));
  await expect(page).toHaveURL(em("aprovacoes"));
  await conferirPedidos(page, 3);
  // Do pedido mais antigo ao mais novo.
  for (const [indice, folha] of ["F001", "F002", "F003"].entries()) {
    await expect(itensDaFila(page).nth(indice)).toContainText(prancha(folha));
  }
  await expect(itensDaFila(page).first()).toContainText("hoje");
  await expect(itensDaFila(page).first()).toContainText("Pedro Projetista");

  // Sai do primeiro e volta à linha dele: percorrer não decide nada.
  await acionarPeloTeclado(page, itemDaFila(page, "F001").getByRole("link"));
  const primeira = mesa(page, "Planta F001, R00");
  await expect(page.getByRole("heading", { name: "Planta F001, R00" })).toBeFocused();
  await expect(primeira).toContainText("Pedido por");
  await page.keyboard.press("Escape");
  await expect(primeira).toHaveCount(0);
  await expect(itemDaFila(page, "F001").getByRole("link")).toBeFocused();
  await expect(page).toHaveURL(em("aprovacoes"));
  await page.keyboard.press("Enter");

  await expect(quemPassaAVer(primeira)).toContainText("Se aprovar, passam a ver a R00");
  await expect(quemPassaAVer(primeira).getByRole("listitem")).toHaveText(["Vizinhos: Estela Vizinha"]);
  await acionarPeloTeclado(page, botao(primeira, "Aprovar"));
  await expect(page.getByText("R00 aprovada e compartilhada", { exact: true })).toBeVisible();

  // Sem confirmação, e já no próximo.
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Planta F002, R00" })).toBeFocused();
  await conferirPedidos(page, 2);
  const segunda = mesa(page, "Planta F002, R00");
  await acionarPeloTeclado(page, botao(segunda, "Devolver"));
  await expect(page.getByRole("heading", { name: "Devolver a R00" })).toBeFocused();
  const motivo = segunda.getByLabel(MOTIVO);
  await acionarPeloTeclado(page, botao(segunda, "Devolver"));
  await expect(motivo).toBeFocused();
  await expect(motivo).toHaveAccessibleDescription(/Diga o que precisa ser corrigido/);
  await escreverPeloTeclado(page, motivo, "Falta a cota do eixo B");
  await acionarPeloTeclado(page, botao(segunda, "Devolver"));
  await expect(page.getByText("R00 devolvida", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Planta F003, R00" })).toBeFocused();

  for (const recarregar of [false, true]) {
    if (recarregar) await page.reload();
    await conferirPedidos(page, 1);
    await expect(itemDaFila(page, "F003")).toHaveCount(1);
    await expect(abaDaFila(page, /^Publicar/)).toHaveText("Publicar (1)");
  }

  await vizinha.goto(em("documentos"));
  await expect(linhasDaLista(vizinha)).toHaveCount(1);
  await expect(linhaDoDocumento(vizinha, prancha("F001"))).toContainText("Compartilhado");
  await projetista.goto(em("documentos"));
  await expect(linhaDoDocumento(projetista, prancha("F002"))).toContainText("Devolvida");
});

test("percorrer a fila só abre a prancha em que a seleção para, e uma de cada vez (C37)", async ({ browser }) => {
  const { projetista, coordenador: page, codigo, em } = await projetoComProjetista(browser);
  const folhas = ["F001", "F002"].map((folha) => `${codigo}-ARQ-EX-PL-${folha}-R00.pdf`);
  await enviarEPedir(projetista, em("enviar"), folhas.map(pdf));
  await page.setViewportSize(NO_COMPUTADOR);
  let aberturas = 0;
  page.on("request", (pedido) => {
    if (pedido.method() === "POST" && pedido.postData()?.includes('"arquivoId"')) aberturas += 1;
  });
  await page.clock.install();
  await page.goto(em("aprovacoes"));
  await expect(itensDaFila(page)).toHaveCount(2);
  await page.clock.pauseAt(Date.now() + 60_000);

  await abrirItem(page, "F001");
  await expect(mesa(page, "Planta F001, R00")).toContainText("Valendo hoje");
  await page.clock.runFor(400);
  await abrirItem(page, "F002");
  await expect(mesa(page, "Planta F002, R00")).toContainText("Valendo hoje");
  await page.clock.runFor(400);
  await expect(visualizador(page)).toHaveCount(0);
  expect(aberturas).toBe(0);
  await page.clock.resume();
  await esperarDesenho(page);
  expect(aberturas).toBe(1);

  // Ao passar a outro, o anterior fecha já, sem esperar os dados.
  const resposta = Promise.withResolvers<void>();
  await page.route(/[?&]item=/, async (rota) => {
    await resposta.promise;
    await rota.continue();
  });
  await abrirItem(page, "F001");
  await expect(visualizador(page)).toHaveCount(0);
  await expect(mesa(page, "Planta F001").getByText("Carregando…")).toBeAttached();
  expect(aberturas).toBe(1);
  resposta.resolve();
  await esperarDesenho(page);
  expect(aberturas).toBe(2);
});

test("na aba Publicar, publica com ressalvas depois de confirmar; obra e leitor leem o texto acima do botão de baixar (C38)", async ({ browser }) => {
  test.slow();
  const projeto = await projetoComVizinha(browser);
  const { projetista, coordenador: page, prancha, em } = projeto;
  const leitores = [
    await convidar(browser, projeto, { chamada: "Otávio Obra", papel: "Obra" }),
    await convidar(browser, projeto, { chamada: "Lia Leitora", papel: "Leitor" }),
  ];
  await enviarEPedir(projetista, em("enviar"), [`${prancha("F001")}-R00.dwg`, `${prancha("F002")}-R00.dwg`]);
  await page.goto(em("aprovacoes"));
  for (const folha of ["F001", "F002"]) {
    await abrirItem(page, folha);
    await botao(mesa(page, `Planta ${folha}, R00`), "Aprovar").click();
    await expect(itemDaFila(page, folha)).toHaveCount(0);
  }
  for (const quem of leitores) {
    await quem.goto(em("documentos"));
    await expect(quem.getByText("Ainda não há documentos")).toBeVisible();
  }

  await abaDaFila(page, /^Publicar/).click();
  await expect(page).toHaveURL(em("aprovacoes?aba=publicar"));
  await expect(itensDaFila(page)).toHaveCount(2);
  await abrirItem(page, "F001");
  const aberta = mesa(page, "Planta F001, R00");
  await expect(quemPassaAVer(aberta)).toContainText("Se publicar, passam a ver a R00");
  await expect(quemPassaAVer(aberta).getByRole("listitem")).toHaveText(["Fora das equipes: Lia Leitora, Otávio Obra"]);

  await botao(aberta, "Publicar com ressalvas").click();
  const ressalvas = campoDasRessalvas(aberta);
  await botao(aberta, "Publicar com ressalvas").click();
  await expect(ressalvas).toHaveAccessibleDescription(/Escreva as ressalvas/);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  const TEXTO = "Conferir o shaft no local.\nNão executar o furo da viga V7.";
  await ressalvas.fill(TEXTO);
  await botao(aberta, "Publicar com ressalvas").click();
  const confirmacao = dialogo(page, "Publicar a R00 com ressalvas?");
  await expect(confirmacao).toContainText(TEXTO, { useInnerText: true });
  await expect(confirmacao).toContainText("2 pessoas passam a ver a R00");
  await expect(confirmacao).toContainText("Não dá para desfazer");
  await expect(botao(confirmacao, "Voltar")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirmacao).toHaveCount(0);
  await expect(ressalvas).toHaveValue(TEXTO);
  await expect(itensDaFila(page)).toHaveCount(2);

  await botao(aberta, "Publicar com ressalvas").click();
  await botao(confirmacao, "Publicar com ressalvas").click();
  await expect(page.getByText("R00 publicada com ressalvas", { exact: true })).toBeVisible();
  // O próximo já está na mesa. Sem ressalvas, também confirma.
  const outra = mesa(page, "Planta F002, R00");
  await botao(outra, "Publicar").click();
  await acionarPeloTeclado(page, botao(dialogo(page, "Publicar a R00?"), "Publicar"));
  await expect(page.getByText("R00 publicada", { exact: true })).toBeVisible();
  await expect(page.getByText("Nenhuma revisão compartilhada")).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  for (const quem of leitores) {
    for (const viewport of [NO_COMPUTADOR, { width: 360, height: 640 }]) {
      await quem.setViewportSize(viewport);
      await quem.goto(em("documentos"));
      await expect(linhaDoDocumento(quem, "F001")).toContainText("Com ressalvas");
      await expect(linhaDoDocumento(quem, "F002")).not.toContainText("Com ressalvas");
      const conferir = async (dentro: Locator) => {
        await expect(dentro).toContainText(TEXTO, { useInnerText: true });
        const texto = (await dentro.getByText("Conferir o shaft").first().boundingBox())!;
        const baixar = (await dentro.getByRole("button", { name: /^Baixar/ }).first().boundingBox())!;
        expect(texto.y + texto.height).toBeLessThanOrEqual(baixar.y);
        expect(await sobraNaLargura(quem)).toBe(0);
      };
      const painel = await abrirNaLista(quem, em("documentos"), prancha("F001"));
      await conferir(painel);
      await painel.getByRole("link", { name: "Abrir", exact: true }).click();
      await expect(quem.getByRole("heading", { level: 1, name: "Planta F001" })).toBeVisible();
      await conferir(quem.getByRole("main"));
    }
  }
});

test("vários marcados viram o resumo do lote, com os de conteúdo próprio; depois de confirmar, diz quantos passaram e o motivo de cada recusa (C39)", async ({ browser }) => {
  test.slow();
  const projeto = await projetoComVizinha(browser);
  const { projetista: pedro, coordenador: carla, vizinha, prancha, daVizinha, em } = projeto;
  await enviarEPedir(pedro, em("enviar"), [`${prancha("F001")}-R00.dwg`, `${prancha("F002")}-R00.dwg`]);
  await enviarEPedir(vizinha, em("enviar"), [`${daVizinha("F003")}-R00.dwg`, `${daVizinha("F004")}-R00.dwg`]);
  await tornarCoordenador(projeto, "Pedro Projetista");

  await pedro.goto(em("aprovacoes"));
  await conferirPedidos(pedro, 4);
  const estado = pedro.getByRole("status").filter({ hasText: "selecionado" });
  await caixa(pedro, prancha("F001")).check();
  await expect(estado).toHaveText("1 pedido selecionado");
  // Marcar pelo teclado continua na lista: o resumo aparece ao lado, sem tomar o foco.
  await irComTab(pedro, caixa(pedro, prancha("F002")));
  await pedro.keyboard.press("Space");
  await expect(caixa(pedro, prancha("F002"))).toBeFocused();
  await caixa(pedro, daVizinha("F003")).check();
  await expect(estado).toHaveText("3 pedidos selecionados");
  // Em uma linha também em 1024 px, onde a lista é mais estreita.
  await pedro.setViewportSize({ width: 1024, height: 900 });
  const [oEstado, limpar] = [(await estado.boundingBox())!, (await botao(pedro, "Limpar seleção").boundingBox())!];
  expect(limpar.y).toBeLessThan(oEstado.y + oEstado.height);
  await pedro.setViewportSize(NO_COMPUTADOR);
  const lote = mesa(pedro, "3 pedidos no lote");
  await expect(lote.getByRole("list", { name: "Selecionados" }).getByRole("listitem")).toHaveCount(3);
  await expect(lote).toContainText("2 são de conteúdo seu");

  // Abrir um item não perde a seleção.
  await abrirItem(pedro, "F004");
  await expect(mesa(pedro, "Planta F004, R00")).toBeVisible();
  await expect(caixa(pedro, prancha("F001"))).toBeChecked();
  await botao(pedro, "Ver resumo").click();
  await expect(pedro.getByRole("heading", { name: "3 pedidos no lote" })).toBeFocused();

  await botao(lote, "Aprovar 3").click();
  const confirmacao = dialogo(pedro, "Aprovar 3 pedidos?");
  await expect(confirmacao).toContainText("2 são de conteúdo seu");
  // Com a confirmação aberta, outra pessoa decide um deles.
  await carla.goto(em("aprovacoes"));
  await abrirItem(carla, "F003");
  await botao(mesa(carla, "Planta F003, R00"), "Devolver").click();
  await carla.getByLabel(MOTIVO).fill("Falta o selo");
  await botao(mesa(carla, "Planta F003, R00"), "Devolver").click();
  await expect(carla.getByText("R00 devolvida", { exact: true })).toBeVisible();

  await botao(confirmacao, "Aprovar 3").click();
  const resultado = mesa(pedro, "2 aprovados, 1 não");
  await expect(resultado.getByRole("list", { name: "Não passaram" }).getByRole("listitem")).toHaveCount(1);
  await expect(resultado).toContainText(daVizinha("F003"));
  await expect(resultado).toContainText("Já devolvida por Carla Coordenadora.");
  await expect(pedro.getByRole("heading", { name: "2 aprovados, 1 não" })).toBeFocused();
  await conferirPedidos(pedro, 1);
  await expect(estado).toHaveCount(0);
  await botao(resultado, "Entendi").click();
  await expect(resultado).toHaveCount(0);

  // Devolver em lote: um motivo para todos, conferido antes da confirmação.
  await enviarEPedir(vizinha, em("enviar"), [`${daVizinha("F005")}-R00.dwg`]);
  await pedro.reload();
  await pedro.getByRole("checkbox", { name: "Selecionar todos desta página" }).check();
  const aDevolver = mesa(pedro, "2 pedidos no lote");
  await expect(aDevolver).not.toContainText("conteúdo seu");
  await botao(aDevolver, "Devolver 2").click();
  await botao(aDevolver, "Devolver 2").click();
  await expect(aDevolver.getByLabel(MOTIVO)).toHaveAccessibleDescription(/Diga o que precisa ser corrigido/);
  await aDevolver.getByLabel(MOTIVO).fill("Selo antigo nas duas");
  await botao(aDevolver, "Devolver 2").click();
  await expect(dialogo(pedro, "Devolver 2 pedidos?")).toContainText("Selo antigo nas duas");
  await botao(dialogo(pedro, "Devolver 2 pedidos?"), "Devolver 2").click();
  await expect(mesa(pedro, "2 devolvidos")).toContainText("Todos os selecionados passaram.");
  await conferirPedidos(pedro, 0);
  for (const folha of ["F004", "F005"]) {
    const painel = await abrirNaLista(vizinha, em("documentos"), daVizinha(folha));
    await expect(doPedido(painel)).toContainText("Motivo: Selo antigo nas duas");
  }

  // Publicar em lote, sem ressalvas.
  await abaDaFila(pedro, /^Publicar/).click();
  await expect(itensDaFila(pedro)).toHaveCount(2);
  await pedro.getByRole("checkbox", { name: "Selecionar todos desta página" }).check();
  await botao(mesa(pedro, "2 revisões no lote"), "Publicar 2").click();
  await expect(dialogo(pedro, "Publicar 2 revisões?")).toContainText("sem ressalvas");
  await botao(dialogo(pedro, "Publicar 2 revisões?"), "Publicar 2").click();
  await expect(mesa(pedro, "2 publicadas")).toBeVisible();
  await expect(abaDaFila(pedro, /^Publicar/)).toHaveText("Publicar (0)");
});

test("um pedido decidido por outra pessoa com a mesa aberta diz o que houve e quem foi, sem perder o texto digitado (C40)", async ({ browser }) => {
  test.slow();
  const projeto = await projetoComVizinha(browser);
  const { projetista, coordenador: page, prancha, em } = projeto;
  const bruno = await convidar(browser, projeto, { chamada: "Bruno Coordenador", papel: "Coordenador" });
  // Um por vez: em um lote só, os arquivos vão juntos, e a ordem da fila seria a de chegada.
  for (const folha of ["F001", "F002", "F003"]) await enviarEPedir(projetista, em("enviar"), [`${prancha(folha)}-R00.dwg`]);
  const decidir = async (folha: string, acao: "Aprovar" | "Devolver") => {
    await bruno.goto(em("aprovacoes"));
    await abrirItem(bruno, folha);
    const dele = mesa(bruno, `Planta ${folha}, R00`);
    await botao(dele, acao).click();
    if (acao === "Devolver") {
      await dele.getByLabel(MOTIVO).fill("Outro motivo");
      await botao(dele, acao).click();
    }
    await expect(itemDaFila(bruno, folha)).toHaveCount(0);
  };

  await page.goto(em("aprovacoes"));
  await conferirPedidos(page, 3);
  await abrirItem(page, "F001");
  const primeira = mesa(page, "Planta F001, R00");
  await botao(primeira, "Devolver").click();
  await primeira.getByLabel(MOTIVO).fill("Falta a cota do eixo B\nRever o selo");
  await decidir("F001", "Aprovar");
  await botao(primeira, "Devolver").click();
  await expect(primeira.getByRole("alert")).toHaveText("Já aprovada por Bruno Coordenador.");
  await conferirPedidos(page, 2);
  await expect(primeira.getByLabel(MOTIVO)).toHaveValue("Falta a cota do eixo B\nRever o selo");
  await primeira.getByRole("link", { name: "Seguir na fila" }).click();

  // Sem formulário, a mensagem fica no lugar dos botões.
  const segunda = mesa(page, "Planta F002, R00");
  await expect(botao(segunda, "Aprovar")).toBeEnabled();
  await decidir("F002", "Devolver");
  await botao(segunda, "Aprovar").click();
  await expect(segunda.getByRole("alert")).toHaveText("Já devolvida por Bruno Coordenador.");
  await expect(segunda.getByRole("alert")).toBeFocused();
  await expect(botao(segunda, "Aprovar")).toHaveCount(0);
  await conferirPedidos(page, 1);
  await segunda.getByRole("link", { name: "Seguir na fila" }).click();
  await expect(mesa(page, "Planta F003, R00")).toBeVisible();

  // Quem abre o endereço depois da decisão não encontra o que decidir, e a fila continua.
  const endereco = page.url();
  await decidir("F003", "Aprovar");
  await page.goto(endereco);
  await expect(mesa(page, "Já não há o que decidir")).toBeVisible();

  // Ao publicar, a recusa volta ao texto das ressalvas.
  await page.goto(em("aprovacoes?aba=publicar"));
  await abrirItem(page, "F001");
  await botao(primeira, "Publicar com ressalvas").click();
  await campoDasRessalvas(primeira).fill("Conferir o shaft");
  await botao(primeira, "Publicar com ressalvas").click();
  await bruno.goto(em("aprovacoes?aba=publicar"));
  await abrirItem(bruno, "F001");
  await botao(mesa(bruno, "Planta F001, R00"), "Publicar").click();
  await botao(dialogo(bruno, "Publicar a R00?"), "Publicar").click();
  await expect(itemDaFila(bruno, "F001")).toHaveCount(0);
  await botao(dialogo(page, "Publicar a R00 com ressalvas?"), "Publicar com ressalvas").click();
  await expect(primeira.getByRole("alert")).toHaveText("Já publicada por Bruno Coordenador.");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(campoDasRessalvas(primeira)).toHaveValue("Conferir o shaft");
});

test("sem resposta do servidor, a decisão continua à vista, e tentar de novo resolve (C40)", async ({ browser }) => {
  const { projetista, coordenador: page, codigo, em } = await projetoComProjetista(browser);
  await enviarEPedir(projetista, em("enviar"), [`${codigo}-ARQ-EX-PL-F001-R00.dwg`]);
  await page.setViewportSize(NO_COMPUTADOR);
  await page.goto(em("aprovacoes"));
  await abrirItem(page, "F001");
  const aberta = mesa(page, "Planta F001, R00");
  const cair = naAction('"submissaoId"', (rota) => rota.abort());
  await page.route("**/aprovacoes*", cair);
  await botao(aberta, "Aprovar").click();
  await expect(aberta.getByRole("alert")).toContainText("Não foi possível concluir");
  await page.unroute("**/aprovacoes*", cair);
  await botao(aberta, "Aprovar").click();
  await conferirPedidos(page, 0);

  await abaDaFila(page, /^Publicar/).click();
  await abrirItem(page, "F001");
  await botao(aberta, "Publicar").click();
  const confirmacao = dialogo(page, "Publicar a R00?");
  const cairAoPublicar = naAction('"ressalvas"', (rota) => rota.abort());
  await page.route("**/aprovacoes*", cairAoPublicar);
  await botao(confirmacao, "Publicar").click();
  await expect(confirmacao.getByRole("alert")).toContainText("Não foi possível concluir");
  await page.unroute("**/aprovacoes*", cairAoPublicar);
  await botao(confirmacao, "Publicar").click();
  await expect(page.getByText("R00 publicada", { exact: true })).toBeVisible();
});

test("aprovar, devolver e publicar também pela página do documento, e a mesa avisa do conteúdo da própria pessoa (C41)", async ({ browser }) => {
  test.slow();
  const projeto = await projetoComVizinha(browser);
  const { projetista: pedro, coordenador: carla, vizinha, prancha, em } = projeto;
  await enviarEPedir(
    pedro,
    em("enviar"),
    ["F001", "F002", "F003"].map((folha) => `${prancha(folha)}-R00.dwg`),
  );
  await tornarCoordenador(projeto, "Pedro Projetista");
  const AVISO = "Este conteúdo é seu.";
  for (const [page, avisa] of [[pedro, 1], [carla, 0]] as const) {
    await page.goto(em("aprovacoes"));
    await abrirItem(page, "F001");
    await expect(mesa(page, "Planta F001, R00")).toContainText("Valendo hoje");
    await expect(page.getByText(AVISO)).toHaveCount(avisa);
  }

  const abrirPagina = async (folha: string) => {
    await pedro.goto(em("documentos"));
    await abrirPeloInspetor(pedro, prancha(folha), `Planta ${folha}`);
  };
  await abrirPagina("F001");
  await expect(lateral(pedro)).toContainText(AVISO);
  await expect(quemPassaAVer(pedro)).toContainText("Vizinhos: Estela Vizinha");
  await acionarPeloTeclado(pedro, botao(pedro, "Aprovar"));
  await expect(pedro.getByText("R00 aprovada e compartilhada", { exact: true })).toBeVisible();
  await expect(pedro.getByRole("main")).toContainText("Compartilhado");
  await expect(botao(pedro, "Aprovar")).toHaveCount(0);
  // O botão acionado sumiu, e o foco não se perde com ele.
  await expect(pedro.locator(":focus")).toHaveCount(1);
  await vizinha.goto(em("documentos"));
  await expect(linhasDaLista(vizinha)).toHaveCount(1);

  await botao(pedro, "Publicar com ressalvas").click();
  await campoDasRessalvas(pedro).fill("Conferir o shaft");
  await botao(pedro.getByRole("region", { name: "Publicar a R00 com ressalvas" }), "Publicar com ressalvas").click();
  await botao(dialogo(pedro, "Publicar a R00 com ressalvas?"), "Publicar com ressalvas").click();
  await expect(pedro.getByText("R00 publicada com ressalvas", { exact: true })).toBeVisible();
  await expect(pedro.getByRole("main")).toContainText("Publicado");
  await expect(pedro.getByRole("main")).toContainText("Conferir o shaft");
  await expect(pedro.getByRole("alertdialog")).toHaveCount(0);
  await expect(pedro.locator(":focus")).toHaveCount(1);

  await abrirPagina("F002");
  await botao(pedro, "Devolver").click();
  await pedro.getByLabel(MOTIVO).fill("Falta a cota");
  await botao(pedro.getByRole("region", { name: "Devolver a R00" }), "Devolver").click();
  await expect(doPedido(pedro)).toContainText("Motivo: Falta a cota");
  await expect(botao(pedro, "Devolver")).toHaveCount(0);

  // E pelo inspetor.
  const painel = await abrirNaLista(pedro, em("documentos"), prancha("F003"));
  await botao(painel, "Aprovar").click();
  await expect(pedro.getByText("R00 aprovada e compartilhada", { exact: true })).toBeVisible();
  await botao(painel, "Publicar").click();
  await botao(dialogo(pedro, "Publicar a R00?"), "Publicar").click();
  await expect(pedro.getByText("R00 publicada", { exact: true })).toBeVisible();
  await expect(linhaDoDocumento(pedro, prancha("F003"))).toContainText("Publicado");
  await expect(botao(painel, "Publicar")).toHaveCount(0);
});

test("aba, disciplina e item ficam no endereço, que reproduz a tela; a fila cobre vazia e sem resultado para o filtro (C42)", async ({ page, browser }) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  const em = (resto = "") => `/p/${id}/aprovacoes${resto}`;
  await itemAprovacoes(page).click();
  await conferirPedidos(page, 1);

  await abaDaFila(page, /^Publicar/).click();
  await expect(page).toHaveURL(em("?aba=publicar"));
  await expect(itensDaFila(page)).toHaveCount(4);
  await botao(page, "Disciplina: Todas as disciplinas").click();
  await page.getByRole("menuitem", { name: /^ARQ/ }).click();
  await expect(page).toHaveURL(/\?aba=publicar&disciplina=[\w-]+$/);
  await expect(itensDaFila(page)).toHaveCount(2);
  await abrirItem(page, "RIA-ARQ-EX-PL-F002");
  await expect(page).toHaveURL(/&item=[\w-]+$/);
  await expect(mesa(page, /, R01$/)).toContainText("Valendo hoje");

  const conferir = async (quem: Page) => {
    await expect(abaDaFila(quem, /^Publicar/)).toHaveAttribute("aria-current", "page");
    await expect(quem.getByRole("button", { name: /^Disciplina: ARQ/ })).toBeVisible();
    await expect(itensDaFila(quem)).toHaveCount(2);
    await expect(itemDaFila(quem, "RIA-ARQ-EX-PL-F002")).toHaveAttribute("aria-current", "true");
    await expect(mesa(quem, /, R01$/)).toContainText("Valendo hoje");
  };
  await page.reload();
  await conferir(page);
  const outra = await outraPessoa(browser, { viewport: NO_COMPUTADOR });
  await entrarComo(outra, "Coordenador");
  await outra.goto(page.url());
  await conferir(outra);
  await page.goBack();
  await expect(page.getByText("Escolha um item da lista")).toBeVisible();
  await expect(itensDaFila(page)).toHaveCount(2);

  // O filtro vale para as duas abas. Sem resultado, oferece limpá-lo.
  await abaDaFila(page, /^Pedidos/).click();
  await expect(page.getByText("Nenhum pedido espera decisão nesta disciplina")).toBeVisible();
  await page.getByRole("link", { name: "Limpar filtro" }).click();
  await expect(page).toHaveURL(em());
  await expect(itensDaFila(page)).toHaveCount(1);
  await page.goto(em("?pagina=9"));
  await expect(page.getByText("Não há mais itens")).toBeVisible();
  await page.getByRole("link", { name: "Ir para a primeira página" }).click();
  await expect(itensDaFila(page)).toHaveCount(1);

  const { coordenador, em: noNovo } = await projetoComCoordenador(browser);
  await coordenador.goto(noNovo("aprovacoes"));
  await expect(coordenador.getByText("Nenhum pedido espera decisão", { exact: true })).toBeVisible();
  await expect(coordenador.getByRole("link", { name: "Limpar filtro" })).toHaveCount(0);
  await expect(itemAprovacoes(coordenador)).toHaveAccessibleName("Aprovações");
});

test("a fila mostra que está carregando; se falha, diz e oferece Tentar de novo, sem derrubar a tela (C42)", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  const endereco = `/p/${id}/aprovacoes`;
  await abrirSoComOEsqueleto(page, endereco);
  await expect(page.getByRole("heading", { name: "Aprovações" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Carregando…" })).toBeVisible();
  await expect(itensDaFila(page)).toHaveCount(0);
  await page.unroute(endereco);

  await page.goto(endereco);
  await expect(itensDaFila(page)).toHaveCount(1);
  await cairNaAbaPublicar(page);
  await abaDaFila(page, /^Publicar/).click();
  const aviso = page.getByRole("main").getByRole("alert");
  await expect(aviso).toContainText("Não foi possível carregar a lista.");
  await expect(page.getByRole("heading", { name: "Aprovações", level: 1 })).toBeVisible();
  await expect(itemAprovacoes(page)).toBeVisible();
  await page.unroute(/aba=publicar/);
  await acionarPeloTeclado(page, botao(aviso, "Tentar de novo"));
  await expect(itensDaFila(page)).toHaveCount(4);
  await expect(aviso).toHaveCount(0);
});

test("a segunda página fica no endereço, e decidir o único item dela volta à primeira (C42, C39)", async ({ browser }) => {
  test.setTimeout(180_000);
  const { projetista, coordenador: page, codigo, em } = await projetoComProjetista(browser);
  await page.setViewportSize(NO_COMPUTADOR);
  const folhas = Array.from({ length: 51 }, (_, indice) => `F${String(indice + 1).padStart(3, "0")}`);
  await projetista.goto(em("enviar"));
  await escolher(projetista, ...folhas.map((folha) => arquivo(`${codigo}-ARQ-EX-PL-${folha}-R00.dwg`)));
  await projetista.getByRole("button", { name: "Enviar 51 arquivos" }).click();
  await expect(projetista.getByRole("main").getByRole("heading", { level: 2 })).toHaveText("51 enviados", { timeout: 90_000 });

  await page.goto(em("aprovacoes"));
  await expect(itensDaFila(page)).toHaveCount(50);
  await expect(page.getByText("1 a 50 de 51 pedidos")).toBeVisible();
  await page.getByRole("link", { name: "Próxima página" }).click();
  await expect(page).toHaveURL(em("aprovacoes?pagina=2"));
  await expect(itensDaFila(page)).toHaveCount(1);
  await page.reload();
  await expect(page.getByText("51 a 51 de 51 pedidos")).toBeVisible();
  await itensDaFila(page).getByRole("link").click();
  await expect(page).toHaveURL(/\?pagina=2&item=/);
  await page.getByRole("button", { name: "Aprovar", exact: true }).click();
  await expect(page).toHaveURL(em("aprovacoes"));
  await conferirPedidos(page, 50);

  // O lote cheio, de 50, passa inteiro.
  await page.getByRole("checkbox", { name: "Selecionar todos desta página" }).check();
  await botao(mesa(page, "50 pedidos no lote"), "Aprovar 50").click();
  await botao(dialogo(page, "Aprovar 50 pedidos?"), "Aprovar 50").click();
  await expect(mesa(page, "50 aprovados")).toBeVisible({ timeout: 60_000 });
  await conferirPedidos(page, 0);
});

test("com a R01 compartilhada, a R02 é devolvida, corrigida e aprovada; a outra equipe vê a R01 até lá, e Publicar avisa da mais nova (C50, C36)", async ({ browser }) => {
  test.slow();
  const { projetista, coordenador: page, vizinha, prancha, em } = await projetoComVizinha(browser);
  const f1 = prancha("F001");
  const vizinhaVe = async (rxx: string) => {
    await vizinha.goto(em("documentos"));
    await expect(linhasDaLista(vizinha)).toHaveCount(1);
    await expect(linhaDoDocumento(vizinha, f1)).toContainText(rxx);
    for (const outra of ["R01", "R02"].filter((nome) => nome !== rxx)) {
      await expect(linhaDoDocumento(vizinha, f1)).not.toContainText(outra);
    }
    await expect(linhaDoDocumento(vizinha, f1)).not.toContainText(/WIP|Devolvida|esperando/);
  };
  /** O aviso nos três lugares, e o que ele diz da situação da mais nova. */
  const conferirAviso = async (selo: RegExp, frase: string) => {
    await page.goto(em("aprovacoes?aba=publicar"));
    await expect(itemDaFila(page, f1)).toContainText("R01");
    await expect(itemDaFila(page, f1)).toContainText(selo);
    await abrirItem(page, f1);
    const aberta = mesa(page, "Planta F001, R01");
    await expect(aberta).toContainText(frase);
    await botao(aberta, "Publicar").click();
    await expect(dialogo(page, "Publicar a R01?")).toContainText(frase);
    await botao(dialogo(page, "Publicar a R01?"), "Voltar").click();
    await caixa(page, f1).check();
    await expect(mesa(page, "1 revisão no lote")).toContainText("1 tem uma revisão mais nova a caminho.");
  };

  await mandar(projetista, em("enviar"), [arquivo(`${f1}-R00.dwg`)]);
  await enviarEPedir(projetista, em("enviar"), [`${f1}-R01.dwg`]);
  await page.goto(em("aprovacoes"));
  await abrirItem(page, f1);
  await botao(mesa(page, "Planta F001, R01"), "Aprovar").click();
  await conferirPedidos(page, 0);
  await vizinhaVe("R01");

  await mandar(projetista, em("enviar"), [arquivo(`${f1}-R02.dwg`)]);
  await conferirAviso(/R02\s*em WIP/, "A R02, mais nova, está em WIP.");
  // Pela página do documento, o texto e o pedido.
  await projetista.goto(em("documentos"));
  await linhaDoDocumento(projetista, f1).getByRole("link").click();
  await painelDoDocumento(projetista, "Planta F001").getByRole("button", { name: /^Pedir aprovação/ }).first().click();
  await botao(projetista.getByRole("region", { name: "Pedir aprovação da R02" }), "Pedir aprovação").click();
  await expect(projetista.getByText("Aprovação pedida", { exact: true })).toBeVisible();
  await conferirAviso(/R02\s*esperando decisão/, "A R02, mais nova, espera a sua decisão.");
  await vizinhaVe("R01");

  await page.goto(em("aprovacoes"));
  await abrirItem(page, f1);
  const r02 = mesa(page, "Planta F001, R02");
  await expect(r02).toContainText("A R01 vai para Arquivado");
  await expect(r02.getByRole("link", { name: "Abrir a R01, que está valendo" })).toHaveAttribute("href", /\?rev=R01$/);
  await botao(r02, "Devolver").click();
  await r02.getByLabel(MOTIVO).fill("Falta a cota do eixo B\nRever o selo");
  await botao(r02, "Devolver").click();
  await conferirPedidos(page, 0);
  await conferirAviso(/R02\s*devolvida/, "A R02, mais nova, foi devolvida");
  await vizinhaVe("R01");

  // Do lado da equipe: a etiqueta na lista e o motivo no inspetor e na página.
  const painel = await abrirNaLista(projetista, em("documentos"), f1);
  await expect(linhaDoDocumento(projetista, f1)).toContainText("Devolvida");
  await expect(doPedido(painel)).toContainText("Motivo: Falta a cota do eixo B\nRever o selo", { useInnerText: true });
  await expect(doPedido(painel)).toContainText("Carla Coordenadora devolveu a R02");
  await painel.getByRole("link", { name: "Abrir", exact: true }).click();
  await expect(doPedido(projetista)).toContainText("Motivo: Falta a cota do eixo B\nRever o selo", { useInnerText: true });

  await enviarEPedir(projetista, em("enviar"), [`${f1}-R02.dwg`], "Cota do eixo B incluída");
  await page.goto(em("aprovacoes"));
  await conferirPedidos(page, 1);
  await expect(itemDaFila(page, f1)).toContainText("R02 v2");
  await abrirItem(page, f1);
  await expect(r02.getByRole("region", { name: "Devolução anterior" })).toContainText("R02 v1");
  await expect(r02.getByRole("region", { name: "Devolução anterior" })).toContainText("Falta a cota do eixo B");
  await expect(r02).toContainText("O que mudou: Cota do eixo B incluída");
  await botao(r02, "Aprovar").click();
  await conferirPedidos(page, 0);
  await vizinhaVe("R02");
  await page.goto(em("aprovacoes?aba=publicar"));
  await expect(itensDaFila(page)).toHaveCount(1);
  await expect(itemDaFila(page, f1)).not.toContainText(/WIP|esperando|devolvida/);
});

test("o texto digitado em Enviar chega à mesa e, depois da aprovação, à outra equipe (C34)", async ({ browser }) => {
  test.slow();
  const { projetista, coordenador: page, vizinha, prancha, em } = await projetoComVizinha(browser);
  const f1 = prancha("F001");
  // Só há o que mudou a partir do segundo envio.
  await mandar(projetista, em("enviar"), [arquivo(`${f1}-R00.dwg`)]);
  await enviarEPedir(projetista, em("enviar"), [`${f1}-R01.dwg`], "Escada deslocada para o eixo C");
  await vizinha.goto(em("documentos"));
  await expect(vizinha.getByText("Ainda não há documentos")).toBeVisible();

  await page.goto(em("aprovacoes"));
  await abrirItem(page, f1);
  const aberta = mesa(page, "Planta F001, R01");
  await expect(aberta).toContainText("O que mudou: Escada deslocada para o eixo C");
  await botao(aberta, "Aprovar").click();
  await conferirPedidos(page, 0);

  const painel = await abrirNaLista(vizinha, em("documentos"), f1);
  await expect(painel).toContainText("O que mudou: Escada deslocada para o eixo C");
  await painel.getByRole("link", { name: "Abrir", exact: true }).click();
  await expect(lateral(vizinha)).toContainText("O que mudou: Escada deslocada para o eixo C");
});

test("vendo outra revisão, quem decide é levado à do pedido; em uma versão anterior, não decide (C41)", async ({ browser }) => {
  test.slow();
  const { projetista, coordenador: page, prancha, em } = await projetoComVizinha(browser);
  const f1 = prancha("F001");
  await enviarEPedir(projetista, em("enviar"), [`${f1}-R00.dwg`]);
  await page.goto(em("aprovacoes"));
  await abrirItem(page, f1);
  await botao(mesa(page, "Planta F001, R00"), "Aprovar").click();
  await conferirPedidos(page, 0);
  await projetista.goto(em("enviar"));
  await escolher(projetista, arquivo(`${f1}-R01.dwg`));
  await naoPedirAprovacao(projetista);
  await enviarTudo(projetista, 1);
  await enviarEPedir(projetista, em("enviar"), [`${f1}-R01.dwg`]);

  const painel = await abrirNaLista(page, em("documentos"), f1);
  await expect(botao(painel, "Aprovar")).toHaveCount(0);
  await expect(botao(painel, "Publicar")).toBeVisible();
  await painel.getByRole("link", { name: "Abrir a R01 para decidir" }).click();
  await expect(page).toHaveURL(/\?rev=R01$/);
  await expect(botao(page, "Aprovar")).toBeVisible();
  await page.goto(`${page.url()}&versao=1`);
  await expect(page.getByText("Você está vendo a v1 da R01")).toBeVisible();
  await expect(botao(page, "Aprovar")).toHaveCount(0);
  await expect(botao(page, "Devolver")).toHaveCount(0);
});

test("em 360 px, a mesa toma o lugar da lista, e fila, decisão, lote e confirmação cabem, com folga de toque (C37, C38, C39)", async ({ browser }) => {
  test.slow();
  const { projetista, coordenador: page, codigo, em } = await projetoComProjetista(browser);
  await enviarEPedir(
    projetista,
    em("enviar"),
    ["F001", "F002", "F003"].map((folha) => ({ ...pdf(folha), name: `${codigo}-ARQ-EX-PL-${folha}-R00.pdf` })),
  );
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(em("aprovacoes"));
  await conferirPedidos(page, 3);
  await conferirFolgaDeToque(page, page.getByRole("navigation", { name: "Aprovações" }));
  const alvo = (await page.locator("label").filter({ has: caixa(page, `${codigo}-ARQ-EX-PL-F002`) }).boundingBox())!;
  expect(Math.min(alvo.width, alvo.height)).toBeGreaterThanOrEqual(44);

  await abrirItem(page, "F001");
  const primeira = mesa(page, "Planta F001, R00");
  await expect(primeira).toContainText("Valendo hoje");
  await expect(itensDaFila(page).first()).toBeHidden();
  await expect(botao(primeira, "Aprovar")).toBeInViewport({ ratio: 1 });
  await esperarDesenho(page);
  await conferirFolgaDeToque(page, primeira);
  // A prancha não fica por baixo do que vem depois dela.
  const zoom = (await primeira.getByRole("group", { name: "Zoom" }).boundingBox())!;
  const primeiroFato = (await primeira.getByText("Revisão", { exact: true }).boundingBox())!;
  expect(primeiroFato.y).toBeGreaterThanOrEqual(zoom.y + zoom.height);
  await botao(primeira, "Devolver").click();
  await expect(primeira.getByRole("heading", { name: "Devolver a R00" })).toBeInViewport({ ratio: 1 });
  await conferirFolgaDeToque(page, primeira);
  await botao(primeira, "Voltar").click();
  await botao(primeira, "Fechar").click();
  await expect(itensDaFila(page)).toHaveCount(3);
  await expect(itensDaFila(page).first()).toBeVisible();

  // Marcar não tira a lista da frente: o resumo só abre quando pedido.
  for (const folha of ["F001", "F002"]) await caixa(page, `${codigo}-ARQ-EX-PL-${folha}`).check();
  await expect(page.getByText("2 pedidos selecionados")).toBeVisible();
  await expect(itensDaFila(page).first()).toBeVisible();
  expect(await sobraNaLargura(page)).toBe(0);
  await botao(page, "Ver resumo").click();
  const lote = mesa(page, "2 pedidos no lote");
  await conferirFolgaDeToque(page, lote);
  await botao(lote, "Aprovar 2").click();
  const confirmacao = dialogo(page, "Aprovar 2 pedidos?");
  await expect(confirmacao).toBeInViewport({ ratio: 1 });
  // Enquanto cresce para aparecer, tudo nele mede menos.
  await confirmacao.evaluate((aberto) => Promise.all(aberto.getAnimations().map(({ finished }) => finished)));
  await conferirFolgaDeToque(page, confirmacao);
  await botao(confirmacao, "Aprovar 2").click();
  const resultado = mesa(page, "2 aprovados");
  await conferirFolgaDeToque(page, resultado);
  await botao(resultado, "Entendi").click();
  await conferirPedidos(page, 1);

  await abaDaFila(page, /^Publicar/).click();
  await abrirItem(page, "F001");
  await botao(primeira, "Publicar com ressalvas").click();
  await conferirFolgaDeToque(page, primeira);
});

test("em 1440 e 1280 px, quem passa a ver, a devolução anterior e o que mudou estão à vista sem rolar, e um sinal diz que há mais abaixo (C37)", async ({ browser }) => {
  test.slow();
  const projeto = await projetoComVizinha(browser);
  const { projetista: pedro, coordenador: carla, prancha, em } = projeto;
  const f1 = prancha("F001");
  await mandar(pedro, em("enviar"), [arquivo(`${f1}-R00.dwg`)]);
  await enviarEPedir(pedro, em("enviar"), [{ ...pdf("v1"), name: `${f1}-R01.pdf` }], "Porta P3 mais larga");
  await carla.goto(em("aprovacoes"));
  await abrirItem(carla, f1);
  const aberta = mesa(carla, "Planta F001, R01");
  await botao(aberta, "Devolver").click();
  await aberta.getByLabel(MOTIVO).fill("Falta a cota do eixo B");
  await botao(aberta, "Devolver").click();
  await conferirPedidos(carla, 0);
  await enviarEPedir(pedro, em("enviar"), [{ ...pdf("v2"), name: `${f1}-R01.pdf` }], "Cota do eixo B incluída");
  await tornarCoordenador(projeto, "Pedro Projetista");

  // Com o aviso de conteúdo próprio, que também ocupa a mesa.
  await pedro.goto(em("aprovacoes"));
  await abrirItem(pedro, f1);
  const dele = mesa(pedro, "Planta F001, R01");
  await esperarDesenho(pedro);
  for (const [width, height] of [[1440, 900], [1280, 800]] as const) {
    await pedro.setViewportSize({ width, height });
    const onde = `${width} x ${height}`;
    await conferirAVista(dele, dele.getByText("Este conteúdo é seu."), onde);
    await conferirAVista(dele, quemPassaAVer(dele), onde);
    await conferirAVista(dele, dele.getByRole("region", { name: "Devolução anterior" }), onde);
    await conferirAVista(dele, dele.getByText("Cota do eixo B incluída"), onde);
    const desenho = (await dele.getByRole("group", { name: "Desenho" }).boundingBox())!;
    expect(desenho.height, onde).toBeLessThanOrEqual(height * 0.3);
    expect(desenho.height, onde).toBeGreaterThanOrEqual(170);
    await expect(botao(dele, "Aprovar"), onde).toBeInViewport({ ratio: 1 });
  }

  // Os arquivos ficaram abaixo: o sinal diz isso e some quando a pessoa chega a eles.
  await expect(maisAbaixo(dele)).toBeVisible();
  const arquivos = dele.getByRole("region", { name: "Arquivos" });
  await arquivos.getByRole("button", { name: /^Baixar/ }).scrollIntoViewIfNeeded();
  await arquivos.hover();
  await pedro.mouse.wheel(0, 2_000);
  await expect(maisAbaixo(dele)).toHaveCount(0);
  await conferirAVista(dele, arquivos, "no fim da mesa");
});

test("a lista e a mesa não mudam de lugar entre carregando, sem item e com item, e o nome de quem pediu fica em uma linha (C42)", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  const medidas = async (tabela: Locator) => {
    const linha = tabela.locator("tbody tr").first();
    const caixaDaLista = await tabela.locator("xpath=ancestor::*[contains(@class,'@container/lista')]").boundingBox();
    const [titulo, primeira] = [await tabela.locator("thead th").nth(1).boundingBox(), await linha.boundingBox()];
    return [caixaDaLista!.x + caixaDaLista!.width, titulo!.x, primeira!.y, primeira!.height].map(Math.round);
  };
  for (const [largura, resto] of [
    [1440, ""],
    [1024, ""],
    [1440, "?aba=publicar"],
  ] as const) {
    await page.setViewportSize({ width: largura, height: 900 });
    const endereco = `/p/${id}/aprovacoes${resto}`;
    await abrirSoComOEsqueleto(page, endereco);
    await expect(page.getByRole("status").filter({ hasText: "Carregando…" })).toBeVisible();
    const carregando = await medidas(page.locator("table[aria-hidden]"));
    await page.unroute(endereco);
    await page.goto(endereco);
    await expect(itensDaFila(page).first()).toBeVisible();
    const semItem = await medidas(fila(page));
    for (const [indice, valor] of semItem.entries()) {
      expect(Math.abs(valor - carregando[indice]!), `${endereco} em ${largura}, medida ${indice}: ${carregando} e ${semItem}`).toBeLessThanOrEqual(1);
    }
    await itensDaFila(page).first().getByRole("link").click();
    await expect(page.getByRole("main")).toContainText("Valendo hoje");
    expect(await medidas(fila(page))).toEqual(semItem);
  }
  await page.setViewportSize(NO_COMPUTADOR);
  await page.goto(`/p/${id}/aprovacoes`);
  const quem = itensDaFila(page).first().getByText(/^Projetista de /);
  await expect(quem).toBeVisible();
  expect((await quem.boundingBox())!.height).toBeLessThanOrEqual(21);
});

test("ao carregar, o título e as barras de Pedido já ficam à direita, e em 360 px a linha tem a altura da que vem, em cada aba (C42)", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  /** Do título e do que está na célula, e não das caixas da tabela. */
  const daSegundaColuna = (tabela: Locator) =>
    tabela.evaluate((elemento) => {
      const lados = (alvo: Element) => {
        const texto = document.createRange();
        texto.selectNodeContents(alvo);
        const { left, right } = texto.getBoundingClientRect();
        return { left: Math.round(left), right: Math.round(right) };
      };
      const celulas = elemento.querySelectorAll("tbody tr:first-child td");
      return { titulo: lados(elemento.querySelectorAll("thead th")[2]!), fim: lados(celulas[2]!).right };
    });
  const alturaDaPrimeira = async (tabela: Locator) => (await tabela.locator("tbody tr").first().boundingBox())!.height;
  for (const aba of ["pedidos", "publicar"]) {
    const endereco = `/p/${id}/aprovacoes?aba=${aba}`;
    await page.setViewportSize({ width: 1440, height: 900 });
    await abrirSoComOEsqueleto(page, endereco);
    const esqueleto = page.locator("table[aria-hidden]");
    await expect(esqueleto).toBeVisible();
    const colunaCarregando = await daSegundaColuna(esqueleto);
    await page.setViewportSize({ width: 360, height: 800 });
    const alturaCarregando = await alturaDaPrimeira(esqueleto);
    await page.unroute(endereco);

    await page.goto(endereco);
    await expect(itensDaFila(page).first()).toBeVisible();
    const altura = await alturaDaPrimeira(fila(page));
    expect.soft(Math.abs(altura - alturaCarregando), `${aba}: ${alturaCarregando} e ${altura}`).toBeLessThanOrEqual(2);
    await page.setViewportSize({ width: 1440, height: 900 });
    expect.soft(colunaCarregando, aba).toEqual(await daSegundaColuna(fila(page)));
  }
});

test("na aba Publicar, o fim da mesa não encosta no rodapé sem dizer que há mais abaixo, em nenhuma altura de tela (C38)", async ({ page }) => {
  test.slow();
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/p/${id}/aprovacoes?aba=publicar`);
  await abrirItem(page, "RIA-ARQ-EX-PL-F002");
  const aberta = mesa(page, "Planta baixa do pavimento tipo, R01");
  const ultimo = aberta.getByRole("region", { name: "Arquivos" }).getByRole("button", { name: /^Baixar/ }).last();
  await expect(ultimo).toBeAttached();
  await esperarDesenho(page);
  const semRespiro = () =>
    ultimo.evaluate(async (botao) => {
      // O sinal responde à nova altura no quadro seguinte.
      for (let quadro = 0; quadro < 3; quadro++) await new Promise(requestAnimationFrame);
      let area = botao.parentElement!;
      while (getComputedStyle(area).overflowY !== "auto") area = area.parentElement!;
      if (area.nextElementSibling) return 0;
      return Math.max(0, 12 - (area.getBoundingClientRect().bottom - botao.getBoundingClientRect().bottom));
    });
  for (const width of [1024, 1280, 1440]) {
    for (let height = 760; height <= 1080; height += 8) {
      await page.setViewportSize({ width, height });
      await expect.poll(semRespiro, `${width} x ${height}`).toBe(0);
    }
  }
});

test("o Esc não descarta o motivo nem as ressalvas já digitados, e um aviso que some não tira o foco deles (C37, C38, C40)", async ({ browser }) => {
  test.slow();
  const { projetista, coordenador: page, codigo, em } = await projetoComProjetista(browser);
  const f = (folha: string) => `${codigo}-ARQ-EX-PL-${folha}`;
  await enviarEPedir(projetista, em("enviar"), [`${f("F001")}-R00.dwg`]);
  await enviarEPedir(projetista, em("enviar"), [`${f("F002")}-R00.dwg`]);
  await page.setViewportSize(NO_COMPUTADOR);
  await page.goto(em("aprovacoes"));
  await abrirItem(page, "F001");
  await acionarPeloTeclado(page, botao(mesa(page, "Planta F001, R00"), "Aprovar"));
  const avisos = page.getByRole("region", { name: /^Confirmações/ }).getByRole("listitem");
  await expect(avisos).toHaveCount(1);
  const segunda = mesa(page, "Planta F002, R00");
  await expect(page.getByRole("heading", { name: "Planta F002, R00" })).toBeFocused();

  // Passa pelo aviso com o Tab e abre o motivo enquanto ele ainda está na tela.
  await irComTab(page, avisos);
  await botao(segunda, "Devolver").click();
  const motivo = segunda.getByLabel(MOTIVO);
  await motivo.click();
  const texto = "Falta a cota do eixo B e o carimbo está com a data antiga; confira também a escala do corte.";
  await page.keyboard.type(texto, { delay: 60 });
  await expect(avisos).toHaveCount(0);
  await expect(motivo).toBeFocused();
  await expect(motivo).toHaveValue(texto);

  await page.keyboard.press("Escape");
  await expect(motivo).toBeFocused();
  await expect(motivo).toHaveValue(texto);
  // Sem nada digitado, fecha como sempre.
  await motivo.fill("");
  await page.keyboard.press("Escape");
  await expect(segunda).toHaveCount(0);

  await abaDaFila(page, /^Publicar/).click();
  await abrirItem(page, "F001");
  const primeira = mesa(page, "Planta F001, R00");
  await acionarPeloTeclado(page, botao(primeira, "Publicar com ressalvas"));
  await escreverPeloTeclado(page, campoDasRessalvas(primeira), "Conferir o shaft");
  await page.keyboard.press("Escape");
  await expect(campoDasRessalvas(primeira)).toBeFocused();
  await expect(campoDasRessalvas(primeira)).toHaveValue("Conferir o shaft");

  // Também no inspetor de Documentos, ao lado da lista e por cima dela.
  for (const largura of [1440, 360]) {
    await page.setViewportSize({ width: largura, height: 800 });
    await page.goto(em("documentos"));
    await linhaDoDocumento(page, f("F002")).getByRole("link").click();
    const painel = page.getByRole(largura < 1024 ? "dialog" : "complementary", { name: "Planta F002" });
    await botao(painel, "Devolver").first().click();
    await painel.getByLabel(MOTIVO).fill("Falta o selo");
    await page.keyboard.press("Escape");
    await expect(painel.getByLabel(MOTIVO)).toHaveValue("Falta o selo");
    await expect(painel.getByLabel(MOTIVO)).toBeFocused();
    await painel.getByLabel(MOTIVO).fill("");
    await page.keyboard.press("Escape");
    await expect(painel).toHaveCount(0);
  }
});

test("o resumo do lote só fala em Arquivado como consequência de aprovar, e os botões de devolver ficam lado a lado (C39)", async ({ browser }) => {
  test.slow();
  const { projetista, coordenador: page, prancha, em } = await projetoComVizinha(browser);
  const f1 = prancha("F001");
  await enviarEPedir(projetista, em("enviar"), [`${f1}-R00.dwg`]);
  await page.goto(em("aprovacoes"));
  await abrirItem(page, f1);
  await botao(mesa(page, "Planta F001, R00"), "Aprovar").click();
  await conferirPedidos(page, 0);
  await enviarEPedir(projetista, em("enviar"), [`${f1}-R01.dwg`]);
  await page.goto(em("aprovacoes"));
  await caixa(page, f1).check();
  const lote = mesa(page, "1 pedido no lote");
  await expect(lote.getByText("Se aprovar, 1 revisão anterior vai para Arquivado.", { exact: true })).toBeVisible();
  await botao(lote, "Devolver 1").click();
  await expect(lote.getByRole("region", { name: "Devolver 1 pedido" })).toBeVisible();
  await expect(lote.getByText(/Arquivado/)).toHaveCount(0);

  const formulario = lote.getByRole("region", { name: "Devolver 1 pedido" });
  expect(await formulario.evaluate((alvo) => getComputedStyle(alvo).borderTopWidth)).toBe("0px");
  for (const [width, height] of [[1280, 800], [360, 640]] as const) {
    await page.setViewportSize({ width, height });
    if (width === 360) {
      await botao(page, "Ver resumo").click();
      await expect(formulario).toBeVisible();
    }
    const [devolver, voltar] = [await botao(formulario, "Devolver 1").boundingBox(), await botao(formulario, "Voltar").boundingBox()];
    expect(voltar!.y, `${width} px`).toBe(devolver!.y);
    expect(voltar!.x, `${width} px`).toBeGreaterThan(devolver!.x + devolver!.width);
    await expect(botao(formulario, "Voltar"), `${width} px`).toBeInViewport({ ratio: 1 });
  }
});

test("na mesa de aprovações, Esc sai da tela cheia da prancha sem fechar a mesa e devolve o foco ao botão", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  await page.goto(`/p/${id}/aprovacoes`);
  await abrirItem(page, "RIA-EST-EX-PL-F001");
  const aberta = mesa(page, "Formas do térreo, R01");
  await esperarDesenho(page);

  await aberta.getByRole("button", { name: "Tela cheia" }).click();
  await expect(aberta.getByRole("button", { name: "Sair da tela cheia" })).toBeVisible();
  await expect(visualizador(page)).toContainText("RIA-EST-EX-PL-F001");
  await expect(visualizador(page)).toContainText("R01");

  await page.keyboard.press("Escape");
  await expect(aberta).toBeVisible();
  await expect(aberta.getByRole("button", { name: "Tela cheia" })).toBeFocused();
});
