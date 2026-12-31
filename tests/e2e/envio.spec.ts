import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Page, type Route } from "@playwright/test";
import {
  abrirEnvio,
  arquivo,
  campoDaLinha,
  enviarProntos,
  enviarTudo,
  escolher,
  linhaDoLote,
  resumo,
  situacao,
  soltar,
  tabela,
} from "./apoio/envio";
import { adicionarCampo } from "./apoio/nomenclatura";
import { abrirDaLista, entrarComo, PROJETO_SEMEADO, projetoComProjetista } from "./apoio/projeto";
import { percorrerComTab, sobraNaLargura } from "./apoio/tela";

const AREA = "[data-slot=file-dropzone]";
const PENDENTES = /\/pendentes\//;

/** Uma chamada às actions da tela, reconhecida pelo que envia. */
const naAction = (contem: string, tratar: (rota: Route) => Promise<unknown>) => async (rota: Route) => {
  const requisicao = rota.request();
  if (requisicao.method() === "POST" && requisicao.postData()?.includes(contem)) await tratar(rota);
  else await rota.fallback();
};

/** Conta as transferências e, em cada uma, chama `aoReceber` antes de deixá-la seguir. */
async function observarTransferencias(page: Page, aoReceber: (rota: Route, ordem: number) => Promise<unknown> | void) {
  let total = 0;
  await page.route(PENDENTES, async (rota) => {
    if (rota.request().method() !== "PUT") return rota.continue();
    total += 1;
    await aoReceber(rota, total);
    await rota.continue().catch(() => undefined);
  });
  return () => total;
}

test("solta válidos e inválidos, corrige na tabela, e os prontos seguem sem esperar os demais (C61)", async ({
  browser,
}) => {
  const { projetista: page, codigo, em } = await projetoComProjetista(browser);
  await abrirEnvio(page);
  await expect(page).toHaveURL(em("enviar"));
  await expect(page.getByText("Nenhum arquivo na lista")).toBeVisible();

  const planta = arquivo(`${codigo}-ARQ-EX-PL-F001-R00.pdf`, "primeira emissão");
  await soltar(
    page,
    AREA,
    planta,
    arquivo(`${codigo}-ARQ-EX-PL-F001-R00.dwg`),
    arquivo(`${codigo}-ARQT-EX-PL-F002-R00.pdf`),
    arquivo(`${codigo}-EST-EXE-PL-F001-R00.pdf`),
    arquivo(`${codigo}-ARQ-EX-PL-F003-R00.exe`),
  );
  await expect(resumo(page)).toHaveText("2 prontos, 3 com problema");
  await expect(campoDaLinha(page, "Disciplina", 3)).toHaveAccessibleDescription(/“ARQT” não existe neste projeto/);
  await expect(campoDaLinha(page, "Fase", 4)).toHaveAccessibleDescription(/“EXE” não existe no padrão/);
  await expect(linhaDoLote(page, 5)).toContainText("O projeto não aceita arquivos .exe");

  await enviarProntos(page).click();
  await expect(resumo(page)).toHaveText("3 com problema, 2 enviados");
  await expect(page.getByText("2 arquivos enviados")).toBeVisible();
  await expect(situacao(page, 1)).toContainText("R00 v1");
  await expect(situacao(page, 2)).toContainText("R00 v1");

  await campoDaLinha(page, "Disciplina", 3).selectOption("ARQ");
  await campoDaLinha(page, "Fase", 4).selectOption({ label: "EX · Executivo" });
  await expect(situacao(page, 3)).toHaveText(/ProntoPrimeiro envio$/);
  await expect(linhaDoLote(page, 3)).toContainText(`Vai como ${codigo}-ARQ-EX-PL-F002-R00.pdf`);
  await expect(situacao(page, 4)).toHaveText(/ProntoPrimeiro envio$/);
  await page.getByRole("button", { name: "Remover linha 5" }).click();
  await enviarTudo(page, 4);

  // Recarregar esvazia a lista; o que foi enviado está no servidor, que já espera a continuação de cada um.
  await page.reload();
  await expect(tabela(page)).toHaveCount(0);
  await escolher(
    page,
    planta,
    arquivo(`${codigo}-ARQ-EX-PL-F002-R00.pdf`),
    arquivo(`${codigo}-EST-EX-PL-F001-R02.pdf`),
  );
  await expect(resumo(page)).toHaveText("2 prontos, 1 com problema");
  await expect(campoDaLinha(page, "Revisão", 3)).toHaveAccessibleDescription(/“R02” fora da sequência. Use R00 ou R01/);
  await enviarProntos(page).click();
  await expect(situacao(page, 1)).toContainText("Este arquivo é igual ao que já está na R00 v1.");
  await expect(situacao(page, 2)).toContainText("R00 v2");

  // Em Documentos, também após recarregar. O PDF e o DWG da F001 são do mesmo documento.
  await page.goto(em("documentos"));
  await page.reload();
  const documentos = page.getByRole("table", { name: "Documentos" });
  await expect(documentos.getByRole("row")).toHaveCount(4);
  for (const [prancha, formatos] of [
    ["ARQ-EX-PL-F001", "PDF, DWG"],
    ["ARQ-EX-PL-F002", "PDF"],
    ["EST-EX-PL-F001", "PDF"],
  ]) {
    const daPrancha = documentos.getByRole("row").filter({ hasText: `${codigo}-${prancha}` });
    await expect(daPrancha.getByRole("cell", { name: formatos, exact: true })).toBeVisible();
    await expect(daPrancha).toContainText("WIP");
  }
});

test("nome sem os campos do padrão é preenchido só com o teclado, e a tela leva o foco adiante (C61)", async ({
  browser,
}) => {
  const { projetista: page, codigo, em } = await projetoComProjetista(browser);
  await page.goto(em("enviar"));
  await escolher(page, arquivo("planta final.pdf"));
  await expect(resumo(page)).toHaveText("1 com problema");
  await expect(linhaDoLote(page, 1)).toContainText("O nome tem 1 campo, e o padrão pede 6.");
  await percorrerComTab(page, "enviar", page.locator("a:visible, button:visible, input:visible, select:visible"));

  // Campo com erro já tem um contorno: o do foco precisa ser outro.
  for (const campo of ["Fase", "Folha"]) {
    const contorno = () => campoDaLinha(page, campo, 1).evaluate((elemento) => getComputedStyle(elemento).boxShadow);
    const semFoco = await contorno();
    await campoDaLinha(page, campo, 1).focus();
    await expect.poll(contorno).not.toBe(semFoco);
    await page.keyboard.press("Tab");
    await expect.poll(contorno).toBe(semFoco);
  }

  // O botão faz o mesmo que arrastar.
  const escolha = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "escolha no computador" }).press("Enter");
  await (await escolha).setFiles([arquivo("outra.pdf")]);
  await expect(resumo(page)).toHaveText("2 com problema");

  for (const [campo, valor] of [["Obra", codigo], ["Disciplina", "ARQ"], ["Fase", "EX"], ["Tipo", "CT"]] as const) {
    const seletor = campoDaLinha(page, campo, 1);
    await expect(seletor).toHaveValue("");
    await seletor.focus();
    await page.keyboard.type(valor);
    await expect(seletor).toHaveValue(valor);
    await expect(seletor).toBeFocused();
  }
  await campoDaLinha(page, "Folha", 1).fill("f1");
  await page.keyboard.press("Tab");
  await expect(campoDaLinha(page, "Folha", 1)).toHaveAccessibleDescription(/fora do formato. Use F e 3 dígitos, como F001/);
  await expect(campoDaLinha(page, "Revisão", 1)).toBeFocused();
  await page.keyboard.type("r00");
  await page.keyboard.press("Enter");
  await expect(campoDaLinha(page, "Revisão", 1)).toHaveValue("R00");
  await campoDaLinha(page, "Folha", 1).fill("f001");
  await page.keyboard.press("Enter");
  await expect(situacao(page, 1)).toHaveText(/ProntoPrimeiro envio$/);

  await page.getByRole("button", { name: "Remover linha 1" }).focus();
  await page.keyboard.press("Enter");
  await expect(tabela(page).getByRole("row")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Remover linha 1" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "escolha no computador" })).toBeFocused();
});

test("corrigir ou remover uma linha refaz as repetições e os números que as mensagens citam", async ({ browser }) => {
  const { projetista: page, codigo } = await projetoComProjetista(browser);
  await abrirEnvio(page);
  const nome = `${codigo}-ARQ-EX-PL-F001-R00.pdf`;
  await escolher(page, arquivo("sobra.exe"), arquivo(nome), arquivo(nome));
  await expect(linhaDoLote(page, 2)).toContainText("Mesmo código, revisão e formato da linha 3.");
  await expect(linhaDoLote(page, 3)).toContainText("Mesmo código, revisão e formato da linha 2.");
  await page.getByRole("button", { name: "Remover linha 1" }).click();
  await expect(linhaDoLote(page, 1)).toContainText("formato da linha 2.");
  await expect(linhaDoLote(page, 2)).toContainText("formato da linha 1.");
  await page.getByRole("button", { name: "Remover linha 1" }).click();
  await expect(resumo(page)).toHaveText("1 pronto");
});

test("clicar duas vezes em enviar não descarta as linhas por corrigir, e pelo teclado o foco vai ao resumo", async ({ browser }) => {
  const { projetista: page, codigo } = await projetoComProjetista(browser);
  await abrirEnvio(page);
  await escolher(page, arquivo(`${codigo}-ARQ-EX-PL-F001-R00.pdf`), arquivo(`${codigo}-ARQT-EX-PL-F002-R00.pdf`));
  await expect(resumo(page)).toHaveText("1 pronto, 1 com problema");
  await enviarProntos(page).dblclick();
  await expect(resumo(page)).toHaveText("1 com problema, 1 enviado");
  await expect(enviarProntos(page)).toHaveCount(0);

  await campoDaLinha(page, "Disciplina", 2).selectOption("ARQ");
  await enviarProntos(page).press("Enter");
  await expect(resumo(page)).toBeFocused();
  await expect(resumo(page)).toHaveText("2 enviados");
});

test("um envio que cai mostra o erro na linha e conclui ao tentar de novo, sem afetar os outros (C62)", async ({
  browser,
}) => {
  const { projetista: page, codigo } = await projetoComProjetista(browser);
  await abrirEnvio(page);
  const transferencias = await observarTransferencias(page, (rota, ordem) => (ordem === 1 ? rota.abort() : undefined));
  await escolher(page, ...["F001", "F002", "F003"].map((folha) => arquivo(`${codigo}-ARQ-EX-PL-${folha}-R00.pdf`)));
  await enviarProntos(page).click();
  await expect(resumo(page)).toHaveText("1 não enviado, 2 enviados");
  const queCaiu = tabela(page).getByRole("row").filter({ hasText: "Não enviado" });
  await expect(queCaiu).toContainText("O envio foi interrompido. Confira a sua conexão e tente de novo.");
  await queCaiu.getByRole("button", { name: /^Tentar de novo/ }).click();
  await expect(resumo(page)).toHaveText("3 enviados");
  expect(transferencias()).toBe(4);
  for (const numero of [1, 2, 3]) await expect(situacao(page, numero)).toContainText("R00 v1");
});

test("se o arquivo já chegou, tentar de novo repete só a confirmação, sem criar outra versão (C62)", async ({
  browser,
}) => {
  const { projetista: page, codigo, em } = await projetoComProjetista(browser);
  await abrirEnvio(page);
  const transferencias = await observarTransferencias(page, () => undefined);
  let respostasPerdidas = 0;
  const perderAResposta = naAction('"envioId"', async (rota) => {
    if (respostasPerdidas > 0) return rota.fallback();
    respostasPerdidas += 1;
    await rota.fetch();
    await rota.abort();
  });
  await page.route(`**${em("enviar")}`, perderAResposta);
  await escolher(page, arquivo(`${codigo}-ARQ-EX-PL-F001-R00.pdf`));
  await enviarProntos(page).click();
  await expect(situacao(page, 1)).toContainText("Não foi possível falar com o servidor.");
  await page.getByRole("button", { name: "Tentar de novo, linha 1" }).click();
  await expect(situacao(page, 1)).toContainText("R00 v1");
  expect([transferencias(), respostasPerdidas]).toEqual([1, 1]);
});

test("se a conferência falha, a linha oferece tentar de novo e não envia o que não foi pedido", async ({ browser }) => {
  const { projetista: page, codigo, em } = await projetoComProjetista(browser);
  await abrirEnvio(page);
  const semServidor = naAction('"arquivos"', (rota) => rota.abort());
  await page.route(`**${em("enviar")}`, semServidor);
  await escolher(page, arquivo(`${codigo}-ARQ-EX-PL-F001-R00.pdf`), arquivo(`${codigo}-ARQ-EX-PL-F002-R00.pdf`));
  await expect(resumo(page)).toHaveText("2 não enviados");
  await page.unroute(`**${em("enviar")}`, semServidor);
  await page.getByRole("button", { name: "Tentar os 2 de novo" }).click();
  await expect(resumo(page)).toHaveText("2 prontos");
});

test("sair com envios em andamento pede confirmação, ao fechar, seguir um link, voltar ou encerrar a sessão (C62)", async ({
  browser,
}) => {
  const { projetista: page, codigo, em } = await projetoComProjetista(browser);
  await abrirEnvio(page);
  const liberado = Promise.withResolvers<void>();
  await observarTransferencias(page, () => liberado.promise);
  const nomes = ["F001", "F002", "F003", "F004", "F005"].map((folha) => arquivo(`${codigo}-ARQ-EX-PL-${folha}-R00.pdf`));
  await escolher(page, ...nomes);
  await enviarProntos(page).click();
  await expect(situacao(page, 1)).toContainText("Enviando");
  await expect(situacao(page, 5)).toHaveText(/Na fila$/);

  const perguntas: string[] = [];
  page.on("dialog", async (dialogo) => {
    perguntas.push(dialogo.type());
    await dialogo.dismiss();
  });
  const documentos = page.getByRole("navigation", { name: "Navegação do projeto" }).getByRole("link", { name: "Documentos" });
  await documentos.click();
  expect(perguntas).toEqual(["confirm"]);
  await page.evaluate(() => window.history.back());
  await expect.poll(() => perguntas).toEqual(["confirm", "confirm"]);
  await page.getByRole("button", { name: /^Conta/ }).click();
  await page.getByRole("menuitem", { name: "Sair" }).click();
  await expect.poll(() => perguntas).toEqual(["confirm", "confirm", "confirm"]);
  const busca = page.getByRole("searchbox", { name: "Buscar documentos" });
  await busca.fill("planta");
  await busca.press("Enter");
  await expect.poll(() => perguntas.splice(3)).toEqual(["confirm"]);
  await expect(page).toHaveURL(em("enviar"));
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => perguntas).toEqual(["confirm", "confirm", "confirm", "beforeunload"]);
  await expect(page).toHaveURL(em("enviar"));
  await expect(situacao(page, 1)).toContainText("Enviando");

  liberado.resolve();
  await expect(resumo(page)).toHaveText("5 enviados");
  await documentos.click();
  await expect(page).toHaveURL(em("documentos"));
  expect(perguntas).toHaveLength(4);
});

test("quem aceita sair deixa a tela, e o envio interrompido não vira documento (C62)", async ({ browser }) => {
  const { projetista: page, codigo, em } = await projetoComProjetista(browser);
  await abrirEnvio(page);
  const liberado = Promise.withResolvers<void>();
  await observarTransferencias(page, () => liberado.promise);
  const nome = `${codigo}-ARQ-EX-PL-F001-R00.pdf`;
  await escolher(page, arquivo(nome));
  await enviarProntos(page).click();
  await expect(situacao(page, 1)).toContainText("Enviando");
  page.once("dialog", (dialogo) => dialogo.accept());
  await page.getByRole("navigation", { name: "Navegação do projeto" }).getByRole("link", { name: "Documentos" }).click();
  await expect(page).toHaveURL(em("documentos"));
  liberado.resolve();

  await page.unroute(PENDENTES);
  await abrirEnvio(page);
  await escolher(page, arquivo(nome));
  await enviarTudo(page, 1);
  await expect(situacao(page, 1)).toContainText("R00 v1");
});

test("sem descrição no nome, o título é digitado; com ela, vem do nome (C63)", async ({ browser }) => {
  const { projetista: page, coordenador, codigo, em } = await projetoComProjetista(browser);
  await abrirEnvio(page);
  const nome = `${codigo}-ARQ-EX-PL-F001-R00.pdf`;
  await escolher(page, arquivo(nome));
  const titulo = page.getByLabel("Título da linha 1, opcional");
  await expect(titulo).toHaveAttribute("placeholder", "Planta F001");
  await titulo.fill("  Planta baixa   do térreo ");
  await titulo.press("Enter");
  await expect(situacao(page, 1)).toHaveText(/ProntoPrimeiro envio$/);

  const enviado = page.waitForRequest((requisicao) => requisicao.postData()?.includes('"sha256"') ?? false);
  await enviarProntos(page).click();
  expect((await enviado).postData()).toContain("Planta baixa   do térreo");
  await expect(situacao(page, 1)).toContainText("R00 v1");
  await expect(titulo).toHaveCount(0);
  await expect(linhaDoLote(page, 1)).toContainText("Planta baixa do térreo");

  await coordenador.goto(em("configuracoes/nomenclatura"));
  await adicionarCampo(coordenador, "Descrição");
  await coordenador.getByRole("button", { name: "Salvar padrão" }).click();
  await expect(coordenador.getByText("Padrão salvo")).toBeVisible();
  await page.reload();
  await escolher(page, arquivo(`${codigo}-ARQ-EX-PL-F002-R00-Cobertura.pdf`), arquivo(nome));
  await expect(resumo(page)).toHaveText("2 prontos");
  await expect(linhaDoLote(page, 1)).toContainText("Cobertura");
  await expect(titulo).toHaveCount(0);
  await expect(page.getByLabel("Título da linha 2, opcional")).toHaveAttribute("placeholder", "Planta baixa do térreo");

  await page.getByRole("button", { name: "Remover linha 2" }).click();
  await enviarTudo(page, 1);
  await page.goto(em("documentos"));
  const linhaDe = (folha: string) => page.getByRole("row").filter({ hasText: `${codigo}-ARQ-EX-PL-${folha}` });
  await expect(linhaDe("F001")).toContainText("Planta baixa do térreo");
  await expect(linhaDe("F002")).toContainText("Cobertura");
});

test("um lote grande passa de três em três, e uma correção no meio dele não espera o fim (C61)", async ({ browser }) => {
  test.slow();
  const QUANTIDADE = 40;
  const { projetista: page, codigo } = await projetoComProjetista(browser);
  await abrirEnvio(page);
  const abertas = new Set<object>();
  let maximo = 0;
  const tresAbertas = Promise.withResolvers<void>();
  const contar = (requisicao: { method(): string; url(): string }, mudar: () => void) => {
    if (requisicao.method() === "PUT" && PENDENTES.test(requisicao.url())) mudar();
    maximo = Math.max(maximo, abertas.size);
    if (maximo === 3) tresAbertas.resolve();
  };
  page.on("request", (requisicao) => contar(requisicao, () => abertas.add(requisicao)));
  page.on("requestfinished", (requisicao) => contar(requisicao, () => abertas.delete(requisicao)));
  await page.route(PENDENTES, async (rota) => {
    await tresAbertas.promise;
    await new Promise((pronto) => setTimeout(pronto, 150));
    await rota.continue();
  });

  const folhas = Array.from({ length: QUANTIDADE }, (_, indice) => `F${String(indice + 1).padStart(3, "0")}`);
  await escolher(
    page,
    arquivo(`${codigo}-ARQT-EX-CT-F001-R00.pdf`),
    ...folhas.map((folha) => arquivo(`${codigo}-ARQ-EX-PL-${folha}-R00.pdf`)),
  );
  await expect(resumo(page)).toHaveText(`${QUANTIDADE} prontos, 1 com problema`);
  await enviarProntos(page).click();
  await expect(situacao(page, 2)).toContainText("R00 v1");
  await campoDaLinha(page, "Disciplina", 1).selectOption("ARQ");
  await expect(situacao(page, 1)).toHaveText(/ProntoPrimeiro envio$/);
  await expect(situacao(page, QUANTIDADE + 1)).toHaveText(/Na fila$/);
  await enviarProntos(page).click();
  await expect(resumo(page)).toHaveText(`${QUANTIDADE + 1} enviados`, { timeout: 60_000 });
  expect(maximo).toBe(3);
});

test("mais de 200 arquivos de uma vez não entram, e a tela diz por quê", async ({ page }) => {
  await entrarComo(page, "Projetista · Arquitetura");
  await abrirDaLista(page, PROJETO_SEMEADO);
  await abrirEnvio(page);
  await escolher(page, ...Array.from({ length: 201 }, (_, indice) => arquivo(`${indice}.pdf`)));
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "A lista aceita até 200 arquivos de cada vez, e você escolheu 201. Nenhum foi acrescentado.",
  );
  await expect(tabela(page)).toHaveCount(0);
});

test("os hashes de um arquivo maior que um bloco são os do conteúdo inteiro", async ({ browser }) => {
  const { projetista: page, codigo } = await projetoComProjetista(browser);
  await abrirEnvio(page);
  const conteudo = randomBytes(9 * 1024 * 1024 + 7);
  await escolher(page, arquivo(`${codigo}-ARQ-EX-MO-F001-R00.rvt`, conteudo));
  const iniciado = page.waitForRequest((requisicao) => requisicao.postData()?.includes('"sha256"') ?? false);
  await enviarTudo(page, 1);
  const hash = (algoritmo: string) => createHash(algoritmo).update(conteudo).digest("hex");
  expect(JSON.parse((await iniciado).postData()!)[0].arquivo).toMatchObject({
    tamanho: conteudo.length,
    sha256: hash("sha256"),
    md5: hash("md5"),
  });
});

test("nome com caractere que inverte a direção não se disfarça, nem nas mensagens", async ({ page }) => {
  await entrarComo(page, "Projetista · Arquitetura");
  await abrirDaLista(page, PROJETO_SEMEADO);
  await abrirEnvio(page);
  await escolher(page, arquivo("RIA-ARQ-EX\u202E-PL-F009-R00.pdf"), arquivo("planta-\u202Efdp.exe"));
  await expect(resumo(page)).toHaveText("2 com problema");
  await expect(linhaDoLote(page, 2)).toContainText("planta-\uFFFDfdp.exe");
  expect(await page.getByRole("main").innerText()).not.toMatch(/[\u202A-\u202E\u2066-\u2069]/);
});

test("arquivo solto fora da área não tira a pessoa da tela", async ({ page }) => {
  await entrarComo(page, "Projetista · Arquitetura");
  await abrirDaLista(page, PROJETO_SEMEADO);
  await abrirEnvio(page);
  const impedido = page.evaluate(
    () => new Promise((pronto) => window.addEventListener("drop", (evento) => setTimeout(() => pronto(evento.defaultPrevented)))),
  );
  await soltar(page, "h1", arquivo("planta.pdf"));
  expect(await impedido).toBe(true);
  await expect(tabela(page)).toHaveCount(0);
});

test("quem não envia não vê o botão, e o endereço da tela não existe para ele", async ({ page }) => {
  for (const pessoa of ["Coordenador", "Obra", "Leitor"]) {
    await page.context().clearCookies();
    await entrarComo(page, pessoa);
    const id = await abrirDaLista(page, PROJETO_SEMEADO);
    await expect(page.getByRole("heading", { name: "Documentos" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Enviar arquivos" })).toHaveCount(0);
    expect((await page.goto(`/p/${id}/enviar`))?.status(), pessoa).toBe(404);
  }
});

test("em 360 px, a tabela vira lista, sem rolagem lateral, e dá para corrigir", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await entrarComo(page, "Projetista · Arquitetura");
  await abrirDaLista(page, PROJETO_SEMEADO);
  await abrirEnvio(page);
  await escolher(page, arquivo("planta.pdf"), arquivo("RIA-ARQ-EX-FA-F009-R00.pdf"));
  await expect(resumo(page)).toHaveText("1 pronto, 1 com problema");
  expect(await sobraNaLargura(page)).toBe(0);
  const fase = campoDaLinha(page, "Fase", 1);
  await fase.selectOption("EX");
  await expect(fase).toHaveValue("EX");
  expect((await fase.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});
