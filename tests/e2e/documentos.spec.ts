import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  busca,
  buscar,
  codigosDaLista,
  idDoDocumento,
  inspetor,
  linhaDoDocumento,
  linhasDaLista,
  pastaAtual,
  pastas,
} from "./apoio/documentos";
import { abrirEnvio, arquivo, campoDaLinha, enviarTudo, escolher, resumo } from "./apoio/envio";
import { abrirDaLista, entrarComo, linha, outraPessoa, PROJETO_SEMEADO, projetoComProjetista } from "./apoio/projeto";
import { conteudo, percorrerComTab, sobraNaLargura } from "./apoio/tela";

const NO_COMPUTADOR = { width: 1440, height: 900 };
test.use({ viewport: NO_COMPUTADOR });

const TERREO = "RIA-ARQ-EX-PL-F001";
const SO_EM_WIP = "RIA-HID-EX-PL-F001";

async function abrirComo(page: Page, pessoa: string): Promise<string> {
  await entrarComo(page, pessoa);
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  await expect(linhasDaLista(page).first()).toBeVisible();
  return id;
}

const parametros = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);

const semConsulta = async (page: Page, id: string, consulta: string) => {
  await page.goto(`/p/${id}/documentos?${consulta}`);
  await expect(page.getByText("Carregando…")).toHaveCount(0);
  return conteudo(page);
};

test("pasta, busca e ordem ficam no endereço; recarregar, voltar e avançar reproduzem a tela (C65)", async ({ page }) => {
  await abrirComo(page, "Coordenador");
  await expect(linhasDaLista(page)).toHaveCount(10);

  await pastas(page).getByRole("link", { name: /^Publicado/ }).click();
  await expect(pastaAtual(page)).toContainText("Publicado");
  await expect(linhasDaLista(page)).toHaveCount(5);
  expect(parametros(page)).toEqual({ estado: "PUBLICADO" });
  await pastas(page).getByRole("link", { name: /^Arquitetura/ }).last().click();
  await expect(linhasDaLista(page)).toHaveCount(3);
  await expect(page.getByRole("main")).toContainText("Publicado / Arquitetura");

  await buscar(page, "térreo");
  await expect(linhasDaLista(page)).toHaveCount(2);
  const { disciplina } = parametros(page);
  expect(parametros(page)).toEqual({ estado: "PUBLICADO", disciplina, q: "térreo" });

  const data = page.getByRole("columnheader", { name: "Data" });
  await data.getByRole("link").click();
  await expect(data).toHaveAttribute("aria-sort", "ascending");
  const crescente = await codigosDaLista(page);
  await data.getByRole("link").click();
  await expect(data).toHaveAttribute("aria-sort", "descending");
  expect(await codigosDaLista(page)).toEqual(crescente.toReversed());
  const completo = { estado: "PUBLICADO", disciplina, q: "térreo", ordem: "DATA", sentido: "DECRESCENTE" };
  expect(parametros(page)).toEqual(completo);

  const antes = await conteudo(page);
  await page.reload();
  await expect(linhasDaLista(page)).toHaveCount(2);
  expect(await conteudo(page)).toBe(antes);
  await expect(busca(page)).toHaveValue("térreo");
  await expect(pastaAtual(page)).toContainText("Arquitetura");

  for (let passo = 0; passo < 3; passo += 1) await page.goBack();
  await expect(linhasDaLista(page)).toHaveCount(3);
  await expect(busca(page)).toHaveValue("");
  for (let passo = 0; passo < 3; passo += 1) await page.goForward();
  await expect(data).toHaveAttribute("aria-sort", "descending");
  await expect(busca(page)).toHaveValue("térreo");
  expect(await conteudo(page)).toBe(antes);

  // As contagens da árvore não são as da busca: abrir uma pasta a encerra, e a ordem fica.
  await pastas(page).getByRole("link", { name: /^Todos os documentos/ }).click();
  await expect(linhasDaLista(page)).toHaveCount(10);
  expect(parametros(page)).toEqual({ ordem: "DATA", sentido: "DECRESCENTE" });
  await expect(busca(page)).toHaveValue("");
});

test("com mais de uma página, o endereço guarda qual é, e mudar a ordem ou a busca volta à primeira (C65)", async ({
  browser,
}) => {
  test.slow();
  const { projetista: page, codigo, em } = await projetoComProjetista(browser);
  await page.setViewportSize(NO_COMPUTADOR);
  await abrirEnvio(page);
  const folhas = Array.from({ length: 52 }, (_, indice) => `F${String(indice + 1).padStart(3, "0")}`);
  await escolher(page, ...folhas.map((folha) => arquivo(`${codigo}-ARQ-EX-PL-${folha}-R00.pdf`)));
  await page.getByRole("button", { name: "Enviar 52 arquivos" }).click();
  await expect(resumo(page)).toHaveText("52 enviados", { timeout: 90_000 });

  await page.goto(em("documentos"));
  await expect(linhasDaLista(page)).toHaveCount(50);
  await expect(page.getByText("1 a 50 de 52 documentos")).toBeVisible();
  await page.getByRole("link", { name: "Próxima página" }).click();
  await expect(linhasDaLista(page)).toHaveCount(2);
  expect(parametros(page)).toEqual({ pagina: "2" });
  await page.reload();
  await expect(page.getByText("51 a 52 de 52 documentos")).toBeVisible();
  expect(await codigosDaLista(page)).toEqual([`${codigo}-ARQ-EX-PL-F051`, `${codigo}-ARQ-EX-PL-F052`]);

  await page.getByRole("columnheader", { name: "Código" }).getByRole("link").click();
  await expect(linhasDaLista(page)).toHaveCount(50);
  expect(parametros(page)).toEqual({ sentido: "DECRESCENTE" });
  expect((await codigosDaLista(page))[0]).toBe(`${codigo}-ARQ-EX-PL-F052`);

  await page.getByRole("link", { name: "Próxima página" }).click();
  await expect(linhasDaLista(page)).toHaveCount(2);
  await buscar(page, "F05");
  await expect(linhasDaLista(page)).toHaveCount(3);
  expect(parametros(page)).toEqual({ sentido: "DECRESCENTE", q: "F05" });

  await page.goto(em("documentos?pagina=9"));
  await page.getByRole("link", { name: "Ir para a primeira página" }).click();
  await expect(linhasDaLista(page)).toHaveCount(50);
});

test("um clique na linha abre o inspetor, que fica no endereço e devolve o foco ao fechar (C66)", async ({ page }) => {
  const id = await abrirComo(page, "Coordenador");
  await expect(linhaDoDocumento(page, TERREO)).toContainText("R02 em WIP");
  // Pelo ponto na tela: o link do código cobre a linha inteira.
  const { x, y } = (await linhaDoDocumento(page, TERREO).getByText("Planta baixa do térreo").boundingBox())!;
  await page.mouse.click(x + 5, y + 5);
  const painel = inspetor(page, "Planta baixa do térreo");
  await expect(painel.getByRole("button", { name: "Baixar DWG" })).toBeVisible();
  await expect(painel).toContainText("Publicado");
  await expect(painel).toContainText("Vigente");
  await expect(painel.getByRole("tabpanel")).toContainText(`${TERREO}-R01.dwg`);
  await expect(linhaDoDocumento(page, TERREO)).toHaveAttribute("aria-current", "true");
  expect(parametros(page)).toEqual({ doc: await idDoDocumento(page, TERREO) });

  await painel.getByRole("tab", { name: "Revisões" }).click();
  const revisoes = painel.getByRole("tabpanel").getByRole("list").filter({ visible: true }).locator("> li");
  await expect(revisoes).toHaveText([/^R02.*WIP/, /^R01.*Publicado/]);
  await painel.getByRole("button", { name: "Arquivadas (1)" }).click();
  await expect(revisoes).toHaveText([/^R02.*WIP/, /^R01.*Publicado/, /^R00.*Arquivado/]);
  await expect(painel.getByRole("button", { name: "Baixar PDF da R00" })).toBeVisible();

  await page.reload();
  await expect(painel.getByRole("button", { name: "Baixar PDF" })).toBeVisible();
  await page.goto(`/p/${id}/documentos`);
  await linhaDoDocumento(page, TERREO).getByRole("link", { name: TERREO }).press("Enter");
  await expect(painel.getByRole("button", { name: "Baixar PDF" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(painel).toHaveCount(0);
  await expect(page).toHaveURL(`/p/${id}/documentos`);
  await expect(linhaDoDocumento(page, TERREO).getByRole("link", { name: TERREO })).toBeFocused();
  await page.goBack();
  await expect(painel).toBeVisible();
});

test("em uma pasta de estado, a linha e o inspetor são da revisão daquele estado, com o caminho para a atual", async ({ page }) => {
  const id = await abrirComo(page, "Coordenador");
  await page.goto(`/p/${id}/documentos?estado=PUBLICADO`);
  const tipo = linhaDoDocumento(page, "RIA-ARQ-EX-PL-F002");
  await expect(tipo).toContainText("R01 Compartilhado");
  await expect(tipo).toContainText("Substituída");
  await tipo.getByRole("link").click();
  const painel = inspetor(page, "Planta baixa do pavimento tipo");
  await expect(painel).toContainText(/R00.*Publicado.*Substituída/);
  await painel.getByRole("link", { name: "Ver a atual, R01" }).click();
  await expect(painel).toContainText(/R01.*Compartilhado.*Vigente/);
  expect(parametros(page)).not.toHaveProperty("estado");
});

test("a fase aberta mostra as subpastas, para que os documentos delas não pareçam ter sumido", async ({ page }) => {
  await abrirComo(page, "Coordenador");
  await pastas(page).getByRole("button", { name: "Pastas de Arquitetura" }).click();
  await pastas(page).getByRole("link", { name: /^Executivo/ }).click();
  await expect.poll(() => codigosDaLista(page)).toEqual(["RIA-ARQ-EX-CT-F001"]);
  const subpastas = page.getByRole("navigation", { name: "Subpastas" });
  await subpastas.getByRole("link", { name: /^Plantas/ }).click();
  await expect(linhaDoDocumento(page, TERREO)).toBeVisible();
  await expect(subpastas.getByRole("link")).toHaveText([/^Pavimento tipo/]);
  await expect(pastaAtual(page)).toContainText("Plantas");
});

test("obra e leitor veem só o que lhes cabe, sem sinal do que está oculto, nem nos dados da página (C68)", async ({
  page,
  browser,
}) => {
  const id = await abrirComo(page, "Coordenador");
  const oculto = await idDoDocumento(page, SO_EM_WIP);
  await pastas(page).getByRole("link", { name: /^Hidrossanitário/ }).click();
  await expect(linhasDaLista(page)).toHaveCount(1);
  const { disciplina: hidrossanitario } = parametros(page);

  for (const [pessoa, total] of [["Obra", 3], ["Leitor", 5]] as const) {
    const dela = await outraPessoa(browser);
    await dela.setViewportSize(NO_COMPUTADOR);
    await abrirComo(dela, pessoa);
    await expect(linhasDaLista(dela)).toHaveCount(total);
    await expect(dela.getByRole("link", { name: "Enviar arquivos" })).toHaveCount(0);
    await expect(pastas(dela).getByRole("link", { name: /Publicado|WIP|Compartilhado|Arquivado/ })).toHaveCount(0);
    // A R01 compartilhada, que substitui esta, não existe para ela.
    await expect(linhaDoDocumento(dela, "RIA-ARQ-EX-PL-F002")).toContainText(/R00.*Publicado.*Vigente/);

    const terreo = await idDoDocumento(dela, TERREO);
    for (const consulta of ["", `?doc=${terreo}`, "?ordem=REVISAO", "?q=RIA"]) {
      const html = await (await dela.request.get(`/p/${id}/documentos${consulta}`)).text();
      expect(html, `${pessoa} ${consulta}`).toContain("Planta baixa do térreo");
      expect(html, `${pessoa} ${consulta}`).not.toMatch(
        /WIP|COMPARTILHADO|Compartilhado|ARQUIVADO|Arquivado|em elaboração|R02|CT-F001|RIA-HID|RIA-ELE|Hidrossanit|porEstado|enderecoDeEnviar|versoesInternas|pastaAberta|destinos|Nova subpasta|Editar subpasta|Acesso à pasta/,
      );
    }

    const semDocumento = await semConsulta(dela, id, `doc=${randomUUID()}`);
    expect(semDocumento).toContain("Este documento não existe ou você não tem acesso a ele.");
    expect(await semConsulta(dela, id, `doc=${oculto}`)).toBe(semDocumento);
    const semPasta = await semConsulta(dela, id, `disciplina=${randomUUID()}`);
    expect(semPasta).toContain("Esta pasta não existe ou você não tem acesso a ela.");
    for (const consulta of [`disciplina=${hidrossanitario}`, "estado=WIP", "estado=ARQUIVADO"]) {
      expect(await semConsulta(dela, id, consulta), consulta).toBe(semPasta);
    }
    const semResultado = await semConsulta(dela, id, "q=corte");
    expect(semResultado).toContain("Nenhum resultado para “corte”");
    expect(semResultado).not.toMatch(/acesso|oculto|permiss/i);
  }
});

test("em 360 px, a obra encontra a prancha pela busca ou pelas pastas e a baixa, com folga de toque (C69)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await abrirComo(page, "Obra");
  await busca(page).fill("pavimento");
  await busca(page).press("Enter");
  await expect(linhasDaLista(page)).toHaveCount(1);
  expect(await sobraNaLargura(page)).toBe(0);
  await page.reload();
  await expect(linhasDaLista(page)).toHaveCount(1);
  await percorrerComTab(page, "busca", page.locator("a:visible, button:visible, input:visible"));

  await linhasDaLista(page).first().click();
  const painel = page.getByRole("dialog", { name: "Planta baixa do pavimento tipo" });
  const baixar = painel.getByRole("button", { name: "Baixar PDF" });
  expect((await baixar.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(baixar).toBeInViewport({ ratio: 1 });
  const download = page.waitForEvent("download");
  await baixar.click();
  expect((await download).suggestedFilename()).toBe("RIA-ARQ-EX-PL-F002-R00.pdf");
  await expect(painel).toBeVisible();
  await painel.getByRole("button", { name: "Fechar" }).click();
  await expect(painel).toHaveCount(0);

  await page.getByRole("button", { name: "Pastas", exact: true }).click();
  const arquitetura = pastas(page).getByRole("link", { name: /^Arquitetura/ });
  for (const alvo of [arquitetura, pastas(page).getByRole("button", { name: "Pastas de Arquitetura" })]) {
    const { width, height } = (await alvo.boundingBox())!;
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
  }
  await arquitetura.click();
  await expect(linhasDaLista(page)).toHaveCount(2);
  await expect(pastas(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Ordenar" }).click();
  await page.getByRole("menuitem", { name: "Mais antigos" }).click();
  await expect(page).toHaveURL(/ordem=DATA/);
  await expect.poll(() => codigosDaLista(page)).toEqual(["RIA-ARQ-EX-PL-F002", TERREO].toSorted());
});

test("um clique, um download, mesmo com clique duplo, com o nome certo e sem sair da tela (C69)", async ({ page }) => {
  await abrirComo(page, "Obra");
  const chamadas: string[] = [];
  page.on("request", (requisicao) => {
    if (requisicao.method() !== "GET") chamadas.push(requisicao.postData() ?? "");
  });
  const downloads: string[] = [];
  page.on("download", (download) => downloads.push(download.suggestedFilename()));
  const abertas: unknown[] = [];
  page.context().on("page", (nova) => abertas.push(nova));

  await linhaDoDocumento(page, TERREO).getByRole("link").click();
  const painel = inspetor(page, "Planta baixa do térreo");
  await painel.getByRole("button", { name: "Baixar DWG" }).dblclick();
  await expect.poll(() => downloads).toEqual([`${TERREO}-R01.dwg`]);
  await painel.getByRole("button", { name: "Baixar PDF" }).click();
  await expect.poll(() => downloads).toEqual([`${TERREO}-R01.dwg`, `${TERREO}-R01.pdf`]);
  expect(chamadas).toHaveLength(2);
  expect(abertas).toEqual([]);
  await expect(painel).toBeVisible();
});

test("quem perde o acesso com o inspetor aberto, ou fica sem conexão, vê por que não baixou", async ({ browser }) => {
  const { coordenador, projetista: page, codigo, em } = await projetoComProjetista(browser);
  await page.setViewportSize(NO_COMPUTADOR);
  await abrirEnvio(page);
  await escolher(page, arquivo(`${codigo}-ARQ-EX-PL-F001-R00.pdf`));
  await enviarTudo(page, 1);
  await page.goto(em("documentos"));
  await linhasDaLista(page).first().getByRole("link").click();
  const painel = inspetor(page, "Planta F001");
  const baixar = painel.getByRole("button", { name: "Baixar PDF" });
  await expect(baixar).toBeVisible();

  await page.route(`**${em("documentos")}*`, (rota) => (rota.request().method() === "POST" ? rota.abort() : rota.fallback()));
  await baixar.click();
  await expect(painel.getByRole("alert")).toHaveText("Não foi possível baixar. Confira a sua conexão e tente de novo.");
  await page.unrouteAll();

  await coordenador.goto(em("configuracoes/membros"));
  await linha(coordenador, "Pedro Projetista").getByRole("button").click();
  await coordenador.getByRole("button", { name: "Remover do projeto" }).click();
  await coordenador.getByRole("button", { name: "Remover", exact: true }).click();
  await expect(linha(coordenador, "Pedro Projetista")).toHaveCount(0);
  await baixar.click();
  await expect(painel.getByRole("alert")).toHaveText("Este arquivo não existe ou você não tem mais acesso a ele.");
});

test("título e nome original com caractere que inverte a direção não se disfarçam (C70)", async ({ browser }) => {
  const { projetista: page, codigo, em } = await projetoComProjetista(browser);
  await page.setViewportSize(NO_COMPUTADOR);
  await abrirEnvio(page);
  await escolher(page, arquivo("planta-\u202Exe.pdf"));
  for (const [campo, valor] of [["Obra", codigo], ["Disciplina", "ARQ"], ["Fase", "EX"], ["Tipo", "PL"]] as const) {
    await campoDaLinha(page, campo, 1).selectOption(valor);
  }
  for (const [campo, valor] of [["Folha", "F001"], ["Revisão", "R00"]] as const) {
    await campoDaLinha(page, campo, 1).fill(valor);
    await campoDaLinha(page, campo, 1).press("Enter");
  }
  await page.getByLabel("Título da linha 1, opcional").fill("Planta \u202Efdp.exe");
  await page.getByLabel("Título da linha 1, opcional").press("Enter");
  await enviarTudo(page, 1);

  await page.goto(em("documentos"));
  await expect(linhasDaLista(page).first()).toContainText("Planta \uFFFDfdp.exe");
  await linhasDaLista(page).first().getByRole("link").click();
  const painel = inspetor(page, "Planta \uFFFDfdp.exe");
  await expect(painel.getByRole("tabpanel")).toContainText("planta-\uFFFDxe.pdf");
  expect(await conteudo(page)).not.toMatch(/[\u202A-\u202E\u2066-\u2069]/);
});

test("a busca parte de qualquer tela do projeto, e só existe para quem vê documentos", async ({ page, browser }) => {
  const id = await abrirComo(page, "Coordenador");
  await page.goto(`/p/${id}/configuracoes/equipes`);
  await buscar(page, "formas");
  await expect(page).toHaveURL(`/p/${id}/documentos?q=formas`);
  await expect(linhasDaLista(page)).toHaveCount(2);
  await page.getByRole("link", { name: "Limpar" }).click();
  await expect(linhasDaLista(page)).toHaveCount(10);

  const administrador = await outraPessoa(browser);
  await entrarComo(administrador, "Administrador geral");
  await expect(busca(administrador)).toHaveCount(0);
  await abrirDaLista(administrador, PROJETO_SEMEADO);
  await expect(administrador.getByRole("heading", { name: "Configurações" })).toBeVisible();
  await expect(busca(administrador)).toHaveCount(0);
});

test("a árvore funciona só com o teclado, com o foco à vista e a pasta atual anunciada", async ({ page }) => {
  await abrirComo(page, "Projetista · Arquitetura");
  const arvore = pastas(page);
  await expect(arvore.getByRole("link").filter({ hasText: "WIP" })).toContainText("WIP da minha equipe");
  const abrir = arvore.getByRole("button", { name: "Pastas de Publicado" });
  await expect(abrir).toHaveAttribute("aria-expanded", "false");
  await abrir.focus();
  await page.keyboard.press("Enter");
  await expect(abrir).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  const publicado = arvore.getByRole("link", { name: /^Publicado/ });
  await expect(publicado).toBeFocused();
  expect(await publicado.evaluate((elemento) => getComputedStyle(elemento).boxShadow)).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(publicado).toHaveAttribute("aria-current", "page");
  await expect(publicado).toBeFocused();
  await expect(arvore.locator("[aria-current=page]")).toHaveCount(1);
  await expect(page.getByRole("status").filter({ hasText: "documentos" })).toHaveText("5 documentos");
});

test("abrir a tela e passar pelas linhas só lê: nenhum acesso é registrado sem clique em baixar", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  const gravacoes: string[] = [];
  page.on("request", (requisicao) => {
    if (requisicao.method() !== "GET" || requisicao.headers()["next-action"]) gravacoes.push(requisicao.url());
  });
  await abrirDaLista(page, PROJETO_SEMEADO);
  await linhaDoDocumento(page, TERREO).hover();
  await linhaDoDocumento(page, TERREO).getByRole("link").click();
  await expect(inspetor(page, "Planta baixa do térreo").getByRole("button", { name: "Baixar PDF" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(gravacoes).toEqual([]);
});
