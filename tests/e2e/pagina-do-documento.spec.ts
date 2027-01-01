import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { idDoDocumento, inspetor, linhaDoDocumento, linhasDaLista } from "./apoio/documentos";
import { abrirEnvio, arquivo, enviarTudo, escolher, type ArquivoDeTeste } from "./apoio/envio";
import {
  abrirPeloInspetor,
  desenho,
  esperarDesenho,
  lateral,
  pdf,
  porcentagem,
  prancha,
  trocaDeRevisao,
  zoom,
} from "./apoio/pagina-do-documento";
import { abrirDaLista, entrarComo, outraPessoa, PROJETO_SEMEADO, projetoComProjetista } from "./apoio/projeto";
import { conteudo, sobraNaLargura } from "./apoio/tela";

const NO_COMPUTADOR = { width: 1440, height: 900 };
test.use({ viewport: NO_COMPUTADOR });

const TERREO = "RIA-ARQ-EX-PL-F001";
const TITULO_DO_TERREO = "Planta baixa do térreo";
const MODELO = "RIA-EST-EX-MO-F001";

async function abrirComo(page: Page, pessoa: string): Promise<string> {
  await entrarComo(page, pessoa);
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  await expect(linhasDaLista(page).first()).toBeVisible();
  return id;
}

/** Os corpos das chamadas de actions, que são as que podem gravar. */
function observarActions(page: Page): string[] {
  const chamadas: string[] = [];
  page.on("request", (requisicao) => {
    if (requisicao.method() !== "GET") chamadas.push(requisicao.postData() ?? "");
  });
  return chamadas;
}

async function enviado(browser: Browser, ...arquivos: ((codigo: string) => ArquivoDeTeste)[]) {
  const projeto = await projetoComProjetista(browser);
  const { projetista: page, codigo, em } = projeto;
  await page.setViewportSize(NO_COMPUTADOR);
  await abrirEnvio(page);
  await escolher(page, ...arquivos.map((criar) => criar(codigo)));
  await enviarTudo(page, arquivos.length);
  await page.goto(em("documentos"));
  await expect(linhasDaLista(page).first()).toBeVisible();
  return projeto;
}

test("Abrir leva à página, com a prancha desenhada, zoom, revisões e histórico (C66)", async ({ page }) => {
  const id = await abrirComo(page, "Coordenador");
  const documentoId = await idDoDocumento(page, TERREO);
  await abrirPeloInspetor(page, TERREO, TITULO_DO_TERREO);
  await expect(page).toHaveURL(`/p/${id}/documentos/${documentoId}`);
  await expect(page).toHaveTitle(`${TERREO} R01 · CDE`);
  await expect(page.getByRole("main")).toContainText(/R01\s*Publicado\s*Vigente/);
  await esperarDesenho(page);

  // O centro da vista fica onde está: em uma A0, perder o lugar a cada clique tornaria o zoom inútil.
  const centro = () =>
    desenho(page).evaluate((area) => {
      const vista = area.getBoundingClientRect();
      const folha = area.querySelector(".page")!.getBoundingClientRect();
      return [
        (vista.x + vista.width / 2 - folha.x) / folha.width,
        (vista.y + vista.height / 2 - folha.y) / folha.height,
      ];
    });
  const inicial = await porcentagem(page);
  await expect(zoom(page).getByRole("button", { name: "Diminuir" })).toBeDisabled();
  for (let clique = 0; clique < 3; clique += 1) await zoom(page).getByRole("button", { name: "Aumentar" }).click();
  await expect.poll(() => porcentagem(page)).toBeGreaterThan(inicial * 3);
  for (const fracao of await centro()) expect(fracao).toBeCloseTo(0.5, 1);
  await zoom(page).getByRole("button", { name: "Diminuir" }).click();
  await expect.poll(() => porcentagem(page)).toBeLessThan(inicial * 3);
  await zoom(page).getByRole("button", { name: "Ajustar" }).click();
  await expect.poll(() => porcentagem(page)).toBe(inicial);
  await esperarDesenho(page);

  const revisoes = lateral(page).getByRole("tabpanel").getByRole("list").first().locator("> li");
  await expect(revisoes).toHaveText([/^R02v2WIP/, /^R01Publicado.*na tela/]);
  await lateral(page).getByRole("button", { name: "2 versões da R02" }).click();
  await expect(lateral(page).getByRole("button", { name: "Baixar a R02 v1" })).toBeVisible();
  await lateral(page).getByRole("button", { name: "Arquivadas (1)" }).click();
  await expect(lateral(page).getByRole("link", { name: "Abrir a R00" })).toBeVisible();
  await lateral(page).getByRole("tab", { name: "Histórico" }).click();
  await expect(page).toHaveURL(/\?aba=historico$/);
  await expect(lateral(page).getByRole("list", { name: "Envios e mudanças de pasta" }).getByRole("listitem").first()).toContainText(
    "enviou o PDF da R02 v2",
  );

  await trocaDeRevisao(page).click();
  await page.getByRole("menuitem", { name: /^R00/ }).click();
  await expect(page).toHaveURL(/\?rev=R00&aba=historico$/);
  await expect(page.getByRole("main")).toContainText("Substituída");
  await esperarDesenho(page);
  await page.reload();
  await expect(page.getByRole("tab", { name: "Histórico" })).toHaveAttribute("aria-selected", "true");
  await expect(trocaDeRevisao(page)).toHaveText("R00");
  await page.getByRole("link", { name: "Ver a atual, R01" }).click();
  await expect(trocaDeRevisao(page)).toHaveText("R01");

  await page.getByRole("link", { name: "Voltar para a pasta" }).click();
  await expect(linhaDoDocumento(page, TERREO)).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Arquitetura / Executivo / Plantas");
});

test("em uma pasta de estado, Abrir leva à revisão que o inspetor mostra (C66)", async ({ page }) => {
  const id = await abrirComo(page, "Coordenador");
  await page.goto(`/p/${id}/documentos?estado=ARQUIVADO`);
  await linhaDoDocumento(page, TERREO).getByRole("link").click();
  await inspetor(page, TITULO_DO_TERREO).getByRole("link", { name: "Abrir", exact: true }).click();
  await expect(page).toHaveURL(/\?rev=R00$/);
  await expect(trocaDeRevisao(page)).toHaveText("R00");
});

test("IFC mostra os dados do arquivo e o botão de baixar, sem registrar abertura (C66)", async ({ page }) => {
  await abrirComo(page, "Coordenador");
  const chamadas = observarActions(page);
  await abrirPeloInspetor(page, MODELO, "Modelo da estrutura");
  const dados = page.getByRole("region", { name: "Arquivos" });
  await expect(dados).toContainText(`${MODELO}-R00.ifc`);
  await expect(dados).toContainText(/IFC \(modelo aberto\) · \d+ B/);
  await expect(prancha(page)).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect(chamadas).toEqual([]);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar IFC", exact: true }).click();
  expect((await download).suggestedFilename()).toBe(`${MODELO}-R00.ifc`);
});

test("abrir a prancha é registrado uma vez no dia, só com ela na tela, e nunca como download (C49, C66)", async ({ browser }) => {
  const { coordenador: page, codigo, em } = await enviado(browser, (obra) => pdf(`${obra}-ARQ-EX-PL-F001-R00.pdf`));
  await page.setViewportSize(NO_COMPUTADOR);
  await page.goto(em("documentos"));
  const chamadas = observarActions(page);
  await linhasDaLista(page).first().getByRole("link").click();
  await inspetor(page, "Planta F001").getByRole("link", { name: "Abrir", exact: true }).hover();
  await page.waitForLoadState("networkidle");
  expect(chamadas).toEqual([]);

  await inspetor(page, "Planta F001").getByRole("link", { name: "Abrir", exact: true }).click();
  await esperarDesenho(page);
  expect(chamadas).toHaveLength(1);
  await page.reload();
  await esperarDesenho(page);
  await page.reload();
  await lateral(page).getByRole("tab", { name: "Histórico" }).click();
  await expect(lateral(page).getByRole("list", { name: "Aberturas e downloads" }).getByRole("listitem")).toHaveText([
    /^Carla Coordenadora abriu o PDF da R00 v1/,
  ]);
  await expect(page.getByRole("main")).toContainText(`${codigo}-ARQ-EX-PL-F001`);
});

test("PDF corrompido mostra o erro e o botão de baixar, sem derrubar a página (C67)", async ({ browser }) => {
  const { projetista: page } = await enviado(browser, (obra) => arquivo(`${obra}-ARQ-EX-PL-F001-R00.pdf`));
  const erros: string[] = [];
  page.on("pageerror", ({ message }) => erros.push(message));
  await linhasDaLista(page).first().getByRole("link").click();
  await inspetor(page, "Planta F001").getByRole("link", { name: "Abrir", exact: true }).click();
  await expect(prancha(page).getByRole("alert")).toHaveText("Este arquivo está corrompido ou não é um PDF. Baixe-o para conferir.");
  await expect(prancha(page).getByRole("button", { name: "Tentar de novo" })).toHaveCount(0);
  await expect(zoom(page)).toHaveCount(0);
  const download = page.waitForEvent("download");
  await prancha(page).getByRole("button", { name: "Baixar PDF" }).click();
  expect((await download).suggestedFilename()).toMatch(/-ARQ-EX-PL-F001-R00\.pdf$/);
  await lateral(page).getByRole("tab", { name: "Histórico" }).click();
  await expect(lateral(page)).toContainText("Pedro Projetista enviou o PDF da R00");
  expect(erros).toEqual([]);
});

test("uma falha de conexão ao carregar a prancha se resolve com Tentar de novo", async ({ page }) => {
  await abrirComo(page, "Coordenador");
  await page.route(/\/projetos\/.*assinatura=/, (rota) => rota.abort());
  await abrirPeloInspetor(page, TERREO, TITULO_DO_TERREO);
  await expect(prancha(page).getByRole("alert")).toContainText("Confira a sua conexão e tente de novo");
  await page.unrouteAll();
  await prancha(page).getByRole("button", { name: "Tentar de novo" }).focus();
  await page.keyboard.press("Enter");
  await expect(prancha(page)).toBeFocused();
  await esperarDesenho(page);
  await expect(prancha(page).getByRole("alert")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(desenho(page)).toBeFocused();
});

test("uma prancha que não avança avisa e oferece Tentar de novo e Baixar, sem desistir dela", async ({ page }) => {
  const DO_ARQUIVO = /\/projetos\/.*assinatura=/;
  let soltar = () => {};
  const presa = new Promise<void>((resolver) => (soltar = resolver));
  await abrirComo(page, "Coordenador");
  await page.route(DO_ARQUIVO, async (rota) => {
    await presa;
    await rota.continue().catch(() => {});
  });
  await page.clock.install();
  await abrirPeloInspetor(page, TERREO, TITULO_DO_TERREO);
  await expect(prancha(page).getByRole("progressbar")).toBeVisible();
  const tentar = prancha(page).getByRole("button", { name: "Tentar de novo" });
  await expect(tentar).toHaveCount(0);
  const demora = async () => {
    await page.clock.fastForward(15_000);
    await expect(prancha(page).getByRole("status").first()).toContainText("Está demorando mais do que o normal");
    await expect(prancha(page).getByRole("button", { name: "Baixar PDF" })).toBeVisible();
  };
  await demora();
  await tentar.click();
  await expect(tentar).toHaveCount(0);
  await demora();

  soltar();
  await esperarDesenho(page);
  await expect(tentar).toHaveCount(0);
});

test("Word e Excel são enviados e baixados, e a página não tenta abri-los (C66)", async ({ browser }) => {
  const { projetista: page, codigo } = await enviado(
    browser,
    (obra) => arquivo(`${obra}-ARQ-EX-MD-F001-R00.docx`),
    (obra) => arquivo(`${obra}-ARQ-EX-MD-F001-R00.xlsx`),
  );
  await expect(linhasDaLista(page)).toHaveCount(1);
  await linhasDaLista(page).first().getByRole("link").click();
  await page.getByRole("link", { name: "Abrir", exact: true }).click();
  const dados = page.getByRole("region", { name: "Arquivos" });
  await expect(dados).toContainText("DOCX (Word)");
  await expect(dados).toContainText("XLSX (Excel)");
  await expect(prancha(page)).toHaveCount(0);
  for (const formato of ["DOCX", "XLSX"]) {
    const download = page.waitForEvent("download");
    await dados.getByRole("button", { name: `Baixar ${formato}`, exact: true }).click();
    expect((await download).suggestedFilename()).toBe(`${codigo}-ARQ-EX-MD-F001-R00.${formato.toLowerCase()}`);
  }
});

test("a folha fica no meio da área; no celular, a área tem a altura da folha, e as fases vêm logo depois", async ({ page }) => {
  await abrirComo(page, "Coordenador");
  await abrirPeloInspetor(page, TERREO, TITULO_DO_TERREO);
  const sobras = () =>
    desenho(page).evaluate((area) => {
      const vista = area.getBoundingClientRect();
      const folha = area.querySelector("canvas")!.getBoundingClientRect();
      return [folha.top - vista.top, vista.bottom - folha.bottom];
    });
  for (const [width, height] of [[1440, 900], [1024, 900], [360, 640]]) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await esperarDesenho(page);
    const [emCima, embaixo] = await sobras();
    expect(Math.abs(emCima - embaixo), `${width} px`).toBeLessThanOrEqual(12);
    if (width === 360) expect(emCima + embaixo).toBeLessThanOrEqual(64);
  }
  const titulo = page.getByRole("heading", { name: "Fases desta prancha" });
  const area = (await prancha(page).boundingBox())!;
  expect((await titulo.boundingBox())!.y - (area.y + area.height)).toBeLessThanOrEqual(32);
});

/** O que o navegador baixou da aplicação que é do PDF.js: o código principal, o Worker ou o estilo dele. */
async function observarPdfJs(page: Page) {
  const pendentes: Promise<string | null>[] = [];
  page.on("response", (resposta) => {
    if (!resposta.url().includes("/_next/static/")) return;
    const examinar = async () => {
      const texto = await resposta.text().catch(() => "");
      return /pdfjsLib|GetDocRequest|\.pdfViewer/.test(texto) ? resposta.url() : null;
    };
    pendentes.push(examinar());
  });
  return async () => {
    await page.waitForLoadState("networkidle");
    return (await Promise.all(pendentes)).filter((url) => url !== null);
  };
}

test("só a página de um documento com PDF baixa o PDF.js (C79)", async ({ page }) => {
  const id = await abrirComo(page, "Projetista · Estrutura");
  const doPdfJs = await observarPdfJs(page);
  await page.reload();
  await expect(linhasDaLista(page).first()).toBeVisible();
  const [comPdf, semPdf] = [await idDoDocumento(page, TERREO), await idDoDocumento(page, MODELO)];
  await linhaDoDocumento(page, TERREO).getByRole("link").click();
  await inspetor(page, TITULO_DO_TERREO).getByRole("link", { name: "Abrir", exact: true }).hover();
  expect(await doPdfJs(), "Documentos").toEqual([]);

  await page.goto(`/p/${id}/enviar`);
  await expect(page.getByRole("heading", { name: "Enviar arquivos" })).toBeVisible();
  expect(await doPdfJs(), "Enviar").toEqual([]);

  await page.goto(`/p/${id}/documentos/${semPdf}`);
  await expect(page.getByText("Esta revisão não tem PDF")).toBeVisible();
  expect(await doPdfJs(), "página de um IFC").toEqual([]);

  await page.goto(`/p/${id}/documentos/${comPdf}`);
  await esperarDesenho(page);
  // Prova também que o exame acima reconhece o que procura.
  expect((await doPdfJs()).length).toBeGreaterThanOrEqual(3);
});

test("em 360 px, a obra encontra, abre e baixa uma prancha, com folga de toque (C69)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await abrirComo(page, "Obra");
  await linhaDoDocumento(page, TERREO).click();
  const abrir = page.getByRole("dialog", { name: TITULO_DO_TERREO }).getByRole("link", { name: "Abrir", exact: true });
  await expect(abrir).toBeInViewport({ ratio: 1 });
  expect((await abrir.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await abrir.click();
  await expect(page.getByRole("heading", { level: 1, name: TITULO_DO_TERREO })).toBeVisible();
  const baixar = page.getByRole("button", { name: "Baixar", exact: true });
  await expect(baixar).toBeInViewport({ ratio: 1 });
  await esperarDesenho(page);
  await expect(desenho(page).locator("canvas").first()).toBeInViewport();
  expect(await sobraNaLargura(page)).toBe(0);
  for (const alvo of await page.getByRole("main").locator("a:visible, button:visible").all()) {
    const { width, height } = (await alvo.boundingBox())!;
    expect(Math.min(width, height), await alvo.innerText()).toBeGreaterThanOrEqual(44);
  }

  const inicial = await porcentagem(page);
  await zoom(page).getByRole("button", { name: "Aumentar" }).click();
  await expect.poll(() => porcentagem(page)).toBeGreaterThan(inicial);
  const download = page.waitForEvent("download");
  await baixar.click();
  await page.getByRole("menuitem", { name: "Baixar PDF", exact: true }).click();
  expect((await download).suggestedFilename()).toBe(`${TERREO}-R01.pdf`);

  await page.getByRole("link", { name: "Entender fases e estados" }).click();
  const linhas = page.getByRole("table", { name: "Revisões por fase e estado" }).getByRole("row");
  await linhas.last().scrollIntoViewIfNeeded();
  await expect(linhas.last()).toBeInViewport({ ratio: 1 });
  expect(await sobraNaLargura(page)).toBe(0);
});

test("obra e leitor não recebem sinal do que está oculto, na página, nas fases e nos endereços (C68)", async ({ page, browser }) => {
  const id = await abrirComo(page, "Coordenador");
  const oculto = await idDoDocumento(page, "RIA-HID-EX-PL-F001");
  const terreo = await idDoDocumento(page, TERREO);
  for (const pessoa of ["Obra", "Leitor"]) {
    const dela = await outraPessoa(browser);
    await abrirComo(dela, pessoa);
    for (const caminho of ["", "?aba=historico", "/fases"]) {
      const html = await (await dela.request.get(`/p/${id}/documentos/${terreo}${caminho}`)).text();
      expect(html, `${pessoa} ${caminho}`).toContain(TITULO_DO_TERREO);
      expect(html, `${pessoa} ${caminho}`).not.toMatch(
        /WIP|COMPARTILHADO|Compartilhado|ARQUIVADO|Arquivado|em elaboração|R02|versao\\*":\\*"(?!R01\\*")|versaoAnterior|versões|oQueMudou|soNaAnterior|retomar|versoes|acessos|baixou|configuracoes\/pastas/,
      );
    }
    const inexistente = await dela.request.get(`/p/${id}/documentos/${randomUUID()}`);
    expect(inexistente.status()).toBe(404);
    await dela.goto(`/p/${id}/documentos/${randomUUID()}`);
    const semDocumento = await dela.locator("body").innerText();
    expect(semDocumento).toContain("Não encontrado");
    for (const caminho of [oculto, `${oculto}/fases`, `${terreo}?rev=R02`, `${terreo}?rev=R00`, `${terreo}?rev=R77`, `${terreo}?rev=R01&versao=1`]) {
      expect((await dela.goto(`/p/${id}/documentos/${caminho}`))!.status(), caminho).toBe(404);
      expect(await dela.locator("body").innerText(), caminho).toBe(semDocumento);
    }
  }
});

test("Fases e estados mostra as revisões visíveis de cada fase e o que Publicado quer dizer (C70)", async ({ page, browser }) => {
  await abrirComo(page, "Coordenador");
  await abrirPeloInspetor(page, TERREO, TITULO_DO_TERREO);
  const gatilhoFases = page.getByRole("button", { name: /^Fase atual: Executivo/ });
  await expect(gatilhoFases).toHaveText("Executivo");
  await gatilhoFases.click();
  await expect(page.getByRole("menuitem", { name: /^Executivo/ })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("menuitem")).toHaveText([
    /Anteprojeto\s*R01 Publicado/,
    /Pré-executivo\s*R00 Compartilhado/,
    /Executivo\s*atual/,
    "Entender fases e estados",
  ]);
  await page.getByRole("menuitem", { name: "Entender fases e estados" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Fases e estados" })).toBeVisible();

  const tabela = page.getByRole("table", { name: "Revisões por fase e estado" });
  const linhaDaFase = (fase: string) => tabela.getByRole("row").filter({ hasText: new RegExp(`^${fase}`) });
  await expect(tabela.getByRole("columnheader")).toHaveText([
    "Fase",
    "Em elaboração (WIP)",
    "Compartilhado",
    "Publicado",
    "Arquivado",
    "Publicado quer dizer",
    "A obra recebe?",
  ]);
  for (const [largura, maxima] of [[1440, 45], [1280, 45], [1024, 60]]) {
    await page.setViewportSize({ width: largura, height: 900 });
    expect((await tabela.getByRole("columnheader").first().boundingBox())!.height, `${largura} px`).toBeLessThanOrEqual(maxima);
  }
  await page.setViewportSize(NO_COMPUTADOR);
  await expect(linhaDaFase("Executivo")).toHaveAttribute("aria-current", "true");
  await expect(linhaDaFase("Executivo").getByRole("link")).toHaveText(["R02", "R01", "R00"]);
  await expect(linhaDaFase("Executivo")).toContainText("Pode ser executado");
  await expect(linhaDaFase("Executivo")).toContainText("Sim");
  await expect(linhaDaFase("Anteprojeto")).toContainText("O cliente aprovou a solução");
  await linhaDaFase("Anteprojeto").getByRole("link", { name: "R00, Arquivado, Anteprojeto" }).click();
  await expect(page).toHaveURL(/\?rev=R00$/);
  await expect(page.getByRole("main")).toContainText("RIA-ARQ-AP-PL-F001");

  const obra = await outraPessoa(browser);
  await obra.setViewportSize(NO_COMPUTADOR);
  await abrirComo(obra, "Obra");
  await abrirPeloInspetor(obra, TERREO, TITULO_DO_TERREO);
  await obra.getByRole("button", { name: /^Fase atual: Executivo/ }).click();
  await obra.getByRole("menuitem", { name: "Entender fases e estados" }).click();
  const dela = obra.getByRole("table", { name: "Revisões por fase e estado" });
  await expect(dela.getByRole("columnheader")).toHaveText(["Fase", "Publicado", "Publicado quer dizer", "A obra recebe?"]);
  await expect(dela.getByRole("link")).toHaveText(["R01"]);
});

test("título com caractere que inverte a direção não se disfarça na página nem nas fases (C70)", async ({ browser }) => {
  const { projetista: page, codigo, em } = await projetoComProjetista(browser);
  await page.setViewportSize(NO_COMPUTADOR);
  await abrirEnvio(page);
  await escolher(page, pdf(`${codigo}-ARQ-EX-PL-F001-R00.pdf`));
  await page.getByLabel("Título da linha 1, opcional").fill("Planta \u202Efdp.exe");
  await page.getByLabel("Título da linha 1, opcional").press("Enter");
  await enviarTudo(page, 1);
  await page.goto(em("documentos"));
  await linhasDaLista(page).first().getByRole("link").click();
  await page.getByRole("link", { name: "Abrir", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Planta \uFFFDfdp.exe");
  expect(await conteudo(page)).not.toMatch(/[\u202A-\u202E\u2066-\u2069]/);
  await page.getByRole("button", { name: /^Fase atual:/ }).click();
  await page.getByRole("menuitem", { name: "Entender fases e estados" }).click();
  await expect(page.getByRole("main")).toContainText("Planta \uFFFDfdp.exe");
  expect(await conteudo(page)).not.toMatch(/[\u202A-\u202E\u2066-\u2069]/);
});

test("a página funciona só com o teclado, com o foco à vista, e passar pelas revisões não abre nenhuma", async ({ page }) => {
  await abrirComo(page, "Coordenador");
  await abrirPeloInspetor(page, TERREO, TITULO_DO_TERREO);
  await esperarDesenho(page);
  const chamadas = observarActions(page);

  await trocaDeRevisao(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: /^R02/ })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: /^R00/ })).toBeFocused();
  expect(chamadas).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(trocaDeRevisao(page)).toBeFocused();

  // Do último botão do cabeçalho até as abas, sem parada perdida no meio.
  await page.getByRole("button", { name: "Recolher painel" }).focus();
  const paradas = [
    desenho(page),
    zoom(page).getByRole("button", { name: "Diminuir" }),
    zoom(page).getByRole("button", { name: "Aumentar" }),
    zoom(page).getByRole("button", { name: "Ajustar" }),
    zoom(page).getByRole("button", { name: "Tela cheia" }),
    page.getByRole("tab", { name: "Revisões" }),
  ];
  for (const parada of paradas) {
    await page.keyboard.press("Tab");
    await expect(parada).toBeFocused();
    const comAnel = await parada.evaluate((elemento) =>
      [elemento, elemento.parentElement!].some((parte) => getComputedStyle(parte).boxShadow !== "none"),
    );
    expect(comAnel).toBe(true);
  }
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: "Histórico" })).toHaveAttribute("aria-selected", "true");

  await zoom(page).getByRole("button", { name: "Aumentar" }).focus();
  for (let vez = 0; vez < 3; vez += 1) await page.keyboard.press("Enter");
  await desenho(page).focus();
  const antes = await desenho(page).evaluate(({ scrollTop }) => scrollTop);
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => desenho(page).evaluate(({ scrollTop }) => scrollTop)).toBeGreaterThan(antes);
});

test("recolher o painel lateral amplia a prancha e iniciar um formulário reabre o painel automaticamente", async ({ page, browser }) => {
  const id = await abrirComo(page, "Coordenador");
  await abrirPeloInspetor(page, TERREO, TITULO_DO_TERREO);
  await esperarDesenho(page);

  const larguraAntes = (await prancha(page).boundingBox())!.width;
  await page.getByRole("button", { name: "Recolher painel" }).click();
  await expect(lateral(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Mostrar painel" })).toBeVisible();
  expect((await prancha(page).boundingBox())!.width).toBeGreaterThan(larguraAntes + 250);

  await page.getByRole("button", { name: "Mostrar painel" }).click();
  await expect(lateral(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Recolher painel" })).toBeVisible();

  // Ao acionar uma ação com formulário com o painel recolhido, o painel reabre sozinho.
  await page.goto(`/p/${id}/documentos?estado=WIP`);
  await abrirPeloInspetor(page, "RIA-EST-EX-PL-F001", "Formas do térreo");
  await esperarDesenho(page);
  await page.getByRole("button", { name: "Recolher painel" }).click();
  await expect(lateral(page)).toBeHidden();
  await page.getByRole("button", { name: "Devolver", exact: true }).click();
  await expect(lateral(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Devolver a R01" })).toBeFocused();

  // Inclusive quando o rótulo inclui outra revisão em WIP ("Pedir aprovação da R02").
  const projetista = await outraPessoa(browser);
  await projetista.setViewportSize(NO_COMPUTADOR);
  await abrirComo(projetista, "Projetista · Arquitetura");
  await abrirPeloInspetor(projetista, TERREO, TITULO_DO_TERREO);
  await esperarDesenho(projetista);
  await projetista.getByRole("button", { name: "Recolher painel" }).click();
  await expect(lateral(projetista)).toBeHidden();
  await projetista.getByRole("button", { name: "Pedir aprovação da R02", exact: true }).click();
  await expect(lateral(projetista)).toBeVisible();
  await expect(projetista.getByRole("heading", { name: /^Pedir aprovação da R02/ })).toBeFocused();
});

test("tela cheia expande a prancha com cabeçalho mínimo e fecha com Esc ou pelo botão", async ({ page }) => {
  await abrirComo(page, "Obra");
  await abrirPeloInspetor(page, "RIA-ARQ-EX-PL-F002", "Planta baixa do pavimento tipo");
  await esperarDesenho(page);

  const caixaAntes = (await prancha(page).boundingBox())!;
  await zoom(page).getByRole("button", { name: "Tela cheia" }).click();
  await expect(zoom(page).getByRole("button", { name: "Sair da tela cheia" })).toBeVisible();
  const caixaTelaCheia = (await prancha(page).boundingBox())!;
  expect(caixaTelaCheia.width).toBe(NO_COMPUTADOR.width);
  expect(caixaTelaCheia.height).toBe(NO_COMPUTADOR.height);
  expect(caixaTelaCheia.height).toBeGreaterThan(caixaAntes.height + 50);
  await expect(prancha(page)).toContainText("RIA-ARQ-EX-PL-F002");
  await expect(prancha(page)).toContainText("R00");
  await expect(prancha(page)).toContainText("Com ressalvas");

  await page.keyboard.press("Escape");
  await expect(zoom(page).getByRole("button", { name: "Tela cheia" })).toBeFocused();
  expect((await prancha(page).boundingBox())!.height).toBeCloseTo(caixaAntes.height, 0);

  await zoom(page).getByRole("button", { name: "Tela cheia" }).click();
  await expect(zoom(page).getByRole("button", { name: "Sair da tela cheia" })).toBeVisible();
  await zoom(page).getByRole("button", { name: "Sair da tela cheia" }).click();
  await expect(zoom(page).getByRole("button", { name: "Tela cheia" })).toBeVisible();
});
