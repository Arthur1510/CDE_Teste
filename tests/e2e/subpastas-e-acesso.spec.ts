import { expect, test, type Browser, type Page } from "@playwright/test";
import { emailNovo } from "./apoio/conta";
import { idDoDocumento, linhaDoDocumento, linhasDaLista, pastaAtual, pastas } from "./apoio/documentos";
import { arquivo, enviarProntos, enviarTudo, escolher, resumo } from "./apoio/envio";
import {
  abrirDaLista,
  convidarPelaTela,
  criarContaPeloLink,
  criarEquipePelaTela,
  outraPessoa,
  projetoComProjetista,
} from "./apoio/projeto";
import { acionarPeloTeclado, escolherPeloTeclado, escreverPeloTeclado, irComTab } from "./apoio/teclado";
import { sobraNaLargura } from "./apoio/tela";

const NO_COMPUTADOR = { width: 1440, height: 900 };

/** Em 360 px ele é um diálogo; no computador, um cartão ao lado da lista. */
const painel = (page: Page, titulo: string) =>
  page.getByRole("complementary", { name: titulo }).or(page.getByRole("dialog", { name: titulo }));
const botao = (page: Page, nome: string) => page.getByRole("button", { name: nome, exact: true });
const subpasta = (page: Page, nome: string) =>
  page.getByRole("navigation", { name: "Subpastas" }).getByRole("link", { name: nome });
const caminhoAberto = (page: Page, caminho: string) =>
  expect(page.getByRole("main").getByText(caminho, { exact: true })).toBeVisible();

/** Além do projetista da Arquitetura, um de outra equipe e um leitor, cada um na sua sessão. */
async function montarProjeto(browser: Browser) {
  const projeto = await projetoComProjetista(browser);
  const { coordenador, projetista, em, nome } = projeto;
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
  for (const page of [coordenador, projetista, instalador, leitor]) await page.setViewportSize(NO_COMPUTADOR);
  await projetista.goto(em("documentos"));
  return { ...projeto, instalador, leitor };
}

/** Pela árvore, até a fase em que tudo acontece. */
async function abrirExecutivo(page: Page, acionar: typeof acionarPeloTeclado) {
  await acionar(page, pastas(page).getByRole("link", { name: /^Arquitetura/ }).first());
  await expect(pastaAtual(page)).toContainText("Arquitetura");
  await acionar(page, pastas(page).getByRole("link", { name: /^Executivo/ }).first());
  await caminhoAberto(page, "Arquitetura / Executivo");
}
const clicar: typeof acionarPeloTeclado = (_, alvo) => alvo.click();

async function criarSubpasta(page: Page, nome: string) {
  await botao(page, "Nova subpasta").click();
  await painel(page, "Nova subpasta").getByLabel("Nome").fill(nome);
  await botao(page, "Criar subpasta").click();
  await expect(painel(page, "Nova subpasta")).toHaveCount(0);
}

/** Na pasta aberta, que continua aberta. */
async function enviarNaAberta(page: Page, codigo: string) {
  const endereco = page.url();
  await page.getByRole("link", { name: "Enviar arquivos" }).click();
  await escolher(page, arquivo(`${codigo}-R00.pdf`));
  await enviarTudo(page, 1);
  await page.goto(endereco);
  await expect(linhaDoDocumento(page, codigo)).toBeVisible();
}

const html = async (page: Page, endereco: string) => (await page.request.get(endereco)).text();
/** O que o navegador recebe ao trocar de tela sem recarregar. */
const rsc = async (page: Page, endereco: string) =>
  (await page.request.get(endereco, { headers: { RSC: "1" } })).text();

test("só com o teclado, o projetista cria uma subpasta, envia com ela aberta e move o documento (C71)", async ({ browser }) => {
  test.slow();
  const { projetista: page, codigo: projeto, em, leitor, instalador } = await montarProjeto(browser);
  const codigo = `${projeto}-ARQ-EX-PL-F001`;

  await abrirExecutivo(page, acionarPeloTeclado);
  await expect(botao(page, "Editar subpasta")).toHaveCount(0);
  await expect(botao(page, "Acesso à pasta")).toHaveCount(0);
  for (const nome of ["Plantas", "Cortes"]) {
    await acionarPeloTeclado(page, botao(page, "Nova subpasta"));
    await expect(painel(page, "Nova subpasta").getByRole("heading", { name: "Nova subpasta" })).toBeFocused();
    await expect(page).toHaveURL(/painel=nova-subpasta/);
    await escreverPeloTeclado(page, painel(page, "Nova subpasta").getByLabel("Nome"), nome);
    await page.keyboard.press("Enter");
    await expect(painel(page, "Nova subpasta")).toHaveCount(0);
    await expect(botao(page, "Nova subpasta")).toBeFocused();
    await expect(subpasta(page, nome)).toBeVisible();
  }

  await acionarPeloTeclado(page, subpasta(page, "Plantas"));
  await caminhoAberto(page, "Arquitetura / Executivo / Plantas");
  const naSubpasta = page.url();
  await acionarPeloTeclado(page, page.getByRole("link", { name: "Enviar arquivos" }));
  await expect(page.getByText("entram na subpasta Plantas")).toBeVisible();
  const escolha = page.waitForEvent("filechooser");
  await acionarPeloTeclado(page, botao(page, "escolha no computador"));
  await (await escolha).setFiles(arquivo(`${codigo}-R00.pdf`));
  await expect(resumo(page)).toHaveText("1 pronto");
  await acionarPeloTeclado(page, enviarProntos(page));
  await expect(resumo(page)).toHaveText("1 enviado");
  await acionarPeloTeclado(page, page.getByRole("main").getByRole("link", { name: "Plantas" }));
  await expect(page).toHaveURL(naSubpasta);
  await expect(linhasDaLista(page)).toHaveCount(1);
  await expect(linhaDoDocumento(page, codigo)).toBeVisible();
  await page.reload();
  await expect(linhaDoDocumento(page, codigo)).toBeVisible();

  // Quem não organiza não recebe as ações, nem o nome de uma subpasta vazia ou de uma com o que ela não vê.
  const documentoId = await idDoDocumento(page, codigo);
  for (const pessoa of [leitor, instalador]) {
    await pessoa.goto(em("documentos"));
    await expect(pessoa.getByRole("heading", { name: "Documentos", level: 1 })).toBeVisible();
    for (const nome of ["Nova subpasta", "Editar subpasta", "Acesso à pasta", "Mover"]) await expect(botao(pessoa, nome)).toHaveCount(0);
    const naPasta = naSubpasta.slice(naSubpasta.indexOf("/p/"));
    for (const endereco of [em("documentos"), naPasta, `${naPasta}&painel=subpasta`, `${em("documentos")}?doc=${documentoId}&painel=mover`]) {
      for (const recebido of [await html(pessoa, endereco), await rsc(pessoa, endereco)]) {
        expect(recebido).toContain("Documentos");
        expect(recebido, endereco).not.toMatch(/Plantas|Cortes|pastaAberta|destinos|enderecoDeMover|Nova subpasta|Editar subpasta|Acesso à pasta|PL-F001/);
      }
    }
  }

  await acionarPeloTeclado(page, linhaDoDocumento(page, codigo).getByRole("link"));
  const doDocumento = page.getByRole("complementary").filter({ has: page.getByRole("tab", { includeHidden: true }) });
  await acionarPeloTeclado(page, doDocumento.getByRole("button", { name: "Mover", exact: true }));
  await expect(page).toHaveURL(/painel=mover/);
  await expect(page.getByRole("heading", { name: "Mover o documento" })).toBeFocused();
  await escolherPeloTeclado(page, page.getByLabel("Novo lugar"), "Cortes");
  await acionarPeloTeclado(page, doDocumento.getByRole("button", { name: "Mover", exact: true }));
  await expect(page.getByRole("heading", { name: "Movido para Cortes" })).toBeFocused();
  await expect(doDocumento.getByRole("status")).toContainText("Ninguém passou a ver nem deixou de ver.");
  await expect(doDocumento.getByRole("definition").filter({ hasText: "Cortes" })).toBeVisible();
  await expect(linhasDaLista(page).filter({ hasText: codigo })).toHaveCount(0);
  await acionarPeloTeclado(page, botao(page, "Entendi"));
  await expect(page.getByRole("heading", { name: "Movido para Cortes" })).toHaveCount(0);
  // A linha que abriu o inspetor não está mais nesta pasta: o foco fica no título da tela.
  await page.keyboard.press("Escape");
  await expect(doDocumento).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Documentos", level: 1 })).toBeFocused();

  await acionarPeloTeclado(page, pastas(page).getByRole("link", { name: /^Cortes/ }).first());
  await caminhoAberto(page, "Arquitetura / Executivo / Cortes");
  await expect(linhaDoDocumento(page, codigo)).toBeVisible();
});

test("só com o teclado, a subpasta é renomeada, movida e excluída; a ocupada diz por que não pode ser excluída (C71)", async ({
  browser,
}) => {
  test.slow();
  const { projetista: page, codigo: projeto } = await projetoComProjetista(browser);
  await page.setViewportSize(NO_COMPUTADOR);
  await abrirExecutivo(page, clicar);
  await criarSubpasta(page, "Plantas");
  await criarSubpasta(page, "Cortes");
  await subpasta(page, "Plantas").click();
  await caminhoAberto(page, "Arquitetura / Executivo / Plantas");

  await acionarPeloTeclado(page, botao(page, "Editar subpasta"));
  await escreverPeloTeclado(page, painel(page, "Plantas").getByLabel("Nome"), "cortes");
  await page.keyboard.press("Enter");
  await expect(painel(page, "Plantas").getByLabel("Nome")).toBeFocused();
  await expect(painel(page, "Plantas").getByRole("alert")).toBeVisible();
  await escreverPeloTeclado(page, painel(page, "Plantas").getByLabel("Nome"), "Plantas baixas");
  await page.keyboard.press("Enter");
  await caminhoAberto(page, "Arquitetura / Executivo / Plantas baixas");
  await expect(botao(page, "Editar subpasta")).toBeFocused();

  await acionarPeloTeclado(page, botao(page, "Editar subpasta"));
  const aberta = painel(page, "Plantas baixas");
  await expect(aberta.getByLabel("Novo lugar").getByRole("option")).toHaveText(["Escolha", "Cortes"]);
  await escolherPeloTeclado(page, aberta.getByLabel("Novo lugar"), "Cortes");
  await acionarPeloTeclado(page, aberta.getByRole("button", { name: "Mover", exact: true }));
  await expect(aberta.getByRole("heading", { name: "Movido para Cortes" })).toBeFocused();
  await caminhoAberto(page, "Arquitetura / Executivo / Cortes / Plantas baixas");
  await expect(aberta.getByLabel("Novo lugar").getByRole("option")).toHaveText(["Escolha", "Executivo, fora das subpastas"]);

  await acionarPeloTeclado(page, aberta.getByRole("button", { name: "Excluir subpasta" }));
  await expect(aberta.getByRole("heading", { name: "Excluir a subpasta Plantas baixas?" })).toBeFocused();
  await acionarPeloTeclado(page, aberta.getByRole("button", { name: "Excluir", exact: true }));
  await caminhoAberto(page, "Arquitetura / Executivo / Cortes");
  await expect(aberta).toHaveCount(0);
  await expect(subpasta(page, "Plantas baixas")).toHaveCount(0);

  await enviarNaAberta(page, `${projeto}-ARQ-EX-PL-F001`);
  await botao(page, "Editar subpasta").click();
  const excluir = painel(page, "Cortes").getByRole("button", { name: "Excluir subpasta" });
  await expect(excluir).toHaveAttribute("aria-disabled", "true");
  await expect(excluir).toHaveAccessibleDescription(/.+/);
});

test("só com o teclado, a coordenação libera o WIP a outra equipe e o tira; quem move sabe quem passou a ver (C72, C73)", async ({
  browser,
}) => {
  test.slow();
  const { projetista, coordenador, instalador, leitor, codigo: projeto, em } = await montarProjeto(browser);
  const [naPasta, solto] = [`${projeto}-ARQ-EX-PL-F001`, `${projeto}-ARQ-EX-PL-F002`];
  await abrirExecutivo(projetista, clicar);
  await criarSubpasta(projetista, "Plantas");
  await enviarNaAberta(projetista, solto);
  await subpasta(projetista, "Plantas").click();
  await caminhoAberto(projetista, "Arquitetura / Executivo / Plantas");
  await enviarNaAberta(projetista, naPasta);
  const documentoId = await idDoDocumento(projetista, naPasta);
  const semAcesso = async () => {
    for (const recebido of [await html(instalador, em("documentos")), await rsc(instalador, em("documentos"))]) {
      expect(recebido).not.toMatch(/PL-F00|Plantas/);
    }
    expect((await instalador.request.get(em(`documentos/${documentoId}`))).status()).toBe(404);
  };
  await semAcesso();

  const page = coordenador;
  await page.goto(em("documentos"));
  await abrirExecutivo(page, acionarPeloTeclado);
  await acionarPeloTeclado(page, subpasta(page, "Plantas"));
  await caminhoAberto(page, "Arquitetura / Executivo / Plantas");
  await acionarPeloTeclado(page, botao(page, "Acesso à pasta"));
  const acesso = painel(page, "Acesso à pasta");
  await expect(acesso.getByRole("heading")).toHaveText(["Acesso à pasta", "Pelo papel", "Quem recebeu acesso", "Liberar acesso"]);
  await expect(acesso.getByRole("region", { name: "Pelo papel" })).toContainText("WIP, Compartilhado, Publicado e Arquivado");
  await expect(acesso).toContainText("Ninguém recebeu acesso além do que o papel já dá.");
  await page.reload();
  await expect(acesso.getByRole("region", { name: "Pelo papel" })).toBeVisible();

  const liberar = acesso.getByRole("button", { name: "Liberar acesso" });
  await acionarPeloTeclado(page, liberar);
  await expect(acesso.getByRole("alert")).toHaveText("Escolha uma equipe ou uma pessoa.");
  await escolherPeloTeclado(page, acesso.getByLabel("Equipe ou pessoa"), "Instala");
  await acionarPeloTeclado(page, liberar);
  await expect(acesso.getByRole("alert")).toHaveText("Escolha WIP, Compartilhado ou os dois.");
  await irComTab(page, acesso.getByLabel("Em elaboração (WIP)"));
  await page.keyboard.press("Space");
  // Só o mês: o navegador entrega o campo vazio, e vazio quer dizer sem prazo.
  await irComTab(page, acesso.getByLabel("Até (opcional)"));
  await page.keyboard.type("01");
  await acionarPeloTeclado(page, liberar);
  await expect(acesso.getByRole("alert")).toHaveText("Complete a data ou apague-a para deixar sem prazo.");
  await expect(acesso.getByLabel("Até (opcional)")).toBeFocused();
  await expect(acesso.getByLabel("Em elaboração (WIP)")).toBeChecked();
  await page.keyboard.type("01152090");
  await acionarPeloTeclado(page, liberar);

  const recebidos = acesso.getByRole("region", { name: "Quem recebeu acesso" });
  await expect(recebidos.getByRole("listitem")).toContainText("Equipe Instalações");
  await expect(recebidos.getByRole("listitem")).toContainText("Vê também: WIP, até 15/01/2090");
  await expect(recebidos.getByRole("heading")).toBeFocused();
  await expect(acesso.getByLabel("Em elaboração (WIP)")).not.toBeChecked();

  await instalador.goto(em("documentos"));
  await expect(linhasDaLista(instalador)).toHaveCount(1);
  await expect(linhaDoDocumento(instalador, naPasta)).toContainText("WIP");
  await expect(botao(instalador, "Mover")).toHaveCount(0);
  await instalador.goto(em(`documentos/${documentoId}`));
  await expect(instalador.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(instalador.getByRole("main")).toContainText(naPasta);
  await expect(instalador.getByRole("link", { name: "Mover" })).toHaveCount(0);
  await expect(instalador.getByRole("button", { name: "Mais ações" })).toHaveCount(0);
  expect(await html(leitor, em("documentos"))).not.toMatch(/PL-F00|Plantas/);

  // Pela página do documento, que leva ao formulário na pasta em que ele está.
  const soltoId = await (async () => {
    await projetista.goto(em("documentos"));
    return idDoDocumento(projetista, solto);
  })();
  await projetista.goto(em(`documentos/${soltoId}`));
  await acionarPeloTeclado(projetista, projetista.getByRole("button", { name: "Mais ações" }));
  await expect(projetista.getByRole("menuitem", { name: "Mover" })).toBeFocused();
  await projetista.keyboard.press("Enter");
  await escolherPeloTeclado(projetista, projetista.getByLabel("Novo lugar"), "Plantas");
  await acionarPeloTeclado(projetista, projetista.getByRole("complementary").getByRole("button", { name: "Mover", exact: true }));
  await expect(projetista.getByRole("heading", { name: "Movido para Plantas" })).toBeFocused();
  const aviso = projetista.getByRole("complementary").getByRole("status");
  await expect(aviso).toContainText("Passam a ver");
  await expect(aviso.getByRole("listitem")).toHaveText(["Ivo Instalador (Instalações): WIP"]);
  await expect(aviso).not.toContainText("Deixam de ver");
  await instalador.goto(em("documentos"));
  await expect(linhasDaLista(instalador)).toHaveCount(2);

  await acionarPeloTeclado(page, recebidos.getByRole("button", { name: /^Remover o acesso de Equipe Instalações/ }));
  await expect(recebidos.getByRole("heading", { name: "Remover o acesso de Equipe Instalações?" })).toBeFocused();
  await acionarPeloTeclado(page, recebidos.getByRole("button", { name: "Remover acesso", exact: true }));
  await expect(recebidos).toContainText("Ninguém recebeu acesso");
  await expect(recebidos.getByRole("heading")).toBeFocused();
  await semAcesso();
  await page.keyboard.press("Escape");
  await expect(acesso).toHaveCount(0);
});

test("a liberada em um nível acima diz de onde vem, e o aviso de quem mudou espera ser dispensado (C72, C73)", async ({ browser }) => {
  test.slow();
  const { projetista, coordenador: page, codigo: projeto, em } = await montarProjeto(browser);
  const codigo = `${projeto}-ARQ-EX-PL-F001`;
  await abrirExecutivo(projetista, clicar);
  await criarSubpasta(projetista, "Plantas");
  await subpasta(projetista, "Plantas").click();
  await caminhoAberto(projetista, "Arquitetura / Executivo / Plantas");
  await enviarNaAberta(projetista, codigo);

  await page.goto(em("documentos"));
  await abrirExecutivo(page, clicar);
  await subpasta(page, "Plantas").click();
  await caminhoAberto(page, "Arquitetura / Executivo / Plantas");
  const liberarPara = async (pessoa: string) => {
    await botao(page, "Acesso à pasta").click();
    const acesso = painel(page, "Acesso à pasta");
    await acesso.getByLabel("Equipe ou pessoa").selectOption({ label: pessoa });
    await acesso.getByLabel("Em elaboração (WIP)").check();
    await acesso.getByRole("button", { name: "Liberar acesso" }).click();
    await expect(acesso.getByRole("listitem").first()).toContainText("sem prazo");
  };
  await liberarPara("Lia Leitora · Leitor");
  await pastas(page).getByRole("link", { name: /^Executivo/ }).first().click();
  await caminhoAberto(page, "Arquitetura / Executivo");
  await expect(painel(page, "Acesso à pasta")).toHaveCount(0);
  await liberarPara("Instalações");

  await subpasta(page, "Plantas").click();
  await caminhoAberto(page, "Arquitetura / Executivo / Plantas");
  await botao(page, "Acesso à pasta").click();
  const itens = painel(page, "Acesso à pasta").getByRole("listitem");
  await expect(itens).toHaveCount(2);
  await expect(itens.nth(0)).toContainText("Lia Leitora");
  await expect(itens.nth(0)).not.toContainText("Vem de cima");
  await expect(itens.nth(1)).toContainText("Vem de cima: liberado para a fase Executivo");
  // Sobra espaço para o título da pergunta, mas não para os botões.
  await page.setViewportSize({ width: 1280, height: 1000 });
  const pessoa = (await itens.nth(1).boundingBox())!;
  await page.setViewportSize({ width: 1280, height: Math.round(pessoa.y + pessoa.height) + 110 });
  await itens.nth(1).getByRole("button", { name: /^Remover/ }).click();
  // No fim do painel, a pergunta inteira vem para a vista, e não só o título dela.
  await expect(itens.nth(1).getByRole("button", { name: "Voltar" })).toBeInViewport({ ratio: 1 });
  await expect(itens.nth(1)).toContainText("Ele foi liberado para a fase Executivo, e deixa de valer lá também");
  await itens.nth(1).getByRole("button", { name: "Voltar" }).click();

  // Para fora de Plantas, só a Lia perde: a equipe vê a fase inteira.
  await linhaDoDocumento(page, codigo).getByRole("link").click();
  await botao(page, "Mover").click();
  await page.getByLabel("Novo lugar").selectOption({ label: "Executivo, fora das subpastas" });
  await botao(page, "Mover").click();
  const aviso = page.getByRole("complementary").getByRole("status");
  await expect(aviso).toContainText("Deixam de ver");
  await expect(aviso.getByRole("listitem")).toHaveText(["Lia Leitora: WIP"]);
  await expect(aviso).not.toContainText("Passam a ver");
  await page.waitForTimeout(6_000);
  await expect(aviso).toBeVisible();
  await botao(page, "Entendi").click();
  await expect(aviso).not.toContainText("Deixam de ver");
});

test("quem fecha o painel antes da resposta também fica sabendo quem passou a ver (C73)", async ({ browser }) => {
  test.slow();
  const { projetista: page, coordenador, codigo: projeto } = await montarProjeto(browser);
  const codigo = `${projeto}-ARQ-EX-PL-F001`;
  await abrirExecutivo(page, clicar);
  await criarSubpasta(page, "Plantas");
  await enviarNaAberta(page, codigo);
  const naFase = page.url();
  await subpasta(page, "Plantas").click();
  await caminhoAberto(page, "Arquitetura / Executivo / Plantas");
  await coordenador.goto(page.url());
  await botao(coordenador, "Acesso à pasta").click();
  const acesso = painel(coordenador, "Acesso à pasta");
  await acesso.getByLabel("Equipe ou pessoa").selectOption({ label: "Instalações" });
  await acesso.getByLabel("Em elaboração (WIP)").check();
  await acesso.getByRole("button", { name: "Liberar acesso" }).click();
  await expect(acesso.getByRole("listitem")).toContainText("Equipe Instalações");

  await page.goto(naFase);
  await linhaDoDocumento(page, codigo).getByRole("link").click();
  await botao(page, "Mover").click();
  await page.getByLabel("Novo lugar").selectOption({ label: "Plantas" });
  const { promise: podeResponder, resolve: responder } = Promise.withResolvers<void>();
  await page.route(/\/documentos/, async (rota) => {
    if (rota.request().method() !== "POST") return rota.continue();
    const resposta = await rota.fetch();
    await podeResponder;
    await rota.fulfill({ response: resposta });
  });
  const pedido = page.waitForRequest((requisicao) => requisicao.method() === "POST");
  await botao(page, "Mover").click();
  await pedido;
  await page.getByRole("complementary").getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Mover o documento" })).toHaveCount(0);
  responder();

  const aviso = page.getByRole("listitem").filter({ hasText: "Movido para Plantas" });
  await expect(aviso).toContainText("Passam a ver: Ivo Instalador (Instalações): WIP.");
  await aviso.getByRole("button", { name: "Fechar o aviso" }).click();
  await expect(aviso).toHaveCount(0);
});

test("em 360 px, criar, mover e liberar acesso cabem na tela, com folga de toque, e o foco volta (C71, C72)", async ({ browser }) => {
  test.slow();
  const { projetista: page, coordenador, codigo: projeto } = await projetoComProjetista(browser);
  await page.setViewportSize(NO_COMPUTADOR);
  await abrirExecutivo(page, clicar);
  await enviarNaAberta(page, `${projeto}-ARQ-EX-PL-F001`);
  const conferir = async (onde: Page, nome: string) => {
    expect(await sobraNaLargura(onde), nome).toBe(0);
    const dialogo = onde.getByRole("dialog");
    const alvos = (await dialogo.count()) > 0 ? dialogo : onde.getByRole("main");
    for (const controle of await alvos.locator("button:visible, select:visible, input:visible:not([type=checkbox]), label:has(input[type=checkbox])").all()) {
      const menorLado = async () => {
        const { width, height } = (await controle.boundingBox())!;
        return Math.min(width, height);
      };
      // Logo depois de estreitar a janela, a altura ainda está em transição.
      await expect.poll(menorLado, `${nome}: ${await controle.innerText()}`).toBeGreaterThanOrEqual(44);
    }
  };

  await page.setViewportSize({ width: 360, height: 640 });
  await conferir(page, "fase");
  await botao(page, "Nova subpasta").click();
  await conferir(page, "nova subpasta");
  await painel(page, "Nova subpasta").getByLabel("Nome").fill("Plantas");
  await botao(page, "Criar subpasta").click();
  await expect(painel(page, "Nova subpasta")).toHaveCount(0);
  await expect(botao(page, "Nova subpasta")).toBeFocused();
  await subpasta(page, "Plantas").click();
  await caminhoAberto(page, "Arquitetura / Executivo / Plantas");
  const endereco = page.url();
  await botao(page, "Editar subpasta").click();
  await conferir(page, "editar subpasta");
  await botao(page, "Excluir subpasta").click();
  await conferir(page, "excluir subpasta");
  await painel(page, "Plantas").getByRole("button", { name: "Voltar" }).click();
  await botao(page, "Fechar").click();
  await expect(botao(page, "Editar subpasta")).toBeFocused();
  await expect(page).toHaveURL(endereco);

  await page.goBack();
  await page.goBack();
  await page.goBack();
  await caminhoAberto(page, "Arquitetura / Executivo");
  await linhaDoDocumento(page, `${projeto}-ARQ-EX-PL-F001`).getByRole("link").click();
  const doDocumento = page.getByRole("dialog");
  await doDocumento.getByRole("button", { name: "Mover", exact: true }).click();
  await page.getByLabel("Novo lugar").selectOption({ label: "Plantas" });
  await conferir(page, "mover documento");
  await doDocumento.getByRole("button", { name: "Mover", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Movido para Plantas" })).toBeFocused();
  await conferir(page, "aviso");
  await botao(page, "Fechar").click();
  await expect(page.getByRole("heading", { name: "Documentos", level: 1 })).toBeFocused();

  await coordenador.setViewportSize({ width: 360, height: 640 });
  await coordenador.goto(endereco);
  await botao(coordenador, "Acesso à pasta").click();
  await expect(coordenador.getByRole("region", { name: "Pelo papel" })).toBeVisible();
  await conferir(coordenador, "acesso à pasta");
  await coordenador.getByLabel("Equipe ou pessoa").selectOption({ label: "Projetos" });
  await coordenador.getByLabel("Compartilhado", { exact: true }).check();
  await coordenador.getByRole("dialog").getByRole("button", { name: "Liberar acesso" }).click();
  await coordenador.getByRole("button", { name: /^Remover o acesso de Equipe Projetos/ }).click();
  await conferir(coordenador, "remover acesso");
});
