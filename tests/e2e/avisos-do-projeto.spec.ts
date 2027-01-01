import { expect, test, type Locator, type Page } from "@playwright/test";
import { chamarAction } from "./apoio/action";
import {
  abaDaFila,
  abrirItem,
  abrirSoComOEsqueleto,
  botao,
  cairEmTodosOsAvisos,
  caixa,
  convidar,
  dialogo,
  enviarEPedir,
  mesa,
  NO_COMPUTADOR,
  projetoComVizinha,
} from "./apoio/aprovacoes";
import { contarMaisDe99, dadosDeApontamento, projetoComComentarios, sino } from "./apoio/avisos";
import { busca, linhaDoDocumento, pastaAtual } from "./apoio/documentos";
import { arquivo, naAction } from "./apoio/envio";
import { pdf, prancha as visualizador, trocaDeRevisao } from "./apoio/pagina-do-documento";
import { entrarComo, abrirDaLista, itensDoMenu, PROJETO_SEMEADO } from "./apoio/projeto";
import { mandar } from "./apoio/revisoes";
import { acionarPeloTeclado, irComTab } from "./apoio/teclado";
import { conferirFolgaDeToque, sobraNaLargura } from "./apoio/tela";

test.use({ viewport: NO_COMPUTADOR });

const NO_CELULAR = { width: 360, height: 640 };

const filtro = (page: Page, nome: RegExp) =>
  page.getByRole("navigation", { name: "Filtro dos avisos" }).getByRole("link", { name: nome });
const aviso = (page: Page, texto: string | RegExp) => page.getByRole("main").getByRole("link", { name: texto });
const marcarTodos = (page: Page) => botao(page, "Marcar todos como lidos");

async function conferirSino(page: Page, naoLidos: number) {
  const nome = naoLidos === 0 ? "Avisos" : `Avisos, ${naoLidos} ${naoLidos === 1 ? "não lido" : "não lidos"}`;
  await expect(sino(page)).toHaveAccessibleName(nome);
  await expect(sino(page).locator("strong")).toHaveText(naoLidos === 0 ? [] : [String(naoLidos)]);
}

/** Pelo sino, e não pelo endereço: a contagem é a de quando a pessoa chega a qualquer página do projeto. */
async function abrirPeloSino(page: Page, naoLidos: number) {
  await conferirSino(page, naoLidos);
  await sino(page).click();
  await expect(page.getByRole("heading", { level: 1, name: "Avisos" })).toBeVisible();
  await expect(sino(page)).toHaveAttribute("aria-current", "page");
  await expect(filtro(page, /^Não lidos/)).toHaveText(`Não lidos (${naoLidos})`);
}

type Projeto = Awaited<ReturnType<typeof projetoComVizinha>>;

/** Do envio à publicação, em uma prancha. Quem coordena fica em Aprovações. */
async function publicar({ coordenador, projetista, prancha, em }: Projeto, folha: string, rxx: string) {
  await enviarEPedir(projetista, em("enviar"), [pdf(`${prancha(folha)}-${rxx}.pdf`)]);
  await coordenador.goto(em("aprovacoes"));
  await abrirItem(coordenador, prancha(folha));
  await botao(mesa(coordenador, `Planta ${folha}, ${rxx}`), "Aprovar").click();
  await expect(abaDaFila(coordenador, /^Pedidos/)).toHaveText("Pedidos (0)");
  await abaDaFila(coordenador, /^Publicar/).click();
  await abrirItem(coordenador, prancha(folha));
  await botao(mesa(coordenador, `Planta ${folha}, ${rxx}`), "Publicar").click();
  await botao(dialogo(coordenador, `Publicar a ${rxx}?`), "Publicar").click();
  await expect(abaDaFila(coordenador, /^Publicar/)).toHaveText("Publicar (0)");
}

const abrirRevisao = async (page: Page, rxx: string) => {
  await expect(page).toHaveURL(new RegExp(`/documentos/[\\w-]+\\?rev=${rxx}$`));
  await expect(trocaDeRevisao(page)).toHaveAccessibleName(`Revisão ${rxx}. Trocar`);
};

test("do pedido à devolução: cada aviso leva ao item, e o sino já chega com o número certo (C28)", async ({ browser }) => {
  test.slow();
  const projeto = await projetoComVizinha(browser);
  const { coordenador, projetista, prancha, em } = projeto;
  const colega = await convidar(browser, projeto, { chamada: "Paula Projetista", papel: "Projetista", equipe: "Projetos" });
  await enviarEPedir(projetista, em("enviar"), [`${prancha("F001")}-R00.dwg`]);

  await coordenador.goto(em("documentos"));
  await abrirPeloSino(coordenador, 1);
  await aviso(coordenador, `Não lido: Pedro Projetista pediu a aprovação de ${prancha("F001")}-R00`).click();
  await expect(coordenador).toHaveURL(new RegExp(`/aprovacoes\\?item=[\\w-]+$`));
  const pedido = mesa(coordenador, "Planta F001, R00");
  await expect(pedido).toBeVisible();
  await conferirSino(coordenador, 0);

  // Ao voltar, a lista não é a que estava guardada.
  await coordenador.goBack();
  await expect(coordenador.getByText("Nenhum aviso não lido")).toBeVisible();
  await conferirSino(coordenador, 0);
  await coordenador.goForward();

  await botao(pedido, "Devolver").click();
  await pedido.getByLabel("O que precisa ser corrigido").fill("Falta a cota do eixo B");
  await botao(pedido, "Devolver").click();
  await expect(abaDaFila(coordenador, /^Pedidos/)).toHaveText("Pedidos (0)");
  // O pedido já não espera decisão: o aviso dele some também de Todos.
  await coordenador.goto(em("avisos?filtro=todos"));
  await expect(coordenador.getByText("Ainda não há avisos")).toBeVisible();
  await expect(coordenador.getByText("0 avisos")).toHaveCount(0);

  // Quem pediu e o resto da equipe: a leitura de um não é a do outro.
  for (const daEquipe of [projetista, colega]) {
    await daEquipe.goto(em("documentos"));
    await abrirPeloSino(daEquipe, 1);
    await expect(daEquipe.getByRole("main")).toContainText("Motivo: Falta a cota do eixo B");
    await aviso(daEquipe, /devolveu o pedido de/).click();
    await abrirRevisao(daEquipe, "R00");
    await conferirSino(daEquipe, 0);
  }
});

test("com a página aberta, o pedido que outro coordenador decide não impede de abrir os demais (C28)", async ({ browser }) => {
  test.slow();
  const projeto = await projetoComVizinha(browser);
  const { codigo, coordenador, projetista, vizinha, prancha, daVizinha, em } = projeto;
  const outro = await convidar(browser, projeto, { chamada: "Célio Coordenador", papel: "Coordenador" });
  await enviarEPedir(projetista, em("enviar"), [`${prancha("F001")}-R00.dwg`]);
  await enviarEPedir(projetista, em("enviar"), [`${codigo}-EST-EX-PL-F001-R00.dwg`]);
  await enviarEPedir(vizinha, em("enviar"), [`${daVizinha("F001")}-R00.dwg`]);
  // Devolver, e não aprovar: a revisão compartilhada seria outro aviso para quem coordena.
  const devolver = async (codigoDaPrancha: string) => {
    await outro.goto(em("aprovacoes"));
    await abrirItem(outro, codigoDaPrancha);
    const pedido = mesa(outro, "Planta F001, R00");
    await botao(pedido, "Devolver").click();
    await pedido.getByLabel("O que precisa ser corrigido").fill("Falta a cota do eixo B");
    await botao(pedido, "Devolver").click();
    await expect(outro.getByRole("table", { name: "Pedidos" })).not.toContainText(codigoDaPrancha);
  };

  await coordenador.goto(em("documentos"));
  await abrirPeloSino(coordenador, 3);
  await expect(aviso(coordenador, /pediu a aprovação/).first()).toContainText(daVizinha("F001"));
  await devolver(daVizinha("F001"));
  await aviso(coordenador, prancha("F001")).click();
  await expect(coordenador).toHaveURL(/\/aprovacoes\?item=[\w-]+$/);
  await expect(mesa(coordenador, "Planta F001, R00")).toContainText(prancha("F001"));
  // O decidido pelo outro e o que acabou de ser lido.
  await conferirSino(coordenador, 1);

  // No próprio pedido que já não espera decisão, a pessoa fica sabendo.
  await abrirPeloSino(coordenador, 1);
  await devolver(`${codigo}-EST-EX-PL-F001`);
  await aviso(coordenador, `${codigo}-EST-EX-PL-F001`).click();
  await expect(coordenador.getByRole("heading", { level: 1, name: "Aprovações" })).toBeVisible();
  await expect(coordenador.getByText("Esta revisão já foi decidida, ou não existe mais.")).toBeVisible();
  await conferirSino(coordenador, 0);
});

test("o aviso de acesso a uma pasta com um documento abre aquele lugar em Documentos (C26)", async ({ browser }) => {
  test.slow();
  const { id: projetoId, coordenador, projetista, vizinha, prancha, em } = await projetoComVizinha(browser);
  const { disciplinaId } = await dadosDeApontamento(coordenador, em);
  const subpasta = { projetoId, disciplinaId, fase: "EXECUTIVO", maeId: null, nome: "Plantas" };
  const pastaId = /"pastaId":"([\w-]+)"/.exec(await chamarAction(coordenador, "criarSubpasta", subpasta))![1];
  await mandar(projetista, em(`enviar?pasta=${pastaId}`), [arquivo(`${prancha("F001")}-R00.dwg`)]);
  // Fora da subpasta, para que só o lugar certo a deixe de fora.
  await mandar(projetista, em("enviar"), [arquivo(`${prancha("F002")}-R00.dwg`)]);

  await coordenador.goto(em(`documentos?disciplina=${disciplinaId}&fase=EXECUTIVO&pasta=${pastaId}&painel=acesso`));
  const acesso = coordenador.getByRole("complementary", { name: "Acesso à pasta" });
  await acesso.getByLabel("Equipe ou pessoa").selectOption({ label: "Vizinhos" });
  await acesso.getByLabel("Em elaboração (WIP)").check();
  await botao(acesso, "Liberar acesso").click();
  await expect(acesso.getByRole("listitem")).toContainText("Equipe Vizinhos");

  await vizinha.goto(em("documentos"));
  await abrirPeloSino(vizinha, 1);
  await aviso(vizinha, "Carla Coordenadora liberou seu acesso a documentos de Arquitetura, em Executivo / Plantas").click();
  await expect(vizinha).toHaveURL(em(`documentos?disciplina=${disciplinaId}&fase=EXECUTIVO&pasta=${pastaId}`));
  await expect(pastaAtual(vizinha)).toContainText("Plantas");
  await expect(vizinha.getByRole("main").getByText("Arquitetura / Executivo / Plantas", { exact: true })).toBeVisible();
  await expect(linhaDoDocumento(vizinha, prancha("F001"))).toBeVisible();
  await conferirSino(vizinha, 0);
});

test("a obra sabe que a revisão que baixou foi substituída e chega à nova, também em 360 px (C29)", async ({ browser }) => {
  test.setTimeout(180_000);
  const projeto = await projetoComVizinha(browser);
  const { prancha, em } = projeto;
  const obras: Page[] = [];
  for (const chamada of ["Otávio da Obra", "Olga da Obra"]) obras.push(await convidar(browser, projeto, { chamada, papel: "Obra" }));
  await obras[1].setViewportSize(NO_CELULAR);

  await publicar(projeto, "F001", "R00");
  for (const obra of obras) {
    await obra.goto(em("documentos"));
    await abrirPeloSino(obra, 1);
    await aviso(obra, `${prancha("F001")}-R00 publicada por`).click();
    await abrirRevisao(obra, "R00");
    await expect(visualizador(obra)).toBeVisible();
    const baixado = obra.waitForEvent("download");
    await obra.getByRole("button", { name: /^Baixar/ }).first().click();
    await baixado;
  }

  await publicar(projeto, "F001", "R01");
  for (const obra of obras) {
    await obra.goto(em("documentos"));
    await abrirPeloSino(obra, 1);
    const substituida = aviso(obra, `A R00 que você baixou foi substituída por ${prancha("F001")}-R01`);
    await expect(substituida).toBeVisible();
    expect(await sobraNaLargura(obra)).toBe(0);
    await substituida.click();
    await abrirRevisao(obra, "R01");
    await conferirSino(obra, 0);
  }
});

test("um lote vira um aviso só, que se expande pelo teclado; abrir um item diminui o contador (C30)", async ({ browser }) => {
  test.slow();
  const { coordenador, projetista, vizinha, codigo, prancha, em } = await projetoComVizinha(browser);
  const folhas = ["F001", "F002", "F003"];
  const daEstrutura = `${codigo}-EST-EX-PL-F001`;
  await enviarEPedir(
    projetista,
    em("enviar"),
    [...folhas.map(prancha), daEstrutura].map((codigoDaPrancha) => `${codigoDaPrancha}-R00.dwg`),
  );
  await coordenador.goto(em("aprovacoes"));
  for (const codigoDaPrancha of [...folhas.map(prancha), daEstrutura]) await caixa(coordenador, codigoDaPrancha).check();
  await botao(mesa(coordenador, "4 pedidos no lote"), "Aprovar 4").click();
  await botao(dialogo(coordenador, "Aprovar 4 pedidos?"), "Aprovar 4").click();
  await expect(abaDaFila(coordenador, /^Pedidos/)).toHaveText("Pedidos (0)");

  await vizinha.goto(em("documentos"));
  await conferirSino(vizinha, 2);
  await acionarPeloTeclado(vizinha, sino(vizinha));
  const grupo = vizinha.getByRole("button", { name: "3 revisões de Arquitetura compartilhadas por Carla Coordenadora" });
  await expect(grupo).toHaveAttribute("aria-expanded", "false");
  await expect(aviso(vizinha, prancha("F002"))).toHaveCount(0);
  await acionarPeloTeclado(vizinha, grupo);
  await expect(grupo).toHaveAttribute("aria-expanded", "true");
  const itens = vizinha.getByRole("list", { name: /^Itens de: 3 revisões/ });
  await expect(itens.getByRole("link")).toHaveCount(3);
  // Expandir ainda não é ler.
  await vizinha.reload();
  await conferirSino(vizinha, 2);

  await acionarPeloTeclado(vizinha, grupo);
  await acionarPeloTeclado(vizinha, itens.getByRole("link", { name: prancha("F002") }));
  await abrirRevisao(vizinha, "R00");
  await expect(vizinha.getByRole("heading", { level: 1, name: "Planta F002" })).toBeVisible();
  await conferirSino(vizinha, 1);
});

test("um comentário avisa quem criou o apontamento e o responsável, e o aviso abre aquele apontamento (C31)", async ({ browser }) => {
  test.slow();
  const { id: projetoId, coordenador, projetista, vizinha, em } = await projetoComVizinha(browser);
  const dados = await dadosDeApontamento(coordenador, em);
  for (const titulo of ["Conferir a cota do forro", "Outro apontamento"]) {
    const resposta = await chamarAction(coordenador, "criarApontamentoAction", { projetoId, ...dados, titulo });
    expect(resposta).toContain('"ok":true');
  }

  await vizinha.goto(em("apontamentos"));
  await vizinha.getByRole("link", { name: "Conferir a cota do forro" }).click();
  const detalhe = vizinha.getByRole("complementary", { name: "Conferir a cota do forro" });
  await detalhe.getByLabel("Adicionar comentário").fill("A tubulação passa logo acima.");
  await botao(detalhe, "Comentar").click();
  await expect(detalhe.getByRole("region", { name: "Comentários" })).toContainText("A tubulação passa logo acima.");

  // Para o responsável, também os dois que lhe foram atribuídos, em um aviso só.
  for (const [pessoa, naoLidos] of [
    [coordenador, 1],
    [projetista, 2],
  ] as const) {
    await pessoa.goto(em("documentos"));
    await abrirPeloSino(pessoa, naoLidos);
    await aviso(pessoa, "Estela Vizinha comentou no apontamento “Conferir a cota do forro”").click();
    await expect(pessoa).toHaveURL(/\/apontamentos\?apontamento=[\w-]+$/);
    await expect(pessoa.getByRole("complementary", { name: "Conferir a cota do forro" })).toContainText("A tubulação passa logo acima.");
    await conferirSino(pessoa, naoLidos - 1);
  }
  await vizinha.goto(em("avisos"));
  await expect(vizinha.getByText("Ainda não há avisos")).toBeVisible();
});

/** A rede lenta: as marcações só chegam ao servidor quando o teste as solta. */
async function segurarMarcacoes(page: Page) {
  const { promise: podeSeguir, resolve: soltar } = Promise.withResolvers<void>();
  await page.route(
    "**/p/**",
    naAction('"ultimoId"', async (rota) => {
      await podeSeguir;
      await rota.continue();
    }),
  );
  return soltar;
}
const esperarMarcacao = (page: Page) =>
  page.waitForRequest((requisicao) => requisicao.method() === "POST" && Boolean(requisicao.postData()?.includes('"ultimoId"')));
const comentario = (page: Page, numero: number) => aviso(page, `comentou no apontamento “Item ${numero}”`);
const apontamentoAberto = (page: Page, numero: number) =>
  page.getByRole("complementary", { name: `Item ${numero}`, exact: true });

test("com a rede lenta, quem desiste do aviso fica onde foi; quem espera chega, e a marcação segue o seu curso", async ({ browser }) => {
  test.setTimeout(120_000);
  const { projetista: page, em } = await projetoComComentarios(browser, 5);
  await page.goto(em("documentos"));

  // Desiste e vai a Documentos, que também demora: a página dos avisos ainda está montada quando a espera acaba.
  const peloMenu = () => itensDoMenu(page).filter({ hasText: "Documentos" }).click();
  const pelaBusca = async () => {
    await busca(page).fill("F001");
    await busca(page).press("Enter");
  };
  for (const [numero, naoLidos, sair, destino] of [
    [5, 6, peloMenu, em("documentos")],
    [4, 5, pelaBusca, em("documentos?q=F001")],
  ] as const) {
    await abrirPeloSino(page, naoLidos);
    const soltar = await segurarMarcacoes(page);
    const { promise: podeChegar, resolve: entregarDocumentos } = Promise.withResolvers<void>();
    await page.route(
      (endereco) => endereco.pathname === em("documentos"),
      async (rota) => {
        if (!rota.request().headers()["next-router-prefetch"]) await podeChegar;
        await rota.fallback();
      },
    );
    const marcacao = esperarMarcacao(page);
    await comentario(page, numero).click();
    await marcacao;
    await sair();
    await page.waitForTimeout(3_500);
    entregarDocumentos();
    await expect(page.getByRole("heading", { level: 1, name: "Documentos" })).toBeVisible();
    await expect(page).toHaveURL(destino);
    await conferirSino(page, naoLidos);
    soltar();
    await conferirSino(page, naoLidos - 1);
    await expect(page).toHaveURL(destino);
  }

  // Espera: passado o limite, chega ao destino com a marcação ainda a caminho.
  await abrirPeloSino(page, 4);
  let soltar = await segurarMarcacoes(page);
  await comentario(page, 3).click();
  await expect(apontamentoAberto(page, 3)).toBeVisible();
  await conferirSino(page, 4);
  soltar();
  await conferirSino(page, 3);
  await expect(apontamentoAberto(page, 3)).toBeVisible();
  await page.goBack();
  await expect(comentario(page, 2)).toBeVisible();
  await expect(comentario(page, 3)).toHaveCount(0);

  // Muda de ideia e abre outro: vale o último, e os dois ficam lidos.
  soltar = await segurarMarcacoes(page);
  await comentario(page, 2).click();
  await comentario(page, 1).click();
  await expect(apontamentoAberto(page, 1)).toBeVisible();
  soltar();
  await conferirSino(page, 1);
  await expect(apontamentoAberto(page, 1)).toBeVisible();
});

test("com a rede lenta, “Marcar todos como lidos” não prende a pessoa na página", async ({ browser }) => {
  test.slow();
  const { projetista: page, em } = await projetoComComentarios(browser, 1);
  await page.goto(em("avisos"));
  await conferirSino(page, 2);
  const soltar = await segurarMarcacoes(page);
  const marcacao = esperarMarcacao(page);
  await marcarTodos(page).click();
  await marcacao;
  await expect(marcarTodos(page)).toBeDisabled();
  await itensDoMenu(page).filter({ hasText: "Documentos" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Documentos" })).toBeVisible();
  await conferirSino(page, 2);
  await busca(page).focus();
  soltar();
  await conferirSino(page, 0);
  await expect(page).toHaveURL(em("documentos"));
  await expect(busca(page)).toBeFocused();
});

test("voltando pelo teclado em 360 px, o título do dia não cobre o item com foco", async ({ browser }) => {
  test.slow();
  const { projetista: page, em } = await projetoComComentarios(browser, 12);
  await page.setViewportSize(NO_CELULAR);
  await page.goto(em("avisos"));
  await page.getByRole("button", { name: /12 apontamentos de Arquitetura atribuídos a você/ }).click();
  const itens = page.getByRole("list", { name: /^Itens de: 12 apontamentos/ }).getByRole("link");
  const titulo = page.getByRole("heading", { level: 2, name: "Hoje" });
  await itens.last().focus();
  for (let indice = 10; indice >= 0; indice -= 1) {
    await page.keyboard.press("Shift+Tab");
    await expect(itens.nth(indice)).toBeFocused();
    const [doItem, doTitulo] = [(await itens.nth(indice).boundingBox())!, (await titulo.boundingBox())!];
    expect(doItem.y, `item ${indice}`).toBeGreaterThanOrEqual(doTitulo.y + doTitulo.height);
  }
});

test("ao abrir em outra aba, a de origem mostra o aviso lido sem recarregar, com o foco, a rolagem e o grupo no lugar", async ({
  browser,
}) => {
  test.slow();
  const { projetista: page, em } = await projetoComComentarios(browser, 4);
  await page.setViewportSize({ width: 1280, height: 480 });
  await page.goto(em("avisos?filtro=todos"));
  await conferirSino(page, 5);
  await page.evaluate(() => Object.assign(window, { semRecarregar: true }));
  const emOutraAba = async (alvo: Locator, opcoes: Parameters<Locator["click"]>[0], numero: number) => {
    const [aba] = await Promise.all([page.context().waitForEvent("page"), alvo.click(opcoes)]);
    await expect(apontamentoAberto(aba, numero)).toBeVisible();
    await aba.close();
  };

  const grupo = page.getByRole("button", { name: "4 apontamentos de Arquitetura atribuídos a você por Carla Coordenadora" });
  await expect(grupo).toHaveAccessibleName(/^Não lido: /);
  await grupo.click();
  const itens = page.getByRole("list", { name: /^Itens de: 4 apontamentos/ });
  await emOutraAba(itens.getByRole("link", { name: "“Item 2”" }), { button: "middle" }, 2);
  await expect(grupo).toHaveAccessibleName(/^4 apontamentos/);
  await expect(grupo).toHaveAttribute("aria-expanded", "true");
  await expect(itens.getByRole("link")).toHaveCount(4);
  await conferirSino(page, 4);

  const ultimo = comentario(page, 1);
  await expect(ultimo).toHaveAccessibleName(/^Não lido: /);
  await ultimo.scrollIntoViewIfNeeded();
  const rolagem = () =>
    ultimo.evaluate((link) => {
      let acima = link.parentElement;
      while (acima && acima.scrollTop === 0) acima = acima.parentElement;
      return acima?.scrollTop ?? 0;
    });
  const antes = await rolagem();
  expect(antes).toBeGreaterThan(0);
  await emOutraAba(ultimo, { modifiers: ["ControlOrMeta"] }, 1);
  await expect(ultimo).toHaveAccessibleName(/^Carla Coordenadora comentou/);
  await conferirSino(page, 3);
  await expect(ultimo).toBeFocused();
  expect(await rolagem()).toBe(antes);

  // Em "Não lidos", o aviso sai da lista com o foco, que fica no título.
  await filtro(page, /^Não lidos/).click();
  await expect(ultimo).toHaveCount(0);
  await emOutraAba(comentario(page, 3), { modifiers: ["ControlOrMeta"] }, 3);
  await expect(comentario(page, 3)).toHaveCount(0);
  await expect(comentario(page, 2)).toBeVisible();
  await conferirSino(page, 2);
  await expect(page.getByRole("heading", { level: 1, name: "Avisos" })).toBeFocused();
  await expect(page).toHaveURL(em("avisos"));
  expect(await page.evaluate(() => "semRecarregar" in window)).toBe(true);
});

test("filtro e página ficam na URL; “Marcar todos como lidos” zera o contador e continua assim ao recarregar (C32)", async ({ browser }) => {
  test.setTimeout(180_000);
  const { projetista: page, em } = await projetoComComentarios(browser, 21);
  await page.goto(em("documentos"));
  await abrirPeloSino(page, 22);
  await expect(page).toHaveURL(em("avisos"));
  await expect(page.getByRole("heading", { level: 2, name: "Hoje" })).toBeVisible();
  const resumo = page.getByText("1 a 20 de 22 avisos");
  const proxima = page.getByRole("link", { name: "Próxima página" });
  const ultimo = comentario(page, 3);
  await expect(resumo).toBeInViewport();
  // No celular, o rodapé só aparece no fim da rolagem, depois do último aviso; as abas continuam à vista.
  await page.setViewportSize(NO_CELULAR);
  await expect(resumo).not.toBeInViewport();
  await ultimo.scrollIntoViewIfNeeded();
  await page.getByRole("main").getByRole("list").first().hover();
  await page.mouse.wheel(0, 5_000);
  await expect(resumo).toBeInViewport({ ratio: 1 });
  await expect(ultimo).toBeInViewport();
  await expect(filtro(page, /^Todos/)).toBeInViewport();
  expect((await resumo.boundingBox())!.y).toBeGreaterThan((await ultimo.boundingBox())!.y);
  expect((await proxima.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await proxima.click();
  await expect(page).toHaveURL(em("avisos?pagina=2"));
  await page.setViewportSize(NO_COMPUTADOR);
  await page.reload();
  await expect(page.getByText("21 a 22 de 22 avisos")).toBeVisible();
  await page.goto(em("avisos?pagina=9"));
  await expect(page.getByText("Não há mais avisos")).toBeVisible();
  await page.getByRole("link", { name: "Ir para a primeira página" }).click();
  await expect(page).toHaveURL(em("avisos"));

  // Em outra aba: a pessoa chega ao destino, e o aviso fica lido.
  const [outraAba] = await Promise.all([
    page.context().waitForEvent("page"),
    aviso(page, "comentou no apontamento “Item 21”").click({ modifiers: ["ControlOrMeta"] }),
  ]);
  await expect(outraAba).toHaveURL(/\/apontamentos\?apontamento=/);
  await expect(outraAba.getByRole("complementary", { name: "Item 21" })).toBeVisible();
  await outraAba.close();
  await expect(page).toHaveURL(em("avisos"));
  await expect(async () => {
    await page.reload();
    await conferirSino(page, 21);
  }).toPass();

  await marcarTodos(page).click();
  await expect(page.getByText("Nenhum aviso não lido")).toBeVisible();
  await expect(page.getByText("0 avisos")).toHaveCount(0);
  await expect(filtro(page, /^Todos/)).toBeVisible();
  await expect(marcarTodos(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Avisos" })).toBeFocused();
  await conferirSino(page, 0);
  await page.reload();
  await expect(page.getByText("Nenhum aviso não lido")).toBeVisible();
  await conferirSino(page, 0);

  await page.getByRole("link", { name: "Ver todos os avisos" }).click();
  await expect(page).toHaveURL(em("avisos?filtro=todos"));
  await expect(filtro(page, /^Todos/)).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Próxima página" }).click();
  await expect(page).toHaveURL(em("avisos?filtro=todos&pagina=2"));
  await page.reload();
  await expect(page.getByText("21 a 22 de 22 avisos")).toBeVisible();
  await expect(marcarTodos(page)).toHaveCount(0);
});

test("a página mostra que está carregando; se falha, diz e oferece Tentar de novo, sem derrubar a tela (C32)", async ({ browser }) => {
  test.slow();
  const { coordenador: page, projetista, prancha, em } = await projetoComVizinha(browser);
  await page.goto(em("avisos"));
  await expect(page.getByText("Ainda não há avisos")).toBeVisible();
  await enviarEPedir(projetista, em("enviar"), [`${prancha("F001")}-R00.dwg`]);

  const endereco = em("avisos");
  await abrirSoComOEsqueleto(page, endereco);
  await expect(page.getByRole("heading", { level: 1, name: "Avisos" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Carregando…" })).toBeVisible();
  await expect(aviso(page, /pediu a aprovação/)).toHaveCount(0);
  await page.unroute(endereco);

  await page.goto(endereco);
  await expect(aviso(page, /pediu a aprovação/)).toBeVisible();
  await cairEmTodosOsAvisos(page);
  await filtro(page, /^Todos/).click();
  const falha = page.getByRole("main").getByRole("alert");
  await expect(falha).toContainText("Não foi possível carregar a lista.");
  await expect(page.getByRole("heading", { level: 1, name: "Avisos" })).toBeVisible();
  await expect(sino(page)).toBeVisible();
  await page.unroute(/filtro=todos/);
  await acionarPeloTeclado(page, botao(falha, "Tentar de novo"));
  await expect(aviso(page, /pediu a aprovação/)).toBeVisible();
  await expect(falha).toHaveCount(0);

  // A marcação falhou: nada muda, e a pessoa fica sabendo.
  await page.route(endereco + "*", (rota) => (rota.request().method() === "POST" ? rota.abort() : rota.fallback()));
  await marcarTodos(page).click();
  await expect(page.getByText("Não foi possível marcar os avisos como lidos.")).toBeVisible();
  await conferirSino(page, 1);
  // E abrir um aviso ainda leva ao destino.
  await aviso(page, /pediu a aprovação/).click();
  await expect(mesa(page, "Planta F001, R00")).toBeVisible();
});

test("o sino cabe na barra com a busca, chega-se a ele pelo teclado, e ele só existe dentro do projeto (C33)", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  for (const endereco of ["/projetos", "/perfil"]) {
    await page.goto(endereco);
    await expect(page.getByRole("button", { name: /^Conta/ })).toBeVisible();
    await expect(sino(page)).toHaveCount(0);
  }
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  for (const largura of [360, 768, 1024, 1280]) {
    await page.setViewportSize({ width: largura, height: 800 });
    await page.goto(`/p/${id}/documentos`);
    await expect(sino(page)).toHaveAccessibleName(/^Avisos(, \d+ não lidos?)?$/);
    expect(await sobraNaLargura(page), `${largura} px`).toBe(0);
    const caixas = await Promise.all(
      [
        page.getByRole("banner").getByRole("link", { name: PROJETO_SEMEADO }),
        page.getByRole("banner").getByRole("searchbox"),
        sino(page),
        page.getByRole("button", { name: /^Conta/ }),
      ].map(async (controle) => (await controle.boundingBox())!),
    );
    const barra = (await page.getByRole("banner").boundingBox())!;
    for (const [indice, a] of caixas.entries()) {
      expect(a.width, `${largura} px, controle ${indice}`).toBeGreaterThanOrEqual(40);
      expect(a.x + a.width, `${largura} px`).toBeLessThanOrEqual(largura);
      expect(a.y + a.height, `${largura} px`).toBeLessThanOrEqual(barra.y + barra.height);
      for (const b of caixas.slice(indice + 1)) {
        const separados = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(separados, `${largura} px, controle ${indice}`).toBe(true);
      }
    }
    const [, , doSino, daConta] = caixas;
    expect(doSino.x).toBeLessThan(daConta.x);
  }
  await page.setViewportSize(NO_CELULAR);
  await conferirFolgaDeToque(page, sino(page).locator(".."));
  await acionarPeloTeclado(page, sino(page));
  await expect(page).toHaveURL(`/p/${id}/avisos`);
  await irComTab(page, filtro(page, /^Todos/));

  await page.context().clearCookies();
  await entrarComo(page, "Administrador geral");
  await page.goto(`/p/${id}/configuracoes/membros`);
  await expect(page.getByRole("heading", { level: 1, name: "Configurações" })).toBeVisible();
  await expect(sino(page)).toHaveCount(0);
});

async function abrirComMaisDe99(page: Page) {
  await page.setViewportSize(NO_CELULAR);
  await entrarComo(page, "Coordenador");
  await contarMaisDe99(page);
  await page.getByRole("link", { name: PROJETO_SEMEADO }).click();
  await expect(sino(page)).toHaveAccessibleName("Avisos, 120 não lidos");
  const contador = sino(page).locator("strong");
  await expect(contador).toHaveText("99+");
  return contador;
}

/** Em px, na horizontal e na vertical. Zero em um dos sentidos: um não cobre o outro. */
async function sobreposicao(um: Locator, outro: Locator) {
  const [a, b] = [(await um.boundingBox())!, (await outro.boundingBox())!];
  return {
    x: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)),
    y: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)),
  };
}

test("com mais de 99, o sino mostra “99+” em 360 px, sem rolagem horizontal nem cobrir a busca (C33)", async ({ page }) => {
  const contador = await abrirComMaisDe99(page);
  expect(await sobraNaLargura(page)).toBe(0);
  const barra = page.getByRole("banner");
  for (const vizinho of [barra.getByRole("searchbox"), barra.getByRole("link", { name: PROJETO_SEMEADO })]) {
    for (const meu of [contador, sino(page)]) {
      const { x, y } = await sobreposicao(meu, vizinho);
      expect(Math.min(x, y), `${meu} sobre ${vizinho}`).toBe(0);
    }
  }
});

test("com “99+”, o contador não cobre o botão da conta, e o sino continua à vista (C33)", async ({ page }) => {
  const contador = await abrirComMaisDe99(page);
  for (const largura of [360, 768, 1280]) {
    await page.setViewportSize({ width: largura, height: 800 });
    const { x, y } = await sobreposicao(contador, page.getByRole("button", { name: /^Conta/ }));
    expect(Math.min(x, y), `${largura} px`).toBe(0);
    const doIcone = sino(page).locator("svg");
    expect((await sobreposicao(contador, doIcone)).x, `${largura} px`).toBeLessThanOrEqual((await doIcone.boundingBox())!.width / 2);
  }
});

test("o sino tem 40 px no computador e, no celular, 44 px de toque com um fundo que não encosta em nada", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  await page.goto(`/p/${id}/avisos`);
  await expect(sino(page)).toHaveAttribute("aria-current", "page");
  const medir = async () => {
    const caixa = (await sino(page).boundingBox())!;
    const fundo = await sino(page).evaluate((link) => {
      const { top, height, backgroundColor } = getComputedStyle(link, "::before");
      return { topo: parseFloat(top), altura: parseFloat(height), cor: backgroundColor };
    });
    expect(fundo.cor).not.toBe("rgba(0, 0, 0, 0)");
    return { caixa, topo: caixa.y + fundo.topo, altura: fundo.altura };
  };
  const daBusca = async () => (await page.getByRole("banner").getByRole("searchbox").boundingBox())!;

  const noComputador = await medir();
  expect([noComputador.caixa.height, noComputador.altura, (await daBusca()).height]).toEqual([40, 40, 40]);

  await page.setViewportSize(NO_CELULAR);
  const noCelular = await medir();
  expect(Math.min(noCelular.caixa.width, noCelular.caixa.height)).toBeGreaterThanOrEqual(44);
  expect(noCelular.topo).toBeGreaterThanOrEqual(2);
  expect(noCelular.topo + noCelular.altura).toBeLessThanOrEqual((await daBusca()).y - 2);
});

test("do carregamento à lista, o cartão e a primeira linha não se movem, nem quando não há o que marcar", async ({ browser }) => {
  test.slow();
  const { projetista: page, em } = await projetoComComentarios(browser, 1);
  const cartao = page.getByRole("main").locator('[class~="@container/lista"]');
  const lugar = async (alvo: Locator) => {
    const { x, y, width } = (await alvo.boundingBox())!;
    return { x, y, width };
  };
  const primeiro = page.getByRole("main").getByRole("listitem").first();
  for (const tamanho of [NO_CELULAR, { width: 768, height: 800 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(tamanho);
    await abrirSoComOEsqueleto(page, em("avisos"));
    // A primeira é a do dia.
    const linha = page.getByRole("status").filter({ hasText: "Carregando…" }).locator("[aria-hidden] > div").nth(1);
    await expect(linha).toBeVisible();
    const antes = { cartao: await lugar(cartao), linha: await lugar(linha), altura: (await linha.boundingBox())!.height };
    await page.unroute(em("avisos"));

    await page.goto(em("avisos"));
    await expect(marcarTodos(page)).toBeVisible();
    expect({ cartao: await lugar(cartao), linha: await lugar(primeiro) }, `${tamanho.width} px`).toEqual({
      cartao: antes.cartao,
      linha: antes.linha,
    });
    expect(Math.abs((await primeiro.boundingBox())!.height - antes.altura), `${tamanho.width} px`).toBeLessThanOrEqual(2);
  }

  const vazio = page.getByText("Nenhum aviso não lido");
  const comLista = await lugar(cartao);
  await marcarTodos(page).click();
  await expect(vazio).toBeVisible();
  expect(await lugar(cartao)).toEqual(comLista);
  await page.setViewportSize(NO_CELULAR);
  await abrirSoComOEsqueleto(page, em("avisos"));
  const carregando = await lugar(cartao);
  await page.unroute(em("avisos"));
  await page.goto(em("avisos"));
  await expect(vazio).toBeVisible();
  expect(await lugar(cartao)).toEqual(carregando);
});

test("em “Não lidos”, o grupo aberto em outra aba fica na tela, expandido e lido, até a próxima navegação", async ({ browser }) => {
  test.slow();
  const { projetista: page, em } = await projetoComComentarios(browser, 3);
  await page.goto(em("avisos"));
  await conferirSino(page, 4);
  const emOutraAba = async (alvo: Locator, numero: number) => {
    const [aba] = await Promise.all([page.context().waitForEvent("page"), alvo.click({ modifiers: ["ControlOrMeta"] })]);
    await expect(apontamentoAberto(aba, numero)).toBeVisible();
    await aba.close();
  };

  const grupo = page.getByRole("button", { name: "3 apontamentos de Arquitetura atribuídos a você por Carla Coordenadora" });
  const itens = page.getByRole("list", { name: /^Itens de: 3 apontamentos/ });
  await grupo.click();
  await expect(grupo).toHaveAccessibleName(/^Não lido: /);
  for (const numero of [1, 2]) {
    await emOutraAba(itens.getByRole("link", { name: `“Item ${numero}”` }), numero);
    await expect(grupo).toHaveAccessibleName(/^3 apontamentos/);
    await expect(grupo).toHaveAttribute("aria-expanded", "true");
    await expect(itens.getByRole("link")).toHaveCount(3);
  }
  // Com um grupo à espera, o aviso de um item também fica: atualizar a página levaria os dois.
  await emOutraAba(comentario(page, 3), 3);
  await expect(comentario(page, 3)).toHaveAccessibleName(/^Carla Coordenadora comentou/);
  await expect(itens.getByRole("link")).toHaveCount(3);

  await itensDoMenu(page).filter({ hasText: "Documentos" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Documentos" })).toBeVisible();
  await conferirSino(page, 2);
  // Nem ao voltar, pelo que estava guardado, o grupo reaparece como não lido.
  await page.goBack();
  await expect(comentario(page, 2)).toBeVisible();
  await expect(grupo).toHaveCount(0);
  await expect(comentario(page, 3)).toHaveCount(0);
  await conferirSino(page, 2);
});
