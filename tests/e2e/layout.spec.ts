import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { abrirItem, botao, conferirPedidos, enviarEPedir, mesa } from "./apoio/aprovacoes";
import { linhaDoDocumento, lista } from "./apoio/documentos";
import { abrirEnvio, arquivo, enviarProntos, escolher, PENDENTES, resumo, situacao, tabela } from "./apoio/envio";
import { abrirDaLista, entrarComo, itensDoMenu, PROJETO_SEMEADO, projetoComProjetista } from "./apoio/projeto";
import { mandar } from "./apoio/revisoes";
import { sobraNaLargura } from "./apoio/tela";

const ABERTO = 240;
const FECHADO = 64;

const menu = (page: Page) => page.getByRole("navigation", { name: "Navegação do projeto" });
const sanduiche = (page: Page) => page.getByRole("button", { name: /^(Abrir|Fechar) menu$/ });
const larguraDoMenu = async (page: Page) => (await menu(page).boundingBox())!.width;
const inicioDoConteudo = async (page: Page) => (await page.getByRole("main").boundingBox())!.x;

const inicio = async (elemento: Locator) => (await elemento.boundingBox())!.x;

async function abrirProjetoSemeado(page: Page, largura: number) {
  await page.setViewportSize({ width: largura, height: 800 });
  await entrarComo(page, "Coordenador");
  return abrirDaLista(page, PROJETO_SEMEADO);
}

for (const largura of [1280, 1440, 1920]) {
  test(`em ${largura} px, formulários ficam no centro e tabelas usam a largura toda`, async ({ page }) => {
    const id = await abrirProjetoSemeado(page, largura);
    const configuracoes = `/p/${id}/configuracoes`;

    for (const [endereco, maxima] of [
      ["/perfil", 640],
      [`${configuracoes}/projeto`, 640],
      [`${configuracoes}/nomenclatura`, 1200],
      [`${configuracoes}/pastas`, 1200],
    ] as const) {
      await page.goto(endereco);
      const coluna = (await page.locator("[data-slot=coluna-central]").boundingBox())!;
      const area = await page
        .locator("[data-slot=coluna-central]")
        .evaluate(({ parentElement }) => ({
          x: parentElement!.getBoundingClientRect().left,
          largura: parentElement!.clientWidth,
        }));
      const esquerda = coluna.x - area.x;
      const direita = area.largura - esquerda - coluna.width;
      expect(Math.abs(esquerda - direita), endereco).toBeLessThanOrEqual(1);
      expect(esquerda, endereco).toBeGreaterThanOrEqual(24);
      expect(coluna.width, endereco).toBeLessThanOrEqual(maxima);
      expect(await sobraNaLargura(page), endereco).toBe(0);
    }

    for (const aba of ["disciplinas", "equipes", "membros"]) {
      await page.goto(`${configuracoes}/${aba}`);
      const tabela = page.getByRole("table");
      await expect(tabela.getByRole("columnheader").first()).toBeVisible();
      const area = await tabela.evaluate(({ parentElement }) => parentElement!.clientWidth);
      expect((await tabela.boundingBox())!.width, aba).toBeCloseTo(area, 0);

      const conteudo = (await page.getByRole("main").boundingBox())!;
      const margem = conteudo.x + 24;
      const navegacao = page.getByRole("navigation", { name: "Configurações" });
      expect(await inicio(page.getByRole("heading", { name: "Configurações" })), aba).toBe(margem);
      expect(await inicio(navegacao), aba).toBe(margem);
      expect(await inicio(tabela), aba).toBe(margem);
      expect(margem + area, aba).toBeCloseTo(conteudo.x + conteudo.width - 24, 0);
      expect(await sobraNaLargura(page), aba).toBe(0);
    }
  });
}

test("em tela ampla, o menu aberto empurra o conteúdo e continua assim ao navegar e recarregar", async ({ page }) => {
  await abrirProjetoSemeado(page, 1440);
  await expect(sanduiche(page)).toHaveAttribute("aria-expanded", "false");
  expect(await larguraDoMenu(page)).toBe(FECHADO);
  const icone = menu(page).locator("svg").first();
  const antes = (await icone.boundingBox())!;

  await sanduiche(page).click();
  await expect(sanduiche(page)).toHaveAccessibleName("Fechar menu");
  await expect(sanduiche(page)).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => larguraDoMenu(page)).toBe(ABERTO);
  await expect.poll(() => inicioDoConteudo(page)).toBe(ABERTO);
  expect(await icone.boundingBox()).toEqual(antes);
  for (const item of await itensDoMenu(page).all()) {
    expect((await item.locator("span").boundingBox())!.width).toBeGreaterThan(40);
  }

  await itensDoMenu(page).filter({ hasText: "Configurações" }).click();
  await expect(page).toHaveURL(/\/configuracoes\/projeto$/);
  expect(await larguraDoMenu(page)).toBe(ABERTO);

  // Sem JavaScript no meio: o servidor já desenha o menu aberto.
  const html = await (await page.request.get(page.url())).text();
  expect(html).toContain('aria-expanded="true"');
  await page.reload();
  expect(await larguraDoMenu(page)).toBe(ABERTO);

  await sanduiche(page).click();
  await expect.poll(() => larguraDoMenu(page)).toBe(FECHADO);
  await page.reload();
  expect(await larguraDoMenu(page)).toBe(FECHADO);
});

test("em tela média, o menu cobre o conteúdo e fecha com clique fora ou ao escolher um item", async ({ page }) => {
  await abrirProjetoSemeado(page, 1024);
  await sanduiche(page).click();
  await expect.poll(() => larguraDoMenu(page)).toBe(ABERTO);
  expect(await inicioDoConteudo(page)).toBe(FECHADO);
  expect(await sobraNaLargura(page)).toBe(0);

  await page.getByRole("main").click({ position: { x: 600, y: 400 } });
  await expect.poll(() => larguraDoMenu(page)).toBe(FECHADO);

  await sanduiche(page).click();
  await expect.poll(() => larguraDoMenu(page)).toBe(ABERTO);
  await sanduiche(page).click();
  await expect.poll(() => larguraDoMenu(page)).toBe(FECHADO);

  await sanduiche(page).click();
  await itensDoMenu(page).filter({ hasText: "Configurações" }).click();
  await expect(page).toHaveURL(/\/configuracoes\/projeto$/);
  await expect.poll(() => larguraDoMenu(page)).toBe(FECHADO);
});

test("a escolha feita em tela ampla não abre o menu em tela média", async ({ page }) => {
  await abrirProjetoSemeado(page, 1440);
  await sanduiche(page).click();
  await expect.poll(() => larguraDoMenu(page)).toBe(ABERTO);
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.reload();
  expect(await larguraDoMenu(page)).toBe(FECHADO);
  await expect(sanduiche(page)).toHaveAttribute("aria-expanded", "false");
});

test("o menu abre e fecha só com o teclado", async ({ page }) => {
  await abrirProjetoSemeado(page, 1024);
  await sanduiche(page).focus();
  await page.keyboard.press("Enter");
  await expect(itensDoMenu(page).first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(sanduiche(page)).toBeFocused();
  await expect.poll(() => larguraDoMenu(page)).toBe(FECHADO);

  // Sair do menu com Tab o fecha: aberto, ele esconderia o que recebe o foco.
  await page.keyboard.press("Enter");
  await expect(itensDoMenu(page).first()).toBeFocused();
  for (let passo = 0; passo < (await itensDoMenu(page).count()); passo += 1) await page.keyboard.press("Tab");
  await expect.poll(() => larguraDoMenu(page)).toBe(FECHADO);
});

test("em 360 px não há sanduíche, e a barra inferior mostra os nomes", async ({ page }) => {
  await abrirProjetoSemeado(page, 360);
  await expect(sanduiche(page)).toHaveCount(0);
  for (const item of await itensDoMenu(page).all()) await expect(item.locator("span")).toBeInViewport();
});

test("o botão de enviar tem a largura do texto no computador e a da tela no celular", async ({ page }) => {
  const id = await abrirProjetoSemeado(page, 1440);
  await page.goto(`/p/${id}/configuracoes/projeto`);
  const salvar = page.getByRole("button", { name: "Salvar" });
  const nome = page.getByLabel("Nome");
  expect((await salvar.boundingBox())!.width).toBeLessThan(160);
  expect((await salvar.boundingBox())!.x).toBe((await nome.boundingBox())!.x);
  await page.setViewportSize({ width: 360, height: 640 });
  expect((await salvar.boundingBox())!.width).toBe((await nome.boundingBox())!.width);
});

test("em formulários longos, salvar fica à vista e não esconde o campo em foco", async ({ page }) => {
  const id = await abrirProjetoSemeado(page, 1280);
  await page.setViewportSize({ width: 1280, height: 600 });
  for (const [aba, rotulo] of [
    ["nomenclatura", "Salvar padrão"],
    ["pastas", "Salvar pastas"],
  ] as const) {
    await page.goto(`/p/${id}/configuracoes/${aba}`);
    const salvar = page.getByRole("button", { name: rotulo });
    await expect(salvar).toBeInViewport({ ratio: 1 });
    // A barra passa dos cartões dos dois lados: senão, a sombra deles apareceria ao lado dela.
    const [barra, formulario] = [await salvar.locator("..").boundingBox(), await salvar.locator("xpath=ancestor::form").boundingBox()];
    expect(formulario!.x - barra!.x, aba).toBeGreaterThanOrEqual(3);
    expect(barra!.x + barra!.width - formulario!.x - formulario!.width, aba).toBeGreaterThanOrEqual(3);
    const controles = page.locator("form").filter({ has: salvar }).locator("input:visible, select:visible");
    const total = await controles.count();
    for (let indice = 0; indice < total; indice += 1) {
      await controles.nth(indice).focus();
      const fim = await controles.nth(indice).evaluate((alvo) => alvo.getBoundingClientRect().bottom);
      expect(fim, `${aba}, controle ${indice}`).toBeLessThanOrEqual((await salvar.boundingBox())!.y);
    }
  }
});

test("a grade de Pastas tem linhas iguais, de 44 px, sem quebrar nomes", async ({ page }) => {
  const id = await abrirProjetoSemeado(page, 1024);
  for (const largura of [1024, 1280, 1440]) {
    await page.setViewportSize({ width: largura, height: 800 });
    await page.goto(`/p/${id}/configuracoes/pastas`);
    const grade = page.getByRole("group", { name: "Fases de cada disciplina" }).getByRole("table");
    const alturas = await grade
      .locator("tbody tr")
      .evaluateAll((linhas) => linhas.map((linha) => Math.round(linha.getBoundingClientRect().height)));
    expect(new Set(alturas), `${largura} px`).toEqual(new Set([44]));
    expect(await grade.evaluate(({ parentElement: caixa }) => caixa!.scrollWidth - caixa!.clientWidth)).toBe(0);
  }
});

test("em 360 px, a aba atual de Configurações aparece inteira", async ({ page }) => {
  const id = await abrirProjetoSemeado(page, 360);
  for (const aba of ["projeto", "permissoes", "nomenclatura", "pastas"]) {
    await page.goto(`/p/${id}/configuracoes/${aba}`);
    const atual = page.getByRole("navigation", { name: "Configurações" }).locator("[aria-current=page]");
    await expect(atual, aba).toBeInViewport({ ratio: 1 });
  }
});

test("ao estreitar a janela, a aba atual continua à vista", async ({ page }) => {
  const id = await abrirProjetoSemeado(page, 1280);
  await page.goto(`/p/${id}/configuracoes/pastas`);
  const atual = page.getByRole("navigation", { name: "Configurações" }).locator("[aria-current=page]");
  await expect(atual).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 360, height: 640 });
  await expect(atual).toBeInViewport({ ratio: 1 });
});

test("em Enviar, a situação não cobre nenhum campo a corrigir e diz quais são", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await entrarComo(page, "Projetista · Arquitetura");
  await abrirDaLista(page, PROJETO_SEMEADO);
  await abrirEnvio(page);
  await escolher(page, arquivo("planta final.pdf"), arquivo("RIA-ARQ-EX-PL-F001-R07.pdf"));
  await expect(resumo(page)).toHaveText("2 com problema");
  await expect(enviarProntos(page)).toHaveCount(0);
  await expect(tabela(page).getByRole("row").nth(2).getByRole("cell").nth(-2)).toHaveText("Situação: CorrigirRevisão");

  for (const largura of [1440, 1280]) {
    await page.setViewportSize({ width: largura, height: 900 });
    const situacao = await inicio(tabela(page).getByRole("columnheader", { name: "Situação" }));
    const campos = tabela(page).locator("[aria-invalid=true]");
    await expect(campos).toHaveCount(7);
    for (const campo of await campos.all()) {
      const { x, width } = (await campo.boundingBox())!;
      expect(x + width, `${largura} px, ${await campo.getAttribute("aria-label")}`).toBeLessThanOrEqual(situacao);
    }
  }
  const caixa = tabela(page).locator("..");
  // Com o Título escondido atrás da situação, a borda dela diz que há mais; no fim da rolagem, some.
  const borda = () =>
    tabela(page)
      .getByRole("columnheader", { name: "Situação" })
      .evaluate((coluna) => Number(getComputedStyle(coluna, "::after").opacity));
  await expect.poll(borda).toBe(1);
  await caixa.evaluate((elemento) => elemento.scrollTo({ left: elemento.scrollWidth }));
  await expect.poll(borda).toBe(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(borda).toBe(0);
  expect(await caixa.evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth)).toBe(0);
});

/** As sombras à vista das colunas fixas: onde começam e quanto passam do respiro da própria célula. */
const sombrasDasFixas = (page: Page) =>
  tabela(page).evaluate((elemento) =>
    [...elemento.querySelectorAll("th, td")].flatMap((celula) => {
      const { right, paddingLeft } = getComputedStyle(celula);
      if (right === "auto") return [];
      return ["::before", "::after"].flatMap((parte) => {
        const { content, opacity, left, width } = getComputedStyle(celula, parte);
        if (content === "none" || Number(opacity) === 0) return [];
        return [{ inicio: parseFloat(left), sobreOTexto: Math.max(0, parseFloat(left) + parseFloat(width) - parseFloat(paddingLeft)) }];
      });
    }),
  );

test("em Enviar, a sombra da situação só existe com coluna escondida, e nunca sobre o que está à vista", async ({ browser }) => {
  const { projetista: page, codigo, em } = await projetoComProjetista(browser);
  await mandar(page, em("enviar"), [arquivo(`${codigo}-ARQ-EX-PL-F001-R00.pdf`)]);
  await page.goto(em("enviar"));
  await escolher(page, arquivo(`${codigo}-ARQ-EX-PL-F001-R01.pdf`));
  await expect(page.getByText(/lerá este texto/)).toBeVisible();
  const caixa = tabela(page).locator("..");
  const escondido = () => caixa.evaluate(({ scrollWidth, clientWidth, scrollLeft }) => Math.round(scrollWidth - clientWidth - scrollLeft));
  // Com o seletor de revisão, a tabela só passa da tela em 1024 px.
  for (const largura of [1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width: largura, height: 900 });
    await caixa.evaluate((elemento) => elemento.scrollTo({ left: 0 }));
    await (largura === 1024 ? expect.poll(escondido).toBeGreaterThan(0) : expect.poll(escondido, `${largura} px`).toBe(0));
    // Uma no cabeçalho e uma na linha, dentro da própria coluna.
    const esperadas = largura === 1024 ? Array(2).fill({ inicio: 0, sobreOTexto: 0 }) : [];
    await expect.soft.poll(() => sombrasDasFixas(page), `${largura} px`).toEqual(esperadas);
    await caixa.evaluate((elemento) => elemento.scrollTo({ left: elemento.scrollWidth }));
    await expect.soft.poll(() => sombrasDasFixas(page), `${largura} px, no fim da rolagem`).toEqual([]);
  }
});

test("em Documentos, a data fica em uma linha e a última coluna guarda a margem do cartão", async ({ page }) => {
  await abrirProjetoSemeado(page, 1280);
  const documentos = page.getByRole("table", { name: "Documentos" });
  const primeira = documentos.getByRole("row").nth(1);
  for (const largura of [1024, 1280, 1366, 1440, 1536, 1920]) {
    await page.setViewportSize({ width: largura, height: 900 });
    const data = primeira.getByRole("cell").last().locator("span").first();
    expect((await data.boundingBox())!.height, `${largura} px`).toBeLessThan(30);
    expect(await documentos.locator("..").evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth), `${largura} px`).toBe(0);
  }
  await primeira.getByRole("link").click();
  await expect(page.getByRole("complementary").getByRole("link", { name: "Abrir", exact: true })).toBeVisible();
  for (const largura of [1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width: largura, height: 900 });
    const margem = await primeira
      .locator("td:visible")
      .last()
      .evaluate((celula) => getComputedStyle(celula).paddingRight);
    expect(margem, `${largura} px`).toBe("16px");
  }
});

test("com o painel aberto, o código que cabe na coluna aparece inteiro", async ({ page }) => {
  await abrirProjetoSemeado(page, 1440);
  const documentos = page.getByRole("table", { name: "Documentos" });
  const link = documentos.getByRole("row").nth(1).getByRole("link");
  await link.click();
  await expect(page.getByRole("complementary").getByRole("link", { name: "Abrir", exact: true })).toBeVisible();
  // O tamanho dos códigos do projeto muda com a nomenclatura; 21 caracteres é o de "RIACHO-ARQ-EX-PL-F001".
  await link.locator("bdi").evaluate((codigo) => (codigo.textContent = "RIACHO-ARQ-EX-PL-F001"));
  for (const largura of [1280, 1440, 1920]) {
    await page.setViewportSize({ width: largura, height: 900 });
    const escondido = await link.locator("span[dir=rtl]").evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth);
    expect(escondido, `${largura} px`).toBe(0);
    expect(await documentos.locator("..").evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth), `${largura} px`).toBe(0);
  }
});

test("com as ações da pasta e o painel de acesso aberto, Documentos cabe em todas as larguras, e o formulário no painel", async ({
  page,
}) => {
  await abrirProjetoSemeado(page, 1920);
  const arvore = page.getByRole("navigation", { name: "Pastas" }).filter({ visible: true });
  await arvore.getByRole("link", { name: /^Arquitetura/ }).first().click();
  await expect(page).toHaveURL(/disciplina=/);
  await arvore.getByRole("link", { name: /^Executivo/ }).first().click();
  await expect(page).toHaveURL(/fase=EXECUTIVO$/);
  await page.getByRole("button", { name: "Acesso à pasta" }).click();
  const formulario = page.locator("form").filter({ has: page.getByRole("button", { name: "Liberar acesso" }) });
  await expect(formulario).toBeVisible();
  const documentos = page.getByRole("table", { name: "Documentos" });
  for (const largura of [1920, 1440, 1280, 1024, 768, 360]) {
    await page.setViewportSize({ width: largura, height: 800 });
    const painel = page.getByRole(largura < 1024 ? "dialog" : "complementary", { name: "Acesso à pasta" });
    await expect(painel).toBeVisible();
    expect(await sobraNaLargura(page), `${largura} px`).toBe(0);
    const sobra = await painel.evaluate((alvo) =>
      Math.max(...[alvo, ...alvo.querySelectorAll("div, form, section, ul, dl")].map((parte) => parte.scrollWidth - parte.clientWidth)),
    );
    expect(sobra, `${largura} px`).toBeLessThanOrEqual(0);
    if (largura >= 1024) {
      expect(await documentos.locator("..").evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth), `${largura} px`).toBe(0);
    }
  }
});

test("em 360 px, as ações de Documentos começam junto do título, também com o botão de enviar", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await entrarComo(page, "Projetista · Arquitetura");
  await abrirDaLista(page, PROJETO_SEMEADO);
  const margem = await inicio(page.getByRole("heading", { name: "Documentos", level: 1 }));
  expect(await inicio(page.getByRole("button", { name: "Pastas", exact: true }))).toBe(margem);
  const fimDeEnviar = async () => {
    const { x, width } = (await page.getByRole("link", { name: "Enviar arquivos" }).boundingBox())!;
    return x + width;
  };
  expect(await fimDeEnviar()).toBe(360 - margem);

  // A mesma fonte sai mais larga em outros sistemas, e as ações podem precisar de duas linhas.
  await page.addStyleTag({ content: "main * { letter-spacing: 1px !important; transition: none !important }" });
  expect(await inicio(page.getByRole("button", { name: "Pastas", exact: true }))).toBe(margem);
  expect(await fimDeEnviar()).toBe(360 - margem);
});

test("em 360 px, abrir a ordem ou um filtro não tira os botões do lugar", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  for (const [tela, nomes] of [
    ["aprovacoes", ["Disciplina: Todas as disciplinas"]],
    ["documentos", [/^Filtrar por pedido/, /^Ordenar/]],
  ] as const) {
    await page.goto(`/p/${id}/${tela}`);
    for (const nome of nomes) {
      // Com o menu aberto, o resto da página sai da árvore de acessibilidade.
      const gatilho = page.getByRole("button", { name: nome, includeHidden: true });
      const fechado = await gatilho.boundingBox();
      await gatilho.click();
      await expect(page.getByRole("menu")).toBeVisible();
      expect.soft(await gatilho.boundingBox(), `${tela}, ${nome}`).toEqual(fechado);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
    }
  }
});

test("o resultado do teste de nome cabe na tela, com rolagem própria, sem rolar o formulário", async ({ page }) => {
  const id = await abrirProjetoSemeado(page, 1280);
  await page.goto(`/p/${id}/configuracoes/nomenclatura`);
  const testar = (await page.getByRole("button", { name: "Testar nome" }).boundingBox())!;
  const cartao = (await page.getByRole("complementary", { name: "Exemplo e teste" }).boundingBox())!;
  expect(cartao.y + cartao.height - testar.y - testar.height).toBeLessThanOrEqual(21);
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.getByLabel("Nome do arquivo").fill("RIA-ARQ-LG-XX-F1-R00.pdf");
  await page.getByRole("button", { name: "Testar nome" }).click();
  const ultimo = page.getByRole("list", { name: "Resultado de cada campo" }).getByRole("listitem").last();
  await expect(ultimo).toBeAttached();
  const lateral = page.getByRole("complementary", { name: "Exemplo e teste" });
  const caixa = (await lateral.boundingBox())!;
  expect(caixa.y + caixa.height).toBeLessThanOrEqual(600);
  await lateral.hover();
  await page.mouse.wheel(0, 2000);
  await expect(ultimo).toBeInViewport({ ratio: 1 });
  expect((await lateral.boundingBox())!.y).toBe(caixa.y);
});

/** A F001 com a R01 pendente sobre a R00 compartilhada, e a F002 com a R00 pendente. */
async function projetoComPendentes(browser: Browser) {
  const projeto = await projetoComProjetista(browser);
  const { projetista, coordenador, codigo, em } = projeto;
  const f = (folha: string) => `${codigo}-ARQ-EX-PL-${folha}`;
  await enviarEPedir(projetista, em("enviar"), [`${f("F001")}-R00.pdf`]);
  await coordenador.setViewportSize({ width: 1440, height: 900 });
  await coordenador.goto(em("aprovacoes"));
  await abrirItem(coordenador, f("F001"));
  await botao(mesa(coordenador, "Planta F001, R00"), "Aprovar").click();
  await conferirPedidos(coordenador, 0);
  // Uma arquivada, para o histórico oferecer retomá-la.
  await mandar(projetista, em("enviar"), [arquivo(`${f("F002")}-R00.pdf`)]);
  await enviarEPedir(projetista, em("enviar"), [`${f("F001")}-R01.pdf`]);
  await enviarEPedir(projetista, em("enviar"), [`${f("F002")}-R01.pdf`]);
  return { ...projeto, f };
}

const UMA_LINHA = 26;
const altura = async (alvo: Locator) => (await alvo.boundingBox())!.height;
const sobraNaTabela = (page: Page) =>
  lista(page).locator("..").evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth);

test("com pedido pendente, a tabela de Documentos cabe com o inspetor aberto, o selo tem uma linha só, e o relógio fica junto do que diz", async ({ browser }) => {
  test.slow();
  const { projetista: page, em, f } = await projetoComPendentes(browser);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(em("documentos"));
  await linhaDoDocumento(page, f("F002")).getByRole("link").click();
  const painel = page.getByRole("complementary", { name: "Planta F002" });
  await expect(painel.getByRole("tab", { name: "Detalhes" })).toBeVisible();
  const doProprio = linhaDoDocumento(page, f("F002")).locator("span[dir=rtl]");
  expect(await doProprio.evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth)).toBe(0);
  // O tamanho dos códigos muda com a nomenclatura do projeto.
  await lista(page).locator("bdi[dir=ltr]").evaluateAll((codigos) => {
    for (const [indice, codigo] of codigos.entries()) codigo.textContent = `RESIDENCIAL-ARQ-EX-PL-F00${indice + 1}`;
  });
  for (const largura of [1024, 1100, 1280, 1440, 1920]) {
    await page.setViewportSize({ width: largura, height: 768 });
    expect(await sobraNaTabela(page), `${largura} px`).toBe(0);
    const esperas = page.getByText("esperando decisão", { exact: true }).filter({ visible: true });
    expect(await esperas.count(), `${largura} px`).toBeGreaterThanOrEqual(3);
    for (const espera of await esperas.all()) {
      expect(await altura(espera), `${largura} px`).toBeLessThanOrEqual(UMA_LINHA);
      expect(await altura(espera.locator("xpath=preceding-sibling::span")), `${largura} px`).toBeLessThanOrEqual(UMA_LINHA);
      await expect(espera.locator("svg"), `${largura} px`).toHaveCount(1);
    }
  }
});

test("em 360 px, as ações do inspetor rolam com o conteúdo e não tomam a tela", async ({ browser }) => {
  test.slow();
  const { projetista: page, em, f } = await projetoComPendentes(browser);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(em("documentos"));
  await linhaDoDocumento(page, f("F002")).getByRole("link").click();
  const painel = page.getByRole("dialog", { name: "Planta F002" });
  const abrir = painel.getByRole("link", { name: "Abrir", exact: true });
  await expect(abrir).toBeInViewport({ ratio: 1 });
  const arquivos = painel.getByRole("heading", { name: "Arquivos" });
  await arquivos.scrollIntoViewIfNeeded();
  await painel.getByText("Esperando decisão", { exact: true }).hover();
  await page.mouse.wheel(0, 2_000);
  await expect(painel.getByRole("button", { name: "Copiar código" })).not.toBeInViewport();
  await expect(arquivos).toBeInViewport({ ratio: 1 });
  await expect(painel.getByRole("button", { name: "Fechar" })).toBeInViewport({ ratio: 1 });
  expect(await sobraNaLargura(page)).toBe(0);
});

test("na página do documento, o motivo de um bloqueio não tira o seletor de revisão da linha dos botões", async ({ browser }) => {
  test.slow();
  const { projetista: page, em, f } = await projetoComPendentes(browser);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(em("documentos"));
  await linhaDoDocumento(page, f("F002")).getByRole("link").click();
  await page.getByRole("complementary", { name: "Planta F002" }).getByRole("link", { name: "Abrir", exact: true }).click();
  const seletor = page.getByRole("button", { name: /^Revisão R01/ });
  await expect(page.getByText(/espera a decisão da coordenação/).first()).toBeVisible();
  expect(await seletor.boundingBox()).toMatchObject({ y: (await botao(page, "Cancelar pedido").boundingBox())!.y });

  // Nem começa sob um botão ativo: fica abaixo do que ele explica.
  await expect(botao(page, "Enviar arquivo")).toHaveAccessibleDescription(/^A R01 espera a decisão da coordenação/);
  for (const largura of [360, 1024, 1440, 1920]) {
    await page.setViewportSize({ width: largura, height: 900 });
    // Os dois no mesmo instante: os botões mudam de altura aos poucos, e o motivo desce com eles.
    const { aoLado, abaixo } = await botao(page, "Enviar arquivo").evaluate((bloqueado) => {
      const doBotao = bloqueado.getBoundingClientRect();
      const doMotivo = document.getElementById(bloqueado.getAttribute("aria-describedby")!)!.getBoundingClientRect();
      return { aoLado: Math.abs(doMotivo.left - doBotao.left), abaixo: doMotivo.top - doBotao.bottom };
    });
    expect(aoLado, `${largura} px`).toBeLessThanOrEqual(1);
    expect(abaixo, `${largura} px`).toBeGreaterThanOrEqual(0);
  }
});

test("em Enviar, o nome do arquivo fica em uma linha, e a mensagem da situação usa a largura que sobra", async ({ browser }) => {
  const { projetista: page, codigo, em } = await projetoComProjetista(browser);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(em("enviar"));
  await page.route(PENDENTES, (rota) => rota.abort());
  const nome = `${codigo}-ARQ-EX-PL-F001-R00.pdf`;
  await escolher(page, arquivo(nome));
  await enviarProntos(page).click();
  const mensagem = situacao(page, 1).getByText(/^O envio foi interrompido/);
  await expect(mensagem).toBeVisible();
  for (const largura of [768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width: largura, height: 768 });
    const doArquivo = (await tabela(page).getByText(nome, { exact: true }).boundingBox())!;
    expect(doArquivo.height, `${largura} px`).toBeLessThanOrEqual(UMA_LINHA);
    const obra = (await tabela(page).getByRole("columnheader", { name: "Obra" }).boundingBox())!;
    expect(doArquivo.x + doArquivo.width, `${largura} px`).toBeLessThanOrEqual(obra.x);
    if (largura >= 1024) {
      expect(await tabela(page).locator("..").evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth), `${largura} px`).toBe(0);
    }
    if (largura >= 1280) expect(await altura(mensagem), `${largura} px`).toBeLessThanOrEqual(2 * 20 + 1);
  }
});

test("em Apontamentos (tabela) e na barra inferior de 5 itens, nada corta nem transborda em 360 e 1024 px", async ({
  page,
}) => {
  const id = await abrirProjetoSemeado(page, 1024);
  await page.goto(`/p/${id}/apontamentos?visao=tabela`);
  const lista = page.getByRole("table", { name: "Lista de apontamentos" });
  await expect(lista).toBeVisible();
  for (const largura of [1024, 1280, 1440]) {
    await page.setViewportSize({ width: largura, height: 900 });
    expect(await sobraNaLargura(page), `${largura} px`).toBe(0);
    expect(
      await lista.locator("..").evaluate(({ scrollWidth, clientWidth }) => scrollWidth - clientWidth),
      `tabela em ${largura} px`,
    ).toBe(0);
  }

  await page.setViewportSize({ width: 360, height: 640 });
  await expect.poll(() => sobraNaLargura(page), { message: "360 px" }).toBe(0);
  const rotulos = page.getByRole("navigation", { name: "Navegação do projeto" }).locator("a > span:first-of-type");
  await expect(rotulos).toHaveCount(5);
  await expect
    .poll(() =>
      rotulos.evaluateAll((spans) =>
        spans
          .filter((span) => span.scrollWidth - span.clientWidth > 1)
          .map((span) => `${span.textContent} (${span.scrollWidth}>${span.clientWidth})`),
      ),
    )
    .toEqual([]);
});
