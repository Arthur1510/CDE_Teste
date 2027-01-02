import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { abaDaFila, abrirSoComOEsqueleto, botao, cairEmTodosOsAvisos, cairNaAbaPublicar, dialogo, itemDaFila, mesa } from "../e2e/apoio/aprovacoes";
import { contarMaisDe99, sino } from "../e2e/apoio/avisos";
import { abrirCampo, adicionarCampo } from "../e2e/apoio/nomenclatura";
import { esperarDesenho } from "../e2e/apoio/pagina-do-documento";
import { abrirDaLista, entrarComo, PROJETO_SEMEADO } from "../e2e/apoio/projeto";
import { conferirNomes, concluirEnvio, escreverOQueMudou, marcarPedidoAntesDeEnviar, pararNoMeioDoEnvio, pararNosPedidos } from "./envio";

const PASTA = ".local/revisao-visual";
const LARGURAS = [360, 1024, 1280, 1440, 1920];
const LARGURA_COM_SANDUICHE = 768;
const PROJETISTA = "Projetista · Arquitetura";

interface TelaCapturada {
  readonly nome: string;
  readonly caminho: string;
  readonly preparar?: (page: Page) => Promise<unknown>;
  /** Também com o menu lateral aberto. */
  readonly comMenuAberto?: boolean;
  /** Quem abre a tela, se não for o coordenador. */
  readonly pessoa?: string;
}

const abrirPainel = (botao: string) => async (page: Page) => {
  await page.getByRole("button", { name: botao, exact: true }).click();
  await expect(page.getByRole("button", { name: "Fechar", exact: true })).toBeVisible();
};

/** Pela linha: o título também é o do painel. */
const abrirInspetor = (codigo: string) => async (page: Page) => {
  await page.getByRole("link", { name: codigo }).click();
  await expect(page.getByRole("button", { name: /^Baixar/ }).first()).toBeVisible();
};

/** Um botão só onde a árvore não cabe ao lado da lista. */
const abrirPastas = async (page: Page) => {
  const botao = page.getByRole("button", { name: "Pastas", exact: true });
  if (await botao.isVisible()) await botao.click();
  const arvore = page.getByRole("navigation", { name: "Pastas" }).filter({ visible: true });
  for (const pasta of ["Publicado", "Executivo"]) {
    const abrir = arvore.getByRole("button", { name: `Pastas de ${pasta}`, exact: true }).first();
    if ((await abrir.count()) > 0) await abrir.click();
  }
};

const PENDENTE = "RIA-EST-EX-PL-F001";
const DEVOLVIDA = "RIA-HID-EX-PL-F001";
const COM_RESSALVAS = "RIA-ARQ-EX-PL-F002";
const DA_ESTRUTURA = "Projetista · Estrutura";
const DO_HIDROSSANITARIO = "Projetista · Hidrossanitário";
/** Abre o formulário do fluxo, sem enviá-lo. */
const abrirFormulario = (botao: string, titulo: string) => async (page: Page) => {
  await page.getByRole("button", { name: botao, exact: true }).click();
  await expect(page.getByRole("heading", { name: titulo })).toBeFocused();
};

const DE_DOCUMENTOS: readonly TelaCapturada[] = [
  { nome: "documentos-pastas", caminho: "documentos", preparar: abrirPastas },
  { nome: "documentos-em-estado", caminho: "documentos?estado=PUBLICADO&ordem=DATA&sentido=DECRESCENTE" },
  { nome: "documentos-inspetor", caminho: "documentos", preparar: abrirInspetor("RIA-ARQ-EX-PL-F001"), comMenuAberto: true },
  {
    nome: "documentos-pasta-vazia",
    caminho: "documentos",
    preparar: async (page) => {
      await abrirPastas(page);
      await page.getByRole("link", { name: /^Fundações/ }).filter({ visible: true }).first().click();
      await expect(page.getByText("Nenhum documento nesta pasta")).toBeVisible();
    },
  },
  { nome: "documentos-nao-encontrado", caminho: "documentos?pasta=inexistente&doc=inexistente" },
  { nome: "documentos-sem-resultado", caminho: "documentos?q=cobertura" },
  { nome: "documentos-busca", caminho: "documentos?estado=PUBLICADO&q=planta" },
  { nome: "documentos-projetista-inspetor", caminho: "documentos", pessoa: PROJETISTA, preparar: abrirInspetor("RIA-ARQ-EX-PL-F001") },
  { nome: "documentos-projetista-pastas", caminho: "documentos", pessoa: PROJETISTA, preparar: abrirPastas },
  { nome: "documentos-pedido-em-wip", caminho: "documentos?estado=WIP" },
  { nome: "documentos-pedido-filtrado", caminho: "documentos?pedido=devolvido" },
  {
    nome: "documentos-pedido-filtro-aberto",
    caminho: "documentos",
    preparar: async (page) => {
      await page.getByRole("button", { name: "Filtrar por pedido" }).click();
      await expect(page.getByRole("menuitem", { name: "Devolvidos" })).toBeVisible();
    },
  },
  { nome: "documentos-pedido-pendente", caminho: "documentos", pessoa: DA_ESTRUTURA, preparar: abrirInspetor(PENDENTE) },
  { nome: "documentos-pedido-devolvido", caminho: "documentos", pessoa: DO_HIDROSSANITARIO, preparar: abrirInspetor(DEVOLVIDA) },
  {
    nome: "documentos-pedir-aprovacao",
    caminho: "documentos",
    pessoa: DO_HIDROSSANITARIO,
    preparar: async (page) => {
      await abrirInspetor(DEVOLVIDA)(page);
      await abrirFormulario("Pedir aprovação", "Pedir aprovação da R00 v3")(page);
    },
  },
  { nome: "documentos-obra-ressalvas", caminho: "documentos", pessoa: "Obra", preparar: abrirInspetor(COM_RESSALVAS) },
  { nome: "documentos-obra", caminho: "documentos", pessoa: "Obra" },
  { nome: "documentos-obra-inspetor", caminho: "documentos", pessoa: "Obra", preparar: abrirInspetor("RIA-ARQ-EX-PL-F001") },
  { nome: "documentos-obra-pastas", caminho: "documentos", pessoa: "Obra", preparar: abrirPastas },
];

const PRANCHA = "RIA-ARQ-EX-PL-F001";
const abrirDocumento =
  (codigo: string, titulo: string, depois?: (page: Page) => Promise<unknown>) => async (page: Page) => {
    await page.getByRole("link", { name: codigo }).click();
    await page.getByRole("link", { name: "Abrir", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
    await depois?.(page);
  };
const abrirPrancha = (depois: (page: Page) => Promise<unknown> = esperarDesenho) =>
  abrirDocumento(PRANCHA, "Planta baixa do térreo", depois);
/** O que o armazenamento responde quando o visualizador pede o arquivo. */
const comArquivo = (responder: (rota: Route) => unknown, depois: (page: Page) => Promise<unknown>) => async (page: Page) => {
  await page.route(/\/projetos\/.*assinatura=/, async (rota) => void (await responder(rota)));
  await abrirPrancha(depois)(page);
};
const emFases = async (page: Page) => {
  const botaoFases = page.getByRole("button", { name: /^Fase atual:/ });
  if (await botaoFases.isVisible()) {
    await botaoFases.click();
    await page.getByRole("menuitem", { name: "Entender fases e estados" }).click();
  } else {
    await page.getByRole("link", { name: "Entender fases e estados" }).click();
  }
  await expect(page.getByRole("heading", { level: 1, name: "Fases e estados" })).toBeVisible();
};

const DO_DOCUMENTO: readonly TelaCapturada[] = [
  { nome: "documento", caminho: "documentos", preparar: abrirPrancha(), comMenuAberto: true },
  {
    nome: "documento-ampliado-e-historico",
    caminho: "documentos",
    preparar: abrirPrancha(async (page) => {
      await esperarDesenho(page);
      await page.getByRole("tab", { name: "Histórico" }).click();
      for (let vez = 0; vez < 4; vez += 1) await page.getByRole("button", { name: "Aumentar" }).click();
      await esperarDesenho(page);
    }),
  },
  {
    nome: "documento-substituida",
    caminho: "documentos?estado=ARQUIVADO",
    preparar: abrirPrancha(),
  },
  {
    nome: "documento-sem-pdf",
    caminho: "documentos",
    preparar: abrirDocumento("RIA-EST-EX-MO-F001", "Modelo da estrutura"),
  },
  {
    nome: "documento-carregando",
    caminho: "documentos",
    preparar: comArquivo(
      () => undefined,
      (page) => expect(page.getByRole("progressbar")).toBeVisible(),
    ),
  },
  {
    nome: "documento-demorando",
    caminho: "documentos",
    preparar: comArquivo(
      () => undefined,
      (page) => expect(page.getByText("Está demorando mais do que o normal")).toBeVisible({ timeout: 20_000 }),
    ),
  },
  {
    nome: "documento-corrompido",
    caminho: "documentos",
    preparar: comArquivo(
      (rota) => rota.fulfill({ body: "não é um PDF", headers: { "Access-Control-Allow-Origin": "*" } }),
      (page) => expect(page.getByRole("region", { name: "Prancha" }).getByRole("alert")).toBeVisible(),
    ),
  },
  {
    nome: "documento-pedido-pendente",
    caminho: "documentos",
    pessoa: DA_ESTRUTURA,
    preparar: abrirDocumento(PENDENTE, "Formas do térreo", esperarDesenho),
  },
  {
    nome: "documento-pedido-devolvido",
    caminho: "documentos",
    pessoa: DO_HIDROSSANITARIO,
    preparar: abrirDocumento(DEVOLVIDA, "Água fria e quente do térreo", esperarDesenho),
  },
  {
    nome: "documento-pedir-aprovacao",
    caminho: "documentos",
    pessoa: DO_HIDROSSANITARIO,
    preparar: abrirDocumento(
      DEVOLVIDA,
      "Água fria e quente do térreo",
      abrirFormulario("Pedir aprovação", "Pedir aprovação da R00 v3"),
    ),
  },
  {
    nome: "documento-cancelar-pedido",
    caminho: "documentos",
    pessoa: DA_ESTRUTURA,
    preparar: abrirDocumento(PENDENTE, "Formas do térreo", abrirFormulario("Cancelar pedido", "Cancelar o pedido da R01?")),
  },
  {
    nome: "documento-obra-ressalvas",
    caminho: "documentos",
    pessoa: "Obra",
    preparar: abrirDocumento(COM_RESSALVAS, "Planta baixa do pavimento tipo", esperarDesenho),
  },
  { nome: "documento-obra", caminho: "documentos", pessoa: "Obra", preparar: abrirPrancha() },
  {
    nome: "documento-obra-fim",
    caminho: "documentos",
    pessoa: "Obra",
    preparar: abrirPrancha(async (page) => {
      await esperarDesenho(page);
      await page.getByRole("complementary").getByRole("button").last().scrollIntoViewIfNeeded();
    }),
  },
  { nome: "fases", caminho: "documentos", preparar: abrirPrancha(emFases), comMenuAberto: true },
  { nome: "fases-obra", caminho: "documentos", pessoa: "Obra", preparar: abrirPrancha(emFases) },
  {
    nome: "documento-apontamentos",
    caminho: "documentos",
    preparar: abrirPrancha(async (page) => {
      await esperarDesenho(page);
      await page.getByRole("tab", { name: /^Apontamentos/ }).click();
      await expect(page.getByRole("list", { name: "Apontamentos deste documento" })).toBeVisible();
    }),
  },
];

const DOS_APONTAMENTOS: readonly TelaCapturada[] = [
  { nome: "apontamentos", caminho: "apontamentos", comMenuAberto: true },
  { nome: "apontamentos-tabela", caminho: "apontamentos?visao=tabela" },
  { nome: "apontamentos-kanban", caminho: "apontamentos?visao=kanban&status=todos" },
  {
    nome: "apontamentos-inspetor",
    caminho: "apontamentos",
    preparar: async (page) => {
      await page.getByRole("link", { name: /Conferir largura da porta/ }).click();
      await expect(page.getByRole("button", { name: "Fechar", exact: true })).toBeVisible();
    },
  },
  {
    nome: "apontamentos-novo",
    caminho: "apontamentos",
    preparar: async (page) => {
      await page.getByRole("button", { name: "Novo apontamento", exact: true }).click();
      await expect(page.getByRole("button", { name: "Fechar", exact: true })).toBeVisible();
      await expect(page.getByLabel("Título")).toBeVisible();
    },
  },
  { nome: "apontamentos-sem-resultado", caminho: "apontamentos?q=termo-inexistente" },
];

/** Abre o item da fila e, depois dele, o que o estado pedir. */
const naMesa = (codigo: string, titulo: string, depois?: (daMesa: Locator, page: Page) => Promise<unknown>) => async (page: Page) => {
  await itemDaFila(page, codigo).getByRole("link").click();
  const aberta = mesa(page, titulo);
  await expect(aberta.getByRole("region", { name: /^Quem passa a ver/ })).toBeVisible();
  await expect(aberta.getByRole("group", { name: "Zoom" })).toBeVisible();
  await depois?.(aberta, page);
};
const PEDIDO_NA_MESA = [PENDENTE, "Formas do térreo, R01"] as const;
const PUBLICAR_NA_MESA = [COM_RESSALVAS, "Planta baixa do pavimento tipo, R01"] as const;
const marcarTodos = async (page: Page) => {
  // Em 360 px a lista não tem cabeçalho: marca-se um a um.
  await expect(itemDaFila(page, "RIA-").first()).toBeVisible();
  for (const linha of await page.getByRole("checkbox", { name: /^Selecionar RIA-/ }).all()) await linha.check();
  // Onde o resumo não cabe ao lado, ele só abre quando pedido.
  const verResumo = botao(page, "Ver resumo");
  if (await verResumo.isVisible()) await verResumo.click();
  await expect(mesa(page, /no lote$/)).toBeVisible();
};
const DA_COORDENACAO: readonly TelaCapturada[] = [
  { nome: "aprovacoes-pedidos", caminho: "aprovacoes", comMenuAberto: true },
  { nome: "aprovacoes-publicar", caminho: "aprovacoes?aba=publicar" },
  { nome: "aprovacoes-mesa", caminho: "aprovacoes", preparar: naMesa(...PEDIDO_NA_MESA) },
  {
    nome: "aprovacoes-devolver",
    caminho: "aprovacoes",
    preparar: naMesa(...PEDIDO_NA_MESA, async (aberta) => {
      await botao(aberta, "Devolver").click();
      await expect(aberta.getByRole("heading", { name: "Devolver a R01" })).toBeFocused();
    }),
  },
  {
    nome: "aprovacoes-devolver-erro",
    caminho: "aprovacoes",
    preparar: naMesa(...PEDIDO_NA_MESA, async (aberta) => {
      await botao(aberta, "Devolver").click();
      await botao(aberta, "Devolver").click();
      await expect(aberta.getByRole("alert")).toBeVisible();
    }),
  },
  {
    nome: "aprovacoes-filtro-aberto",
    caminho: "aprovacoes",
    preparar: async (page) => {
      await botao(page, "Disciplina: Todas as disciplinas").click();
      await expect(page.getByRole("menuitem", { name: /^HID/ })).toBeVisible();
    },
  },
  { nome: "aprovacoes-publicar-mesa", caminho: "aprovacoes?aba=publicar", preparar: naMesa(...PUBLICAR_NA_MESA) },
  {
    nome: "aprovacoes-ressalvas",
    caminho: "aprovacoes?aba=publicar",
    preparar: naMesa(...PUBLICAR_NA_MESA, (aberta) => botao(aberta, "Publicar com ressalvas").click()),
  },
  {
    nome: "aprovacoes-confirmacao",
    caminho: "aprovacoes?aba=publicar",
    preparar: naMesa(...PUBLICAR_NA_MESA, async (aberta, page) => {
      await botao(aberta, "Publicar").click();
      await expect(dialogo(page, "Publicar a R01?")).toBeVisible();
    }),
  },
  {
    nome: "aprovacoes-ressalvas-confirmacao",
    caminho: "aprovacoes?aba=publicar",
    preparar: naMesa(...PUBLICAR_NA_MESA, async (aberta, page) => {
      await botao(aberta, "Publicar com ressalvas").click();
      await aberta.getByRole("textbox", { name: "Ressalvas" }).fill("Conferir a posição do shaft com a estrutura antes de concretar.");
      await botao(aberta, "Publicar com ressalvas").click();
      await expect(dialogo(page, "Publicar a R01 com ressalvas?")).toBeVisible();
    }),
  },
  { nome: "aprovacoes-lote", caminho: "aprovacoes?aba=publicar", preparar: marcarTodos },
  {
    nome: "aprovacoes-lote-confirmacao",
    caminho: "aprovacoes?aba=publicar",
    preparar: async (page) => {
      await marcarTodos(page);
      await mesa(page, /no lote$/).getByRole("button", { name: /^Publicar \d+$/ }).click();
      await expect(page.getByRole("alertdialog")).toBeVisible();
    },
  },
  {
    nome: "aprovacoes-sem-resultado",
    caminho: "aprovacoes",
    preparar: async (page) => {
      await botao(page, "Disciplina: Todas as disciplinas").click();
      await page.getByRole("menuitem", { name: /^HID/ }).click();
      await expect(page.getByRole("link", { name: "Limpar filtro" })).toBeVisible();
    },
  },
  { nome: "aprovacoes-sem-o-que-decidir", caminho: "aprovacoes?item=inexistente" },
  {
    nome: "aprovacoes-erro",
    caminho: "aprovacoes",
    preparar: async (page) => {
      await cairNaAbaPublicar(page);
      await abaDaFila(page, /^Publicar/).click();
      await expect(botao(page, "Tentar de novo")).toBeVisible();
    },
  },
  {
    nome: "aprovacoes-carregando",
    caminho: "aprovacoes",
    preparar: async (page) => {
      await abrirSoComOEsqueleto(page, new URL(page.url()).pathname);
      await expect(page.getByRole("status").filter({ hasText: "Carregando…" })).toBeVisible();
    },
  },
  // O sino com contagem na barra; os outros estados estão em em-projeto-proprio.spec.ts, porque ler grava.
  { nome: "avisos-semeados", caminho: "avisos", comMenuAberto: true },
  {
    nome: "avisos-mais-de-99",
    caminho: "documentos",
    preparar: async (page) => {
      await contarMaisDe99(page);
      await sino(page).click();
      await expect(sino(page)).toHaveAccessibleName("Avisos, 120 não lidos");
      await expect(page.getByRole("button", { name: "Marcar todos como lidos" })).toBeVisible();
    },
  },
  {
    nome: "avisos-erro",
    caminho: "avisos",
    preparar: async (page) => {
      await cairEmTodosOsAvisos(page);
      await page.getByRole("navigation", { name: "Filtro dos avisos" }).getByRole("link", { name: "Todos" }).click();
      await expect(botao(page, "Tentar de novo")).toBeVisible();
    },
  },
  {
    nome: "avisos-carregando",
    caminho: "avisos",
    preparar: async (page) => {
      await abrirSoComOEsqueleto(page, new URL(page.url()).pathname);
      await expect(page.getByRole("status").filter({ hasText: "Carregando…" })).toBeVisible();
    },
  },
  { nome: "auditoria", caminho: "auditoria", comMenuAberto: true },
  { nome: "auditoria-aprovacoes", caminho: "auditoria?grupo=aprovacoes" },
  {
    nome: "auditoria-sem-resultado",
    caminho: "auditoria?grupo=downloads",
  },
];

const DA_CONTA: readonly TelaCapturada[] = [
  { nome: "projetos", caminho: "/projetos" },
  { nome: "perfil", caminho: "/perfil" },
  // Embaixo da dobra: a imagem de "perfil" não o mostra.
  { nome: "perfil-avisos-por-email", caminho: "/perfil#avisos-por-email" },
  { nome: "nao-encontrado", caminho: "/nao-existe" },
];

const DO_PROJETO: readonly TelaCapturada[] = [
  { nome: "documentos", caminho: "documentos", comMenuAberto: true },
  ...DE_DOCUMENTOS,
  ...DO_DOCUMENTO,
  ...DOS_APONTAMENTOS,
  ...DA_COORDENACAO,
  { nome: "configuracoes-projeto", caminho: "configuracoes/projeto", comMenuAberto: true },
  { nome: "disciplinas", caminho: "configuracoes/disciplinas" },
  {
    nome: "disciplinas-travada",
    caminho: "configuracoes/disciplinas",
    preparar: abrirPainel("Arquitetura"),
  },
  { nome: "equipes", caminho: "configuracoes/equipes" },
  { nome: "equipes-painel", caminho: "configuracoes/equipes", preparar: abrirPainel("Hidrossanitário") },
  { nome: "membros", caminho: "configuracoes/membros" },
  {
    nome: "membros-painel",
    caminho: "configuracoes/membros",
    preparar: abrirPainel("Lia Leitora"),
    comMenuAberto: true,
  },
  { nome: "permissoes", caminho: "configuracoes/permissoes" },
  { nome: "nomenclatura", caminho: "configuracoes/nomenclatura" },
  {
    nome: "nomenclatura-tipo-travado",
    caminho: "configuracoes/nomenclatura",
    preparar: (page) => abrirCampo(page, "Tipo"),
  },
  {
    nome: "nomenclatura-empresa",
    caminho: "configuracoes/nomenclatura",
    preparar: async (page) => {
      await adicionarCampo(page, "Empresa");
      await page.getByLabel("Código da empresa").fill("ABC");
      await adicionarCampo(page, "Centro de custo");
      await page.getByLabel("Número do centro de custo").fill("10234");
    },
  },
  {
    nome: "nomenclatura-descricao",
    caminho: "configuracoes/nomenclatura",
    preparar: (page) => adicionarCampo(page, "Descrição"),
  },
  { nome: "pastas", caminho: "configuracoes/pastas", comMenuAberto: true },
  { nome: "documentos-projetista", caminho: "documentos", pessoa: PROJETISTA },
  { nome: "enviar", caminho: "enviar", pessoa: PROJETISTA },
  { nome: "enviar-conferido", caminho: "enviar", pessoa: PROJETISTA, preparar: conferirNomes },
  { nome: "enviar-em-envio", caminho: "enviar", pessoa: PROJETISTA, preparar: pararNoMeioDoEnvio },
  { nome: "enviar-concluido", caminho: "enviar", pessoa: PROJETISTA, preparar: concluirEnvio },
  { nome: "enviar-o-que-mudou", caminho: "enviar", pessoa: PROJETISTA, preparar: escreverOQueMudou },
  { nome: "enviar-pedir-aprovacao", caminho: "enviar", pessoa: PROJETISTA, preparar: marcarPedidoAntesDeEnviar },
  { nome: "enviar-pedidos", caminho: "enviar", pessoa: PROJETISTA, preparar: pararNosPedidos },
];

async function fotografar(page: Page, nome: string) {
  await page.evaluate(() => document.fonts.ready);
  const { width } = page.viewportSize()!;
  await page.screenshot({ path: `${PASTA}/${nome.replace("*", String(width))}.png`, animations: "disabled" });
}

const sessoes = new Map<string, Awaited<ReturnType<ReturnType<Page["context"]>["cookies"]>>>();

/** Cada processo entra uma vez por pessoa: o login não é o que se fotografa. */
async function entrar(page: Page, usuario: string) {
  const guardada = sessoes.get(usuario);
  if (guardada) return page.context().addCookies(guardada);
  await entrarComo(page, usuario);
  sessoes.set(usuario, await page.context().cookies());
}

let projetoId: string | undefined;
const noProjeto = async (page: Page, caminho: string) =>
  `/p/${(projetoId ??= await abrirDaLista(page, PROJETO_SEMEADO))}/${caminho}`;

async function abrirTela(page: Page, endereco: string, tela?: TelaCapturada) {
  await page.goto(endereco);
  await expect(page.getByRole("heading").first()).toBeVisible();
  await expect(page.getByText("Carregando…")).toHaveCount(0);
  await tela?.preparar?.(page);
}

for (const largura of LARGURAS) {
  test.describe(`${largura} px`, () => {
    test.use({
      viewport: { width: largura, height: largura === 360 ? 640 : 900 },
      contextOptions: { reducedMotion: "reduce" },
    });

    test("entrar", async ({ page }) => {
      await abrirTela(page, "/entrar");
      await fotografar(page, "entrar-*");
    });

    for (const tela of DA_CONTA) {
      test(tela.nome, async ({ page }) => {
        await entrar(page, "Coordenador");
        await abrirTela(page, tela.caminho, tela);
        await fotografar(page, `${tela.nome}-*`);
      });
    }

    for (const tela of DO_PROJETO) {
      test(tela.nome, async ({ page }) => {
        await entrar(page, tela.pessoa ?? "Coordenador");
        await abrirTela(page, await noProjeto(page, tela.caminho), tela);
        await fotografar(page, `${tela.nome}-*`);
        if (!tela.comMenuAberto || largura < LARGURA_COM_SANDUICHE) return;
        await page.getByRole("button", { name: "Abrir menu" }).click();
        await page.mouse.move(largura / 2, 0);
        await expect(page.locator("[data-slot=tooltip-content]")).toHaveCount(0);
        await fotografar(page, `${tela.nome}-*-menu-aberto`);
      });
    }
  });
}

/** Painéis, erros e outros papéis: uma largura basta. Nenhum deles grava dados. */
test.describe("situações, em 1440 px", () => {
  test.use({ viewport: { width: 1440, height: 900 }, contextOptions: { reducedMotion: "reduce" } });

  const enviar = (page: Page, botao: string) => page.getByRole("button", { name: botao, exact: true }).click();
  const SITUACOES: readonly (TelaCapturada & { readonly pessoa: string })[] = [
    { nome: "projetos-projetista", pessoa: DO_HIDROSSANITARIO, caminho: "/projetos" },
    { nome: "projetos-administrador", pessoa: "Administrador geral", caminho: "/projetos" },
    {
      nome: "projetos-novo",
      pessoa: "Administrador geral",
      caminho: "/projetos",
      preparar: abrirPainel("Novo projeto"),
    },
    { nome: "cadastro", pessoa: "Coordenador", caminho: "/cadastro" },
    { nome: "recuperar", pessoa: "Coordenador", caminho: "/recuperar" },
    {
      nome: "disciplinas-cadastrar",
      pessoa: "Coordenador",
      caminho: "configuracoes/disciplinas",
      preparar: abrirPainel("Cadastrar disciplinas"),
    },
    {
      nome: "membros-remover",
      pessoa: "Coordenador",
      caminho: "configuracoes/membros",
      preparar: async (page) => {
        await abrirPainel("Lia Leitora")(page);
        await enviar(page, "Remover do projeto");
        await expect(page.getByRole("heading", { name: "Remover Lia Leitora?" })).toBeVisible();
      },
    },
    {
      nome: "pastas-fim",
      pessoa: "Coordenador",
      caminho: "configuracoes/pastas",
      preparar: (page) => page.getByRole("group", { name: "Fases que a obra recebe" }).getByRole("checkbox").last().focus(),
    },
    { nome: "documentos-leitor", pessoa: "Leitor", caminho: "documentos" },
    { nome: "membros-convidar", pessoa: "Coordenador", caminho: "configuracoes/membros", preparar: abrirPainel("Convidar") },
    {
      nome: "perfil-erro",
      pessoa: "Coordenador",
      caminho: "/perfil",
      preparar: async (page) => {
        await page.getByLabel("Nome").fill("");
        await enviar(page, "Salvar");
        await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
      },
    },
    {
      nome: "nomenclatura-teste",
      pessoa: "Coordenador",
      caminho: "configuracoes/nomenclatura",
      preparar: async (page) => {
        await page.getByLabel("Nome do arquivo").fill("RIA-ARQ-LG-XX-F1-R00.pdf");
        await enviar(page, "Testar nome");
        await expect(page.getByText("Nome recusado")).toBeVisible();
      },
    },
    {
      nome: "nomenclatura-aceito",
      pessoa: "Coordenador",
      caminho: "configuracoes/nomenclatura",
      preparar: async (page) => {
        await adicionarCampo(page, "Descrição");
        await page.getByLabel("Nome do arquivo").fill("RIA-ARQ-EX-PL-F001-R01-Planta baixa do térreo - setor A.pdf");
        await enviar(page, "Testar nome");
        await expect(page.getByText("Nome aceito")).toBeVisible();
      },
    },
    {
      nome: "nomenclatura-tipos",
      pessoa: "Coordenador",
      caminho: "configuracoes/nomenclatura",
      preparar: (page) => abrirCampo(page, "Tipo"),
    },
    {
      nome: "nomenclatura-folha-travada",
      pessoa: "Coordenador",
      caminho: "configuracoes/nomenclatura",
      preparar: (page) => abrirCampo(page, "Folha"),
    },
    {
      nome: "disciplinas-troca",
      pessoa: "Coordenador",
      caminho: "configuracoes/disciplinas",
      preparar: async (page) => {
        await abrirPainel("Incêndio")(page);
        await page.getByRole("complementary").getByLabel("Equipe").selectOption({ label: "Arquitetura" });
      },
    },
    {
      nome: "equipes-troca",
      pessoa: "Administrador geral",
      caminho: "configuracoes/equipes",
      preparar: async (page) => {
        await abrirPainel("Hidrossanitário")(page);
        await page.getByRole("complementary").getByRole("checkbox", { checked: true }).first().uncheck();
      },
    },
    { nome: "configuracoes-projeto-administrador", pessoa: "Administrador geral", caminho: "configuracoes/projeto" },
    {
      nome: "nomenclatura-menu",
      pessoa: "Coordenador",
      caminho: "configuracoes/nomenclatura",
      preparar: (page) => page.getByRole("button", { name: "Adicionar campo" }).click(),
    },
  ];

  for (const { pessoa, ...tela } of SITUACOES) {
    test(tela.nome, async ({ page }) => {
      await entrar(page, pessoa);
      await abrirTela(page, tela.caminho.startsWith("/") ? tela.caminho : await noProjeto(page, tela.caminho), tela);
      await fotografar(page, `${tela.nome}-*`);
    });
  }
});
