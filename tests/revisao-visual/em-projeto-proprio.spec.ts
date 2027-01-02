import { expect, test, type Page } from "@playwright/test";
import { chamarAction } from "../e2e/apoio/action";
import {
  abaDaFila,
  abrirItem,
  botao,
  caixa,
  dialogo,
  enviarEPedir,
  itemDaFila,
  mesa,
  projetoComVizinha,
  tornarCoordenador,
} from "../e2e/apoio/aprovacoes";
import { projetoComComentarios } from "../e2e/apoio/avisos";
import { emailNovo } from "../e2e/apoio/conta";
import { pdf } from "../e2e/apoio/pagina-do-documento";
import { linhaDoDocumento, pastas } from "../e2e/apoio/documentos";
import { arquivo, enviarTudo, escolher, resumo } from "../e2e/apoio/envio";
import { mandar, painelDoDocumento } from "../e2e/apoio/revisoes";
import { abrirCampo, tirarDoNome } from "../e2e/apoio/nomenclatura";
import {
  convidarPelaTela,
  criarContaPeloLink,
  criarEquipePelaTela,
  outraPessoa,
  projetoComCoordenador,
  projetoComProjetista,
} from "../e2e/apoio/projeto";

/** Estas gravam dados, e o espaço usado soma todos os projetos: rodam depois das outras, em ordem. */
test.describe.configure({ mode: "serial" });

const LARGURAS = [360, 1024, 1280, 1440, 1920];
const TAMANHO_MAXIMO = 500 * 1024 * 1024;
const ESPACO_TOTAL = 10_000_000_000;

/** `preparar`, em cada largura: o que está no meio de um painel se perde quando ele passa de cartão a `Sheet`. */
async function fotografarEmTodas(page: Page, nome: string, preparar?: () => Promise<unknown>) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => document.fonts.ready);
  for (const largura of LARGURAS) {
    await page.setViewportSize({ width: largura, height: largura === 360 ? 640 : 900 });
    await preparar?.();
    await page.screenshot({
      path: `.local/revisao-visual/${nome}-${largura}.png`,
      animations: "disabled",
      fullPage: largura === 360,
    });
  }
}

test("nomenclatura antes do primeiro documento", async ({ browser }) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/nomenclatura"));
  await expect(page.getByText("depois do primeiro arquivo enviado")).toBeVisible();
  await fotografarEmTodas(page, "nomenclatura-sem-documentos");
  await abrirCampo(page, "Tipo");
  await tirarDoNome(page);
  await fotografarEmTodas(page, "nomenclatura-sem-tipo");
});

test("subpastas, mover e acesso à pasta", async ({ browser }) => {
  test.setTimeout(240_000);
  const { id: projetoId, codigo, coordenador, projetista, em } = await projetoComProjetista(browser);
  await coordenador.goto(em("configuracoes/equipes"));
  await criarEquipePelaTela(coordenador, "Instalações prediais", ["Hidrossanitário"]);
  await coordenador.goto(em("configuracoes/membros"));
  for (const [nome, papel, equipe] of [
    ["Ivo Instalador de Sousa", "Projetista", "Instalações prediais"],
    ["Lia Leitora", "Leitor", undefined],
  ] as const) {
    const link = await convidarPelaTela(coordenador, { email: emailNovo(), papel, equipe });
    await criarContaPeloLink(await outraPessoa(browser), link!, nome);
  }

  await projetista.setViewportSize({ width: 1440, height: 900 });
  await projetista.goto(em("documentos"));
  await pastas(projetista).getByRole("link", { name: /^Arquitetura/ }).first().click();
  await pastas(projetista).getByRole("link", { name: /^Executivo/ }).first().click();
  await expect(projetista).toHaveURL(/fase=EXECUTIVO/);
  const disciplinaId = new URL(projetista.url()).searchParams.get("disciplina")!;
  const criar = async (nome: string, maeId: string | null = null) => {
    const dados = { projetoId, disciplinaId, fase: "EXECUTIVO", maeId, nome };
    return /"pastaId":"([^"]+)"/.exec(await chamarAction(projetista, "criarSubpasta", dados))![1];
  };
  const plantas = await criar("Plantas");
  await criar("Pavimento tipo e coberturas", plantas);
  const cortes = await criar("Cortes");
  const naPasta = (pasta: string, resto = "") => em(`documentos?disciplina=${disciplinaId}&fase=EXECUTIVO&pasta=${pasta}${resto}`);
  const [naPlantas, nosCortes] = [`${codigo}-ARQ-EX-PL-F001`, `${codigo}-ARQ-EX-PL-F002`];
  for (const [pasta, documento] of [[plantas, naPlantas], [cortes, nosCortes]]) {
    await projetista.goto(em(`enviar?pasta=${pasta}`));
    if (pasta === plantas) await fotografarEmTodas(projetista, "enviar-na-subpasta");
    await escolher(projetista, arquivo(`${documento}-R00.pdf`));
    await enviarTudo(projetista, 1);
  }

  await projetista.goto(naPasta(plantas));
  await expect(linhaDoDocumento(projetista, naPlantas)).toBeVisible();
  await fotografarEmTodas(projetista, "documentos-subpasta");
  await fotografarEmTodas(projetista, "documentos-nova-subpasta-erro", async () => {
    await projetista.goto(naPasta(plantas, "&painel=nova-subpasta"));
    await projetista.getByLabel("Nome").fill("pavimento tipo e coberturas");
    await projetista.getByRole("button", { name: "Criar subpasta" }).click();
    await expect(projetista.getByRole("alert").filter({ hasText: "." })).toBeVisible();
  });
  await projetista.goto(naPasta(plantas, "&painel=subpasta"));
  await expect(projetista.getByRole("button", { name: "Salvar nome" })).toBeVisible();
  await fotografarEmTodas(projetista, "documentos-editar-subpasta");

  // Quem ganha é a equipe; quem perde, a leitora.
  const page = coordenador;
  const liberar = async (pasta: string, quem: string) => {
    await page.goto(naPasta(pasta, "&painel=acesso"));
    await page.getByLabel("Equipe ou pessoa").selectOption({ label: quem });
    await page.getByRole("checkbox", { name: "Em elaboração (WIP)" }).check();
    await page.getByLabel("Até (opcional)").fill("2090-01-15");
    await page.getByRole("button", { name: "Liberar acesso" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: "15/01/2090" })).toBeVisible();
  };
  await liberar(plantas, "Instalações prediais");
  await liberar(plantas, "Pedro Projetista · Projetista · Equipe Projetos");
  await liberar(cortes, "Lia Leitora · Leitor");
  await page.goto(em(`documentos?disciplina=${disciplinaId}&fase=EXECUTIVO&painel=acesso`));
  await page.getByLabel("Equipe ou pessoa").selectOption({ label: "Lia Leitora · Leitor" });
  await page.getByRole("checkbox", { name: "Compartilhado" }).check();
  await page.getByRole("button", { name: "Liberar acesso" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "sem prazo" })).toBeVisible();

  // Não se libera com prazo no passado, e a espera seria de um dia: só na foto, a segunda aparece como vencida.
  await page.route(/painel=acesso/, async (rota) => {
    const resposta = await rota.fetch();
    let ordem = 0;
    const corpo = (await resposta.text()).replaceAll('"vencida":false', () => `"vencida":${(ordem += 1) === 2}`);
    await rota.fulfill({ response: resposta, body: corpo });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(naPasta(plantas));
  await page.getByRole("button", { name: "Acesso à pasta" }).click();
  await expect(page.getByText("Vencido: já não dá acesso")).toBeVisible();
  await fotografarEmTodas(page, "acesso-a-pasta");
  const abrirAcesso = async () => {
    await page.goto(naPasta(plantas));
    await page.getByRole("button", { name: "Acesso à pasta" }).click();
  };
  await fotografarEmTodas(page, "acesso-a-pasta-remover", async () => {
    await abrirAcesso();
    await page.getByRole("button", { name: /^Remover o acesso de Lia/ }).click();
    await expect(page.getByRole("heading", { name: "Remover o acesso de Lia Leitora?" })).toBeInViewport();
  });
  await fotografarEmTodas(page, "acesso-a-pasta-erro", async () => {
    await abrirAcesso();
    await page.getByLabel("Equipe ou pessoa").selectOption({ label: "Lia Leitora · Leitor" });
    await page.getByRole("button", { name: "Liberar acesso" }).click();
    await expect(page.getByText("Escolha WIP, Compartilhado ou os dois.")).toBeVisible();
  });

  await projetista.setViewportSize({ width: 1440, height: 900 });
  await projetista.goto(naPasta(cortes));
  await linhaDoDocumento(projetista, nosCortes).getByRole("link").click();
  await fotografarEmTodas(projetista, "documentos-inspetor-com-mover");
  await projetista.setViewportSize({ width: 1440, height: 900 });
  await projetista.getByRole("button", { name: "Mover", exact: true }).click();
  await expect(projetista.getByRole("heading", { name: "Mover o documento" })).toBeVisible();
  await fotografarEmTodas(projetista, "documentos-mover");
  await projetista.setViewportSize({ width: 1440, height: 900 });
  await projetista.getByLabel("Novo lugar").selectOption({ label: "Plantas" });
  await projetista.getByRole("button", { name: "Mover", exact: true }).click();
  await expect(projetista.getByText("Deixam de ver")).toBeVisible();
  await fotografarEmTodas(projetista, "documentos-movido");
});

test("revisões e versões", async ({ browser }) => {
  test.setTimeout(420_000);
  const { projetista: page, codigo, em } = await projetoComProjetista(browser);
  await page.setViewportSize({ width: 1440, height: 900 });
  const [longa, curta, nova] = ["F001", "F002", "F003"].map((folha) => `${codigo}-ARQ-EX-PL-${folha}`);
  const enviar = em("enviar");
  let ordem = 0;
  // Cada envio é um PDF de verdade e diferente dos outros: a versão anterior é desenhada na página.
  const folha = (nome: string) => ({ ...pdf(`${nome} ${(ordem += 1)}`), name: nome });
  const rxx = (numero: number) => `R${String(numero).padStart(2, "0")}`;

  await mandar(page, enviar, [folha(`${curta}-R00.pdf`), arquivo(`${curta}-R00.dwg`)]);
  for (let numero = 0; numero <= 10; numero += 1) {
    const formatos = [folha(`${longa}-${rxx(numero)}.pdf`), ...(numero % 3 === 0 ? [arquivo(`${longa}-${rxx(numero)}.dwg`)] : [])];
    await mandar(page, enviar, formatos, numero > 0 ? `Selo e carimbo da ${rxx(numero)}` : undefined);
  }
  for (let versao = 2; versao <= 12; versao += 1) {
    const texto =
      versao === 11
        ? "Cota da escada corrigida, porta do lavabo invertida e paginação do piso revista depois da reunião de terça com a estrutura e as instalações"
        : versao % 2 === 0
          ? "Cota da escada corrigida"
          : undefined;
    await mandar(page, enviar, [folha(`${longa}-R10.pdf`)], texto);
  }

  const escolherTodos = async () => {
    await page.goto(enviar);
    await escolher(
      page,
      folha(`${longa}-R10.pdf`),
      folha(`${curta}-R01.pdf`),
      arquivo(`${curta}-R01.dwg`),
      folha(`${nova}-R00.pdf`),
    );
    await expect(resumo(page)).toHaveText("4 prontos");
  };
  await escolherTodos();
  await page.getByLabel("O que mudou na linha 2").fill("Selo novo, com a revisão das cotas");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("O que mudou na linha 3")).toHaveValue("Selo novo, com a revisão das cotas");
  await expect(resumo(page)).toHaveText("4 prontos");
  await fotografarEmTodas(page, "enviar-versao-ou-revisao", async () => {
    if (page.viewportSize()!.width === 360) await page.getByLabel("Remover linha 2").scrollIntoViewIfNeeded();
  });

  const abrirRevisoes = async (nome: string) => {
    await page.goto(em("documentos"));
    await linhaDoDocumento(page, nome).getByRole("link").click();
    const painel = painelDoDocumento(page, /F\d+$/.exec(nome)![0].replace("F", "Planta F"));
    await painel.getByRole("tab", { name: "Revisões" }).click();
    return painel;
  };
  await fotografarEmTodas(page, "revisoes-recolhidas", () => abrirRevisoes(longa));
  await fotografarEmTodas(page, "revisoes-abertas", async () => {
    const painel = await abrirRevisoes(longa);
    await painel.getByRole("button", { name: "12 versões da R10" }).click();
    await painel.getByRole("button", { name: "Arquivadas (10)" }).click();
  });
  await fotografarEmTodas(page, "revisoes-retomar", async () => {
    const painel = await abrirRevisoes(longa);
    await painel.getByRole("button", { name: "Arquivadas (10)" }).click();
    await painel.getByRole("button", { name: "Mais ações da R09" }).click();
    await page.getByRole("menuitem", { name: "Retomar esta revisão" }).click();
    await expect(painel.getByRole("heading", { name: "Retomar a R09?" })).toBeFocused();
  });
  await fotografarEmTodas(page, "revisoes-menu-de-formatos", async () => {
    const painel = await abrirRevisoes(longa);
    await painel.getByRole("button", { name: "Arquivadas (10)" }).click();
    await painel.getByRole("button", { name: "Baixar a R09" }).click();
    await expect(page.getByRole("menuitem", { name: "Baixar DWG" })).toBeVisible();
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await abrirRevisoes(longa);
  await page.getByRole("link", { name: "Abrir", exact: true }).click();
  await expect(page).toHaveURL(/\/documentos\/[\w-]+$/);
  await page.goto(`${new URL(page.url()).pathname}?rev=R10&versao=11`);
  await expect(page.getByText("Você está vendo a v11 da R10")).toBeVisible();
  await expect(page.getByRole("group", { name: "Zoom" })).toBeVisible();
  await fotografarEmTodas(page, "documento-versao-anterior");
});

test("com um pedido esperando, a arquivada não é retomada", async ({ browser }) => {
  test.setTimeout(120_000);
  const { projetista: page, codigo, em } = await projetoComProjetista(browser);
  await page.setViewportSize({ width: 1440, height: 900 });
  const prancha = `${codigo}-ARQ-EX-PL-F001`;
  await mandar(page, em("enviar"), [arquivo(`${prancha}-R00.pdf`)]);
  await page.goto(em("enviar"));
  await escolher(page, arquivo(`${prancha}-R01.pdf`));
  await enviarTudo(page, 1);
  await fotografarEmTodas(page, "revisoes-retomar-bloqueada", async () => {
    await page.goto(em("documentos"));
    await linhaDoDocumento(page, prancha).getByRole("link").click();
    const painel = painelDoDocumento(page, "Planta F001");
    await painel.getByRole("tab", { name: "Revisões" }).click();
    await painel.getByRole("button", { name: "Arquivadas (1)" }).click();
    await painel.getByRole("button", { name: "Mais ações da R00" }).click();
    await expect(page.getByRole("menuitem", { name: /^Retomar esta revisão/ })).toBeVisible();
  });
});

test("aprovações sem nada a decidir", async ({ browser }) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  await page.goto(em("aprovacoes"));
  await expect(page.getByText("Nenhum pedido espera decisão", { exact: true })).toBeVisible();
  await fotografarEmTodas(page, "aprovacoes-vazia");
});

test("aprovações com revisão mais nova, conteúdo próprio, devolução anterior e lote", async ({ browser }) => {
  test.setTimeout(300_000);
  const projeto = await projetoComVizinha(browser);
  const { projetista: pedro, coordenador: carla, prancha, em } = projeto;
  const enviar = em("enviar");
  let ordem = 0;
  // Um PDF diferente a cada envio: o sistema recusa repetir o que já está na versão atual.
  const folha = (nome: string) => ({ ...pdf(`${nome} ${(ordem += 1)}`), name: nome });
  const [f1, f2, f3] = ["F001", "F002", "F003"].map(prancha);
  const aprovar = async (codigo: string, titulo: string) => {
    await carla.goto(em("aprovacoes"));
    await abrirItem(carla, codigo);
    await botao(mesa(carla, titulo), "Aprovar").click();
    await expect(itemDaFila(carla, codigo)).toHaveCount(0);
  };

  await enviarEPedir(pedro, enviar, [folha(`${f1}-R00.pdf`), arquivo(`${f1}-R00.dwg`)]);
  await aprovar(f1, "Planta F001, R00");
  await enviarEPedir(pedro, enviar, [folha(`${f1}-R01.pdf`), arquivo(`${f1}-R01.dwg`)], "Escada deslocada para o eixo C");
  await carla.goto(em("aprovacoes"));
  await abrirItem(carla, f1);
  await botao(mesa(carla, "Planta F001, R01"), "Devolver").click();
  await carla.getByLabel("O que precisa ser corrigido").fill("Falta a cota do eixo B.\nRever o selo e o carimbo da folha.");
  await botao(mesa(carla, "Planta F001, R01"), "Devolver").click();
  await expect(itemDaFila(carla, f1)).toHaveCount(0);
  await enviarEPedir(
    pedro,
    enviar,
    [folha(`${f1}-R01.pdf`), arquivo(`${f1}-R01.dwg`)],
    "Escada deslocada para o eixo C, cota do eixo B incluída e selo revisto depois da reunião com a estrutura",
  );
  await enviarEPedir(pedro, enviar, [folha(`${f2}-R00.pdf`)]);
  await enviarEPedir(pedro, enviar, [folha(`${f3}-R00.pdf`)]);
  await tornarCoordenador(projeto, "Pedro Projetista");

  const naMesa = async (aba: string, codigo: string) => {
    await pedro.goto(em(aba));
    await abrirItem(pedro, codigo);
    await expect(pedro.getByRole("group", { name: "Zoom" })).toBeVisible();
  };
  await fotografarEmTodas(pedro, "aprovacoes-mesa-completa", () => naMesa("aprovacoes", f1));
  await fotografarEmTodas(pedro, "aprovacoes-mesa-fim", async () => {
    await naMesa("aprovacoes", f1);
    await mesa(pedro, "Planta F001, R01").getByRole("region", { name: "Arquivos" }).getByRole("button").last().scrollIntoViewIfNeeded();
    await mesa(pedro, "Planta F001, R01").getByRole("region", { name: "Arquivos" }).hover();
    await pedro.mouse.wheel(0, 2_000);
    await expect(pedro.locator("[data-slot=ha-mais-abaixo]")).toHaveCount(0);
  });
  await fotografarEmTodas(pedro, "aprovacoes-mais-nova", () => naMesa("aprovacoes?aba=publicar", f1));
  await fotografarEmTodas(pedro, "aprovacoes-mais-nova-confirmacao", async () => {
    await naMesa("aprovacoes?aba=publicar", f1);
    await botao(pedro, "Publicar").click();
    await expect(dialogo(pedro, "Publicar a R00?")).toBeVisible();
  });
  const abrirPagina = async (codigo: string, rev: string) => {
    await pedro.goto(em("documentos"));
    await linhaDoDocumento(pedro, codigo).getByRole("link").click();
    await pedro.getByRole("link", { name: "Abrir", exact: true }).click();
    await expect(pedro).toHaveURL(/\/documentos\/[\w-]+$/);
    await pedro.goto(`${new URL(pedro.url()).pathname}?rev=${rev}`);
    await expect(pedro.getByRole("group", { name: "Zoom" })).toBeVisible();
  };
  await fotografarEmTodas(pedro, "documento-decidir", () => abrirPagina(f1, "R01"));
  await fotografarEmTodas(pedro, "documento-publicar", () => abrirPagina(f1, "R00"));
  await fotografarEmTodas(pedro, "documentos-inspetor-decidir", async () => {
    await pedro.goto(em("documentos"));
    await linhaDoDocumento(pedro, f2).getByRole("link").click();
    await expect(botao(painelDoDocumento(pedro, "Planta F002"), "Aprovar")).toBeVisible();
  });

  const emLote = async () => {
    await pedro.goto(em("aprovacoes"));
    for (const codigo of [f1, f2, f3]) await caixa(pedro, codigo).check();
    if (await botao(pedro, "Ver resumo").isVisible()) await botao(pedro, "Ver resumo").click();
    await expect(mesa(pedro, "3 pedidos no lote")).toBeVisible();
  };
  await fotografarEmTodas(pedro, "aprovacoes-lote-proprio", emLote);
  await fotografarEmTodas(pedro, "aprovacoes-lote-devolver", async () => {
    await emLote();
    await botao(pedro, "Devolver 3").click();
    await expect(pedro.getByLabel("O que precisa ser corrigido")).toBeVisible();
  });

  await fotografarEmTodas(pedro, "aprovacoes-lote-devolver-confirmacao", async () => {
    await emLote();
    await botao(pedro, "Devolver 3").click();
    await pedro.getByLabel("O que precisa ser corrigido").fill("Selo antigo nas três folhas. Use o carimbo novo da obra.");
    await botao(pedro, "Devolver 3").click();
    await expect(dialogo(pedro, "Devolver 3 pedidos?")).toBeVisible();
  });

  // Com a confirmação aberta, outra pessoa decide um deles.
  await pedro.setViewportSize({ width: 1440, height: 900 });
  await emLote();
  await botao(pedro, "Aprovar 3").click();
  await aprovar(f2, "Planta F002, R00");
  await botao(dialogo(pedro, "Aprovar 3 pedidos?"), "Aprovar 3").click();
  await expect(mesa(pedro, "2 aprovados, 1 não")).toBeVisible();
  await fotografarEmTodas(pedro, "aprovacoes-lote-resultado");
  await expect(abaDaFila(pedro, /^Pedidos/)).toHaveText("Pedidos (0)");
});

test("avisos", async ({ browser }) => {
  test.setTimeout(240_000);
  const { codigo, coordenador, projetista, prancha, em } = await projetoComVizinha(browser);
  await coordenador.goto(em("avisos"));
  await expect(coordenador.getByText("Ainda não há avisos")).toBeVisible();
  await fotografarEmTodas(coordenador, "avisos-vazio");

  const daEstrutura = `${codigo}-EST-EX-PL-F001`;
  const doLote = ["F001", "F002", "F003"].map(prancha);
  await enviarEPedir(projetista, em("enviar"), [...doLote, daEstrutura].map((uma) => `${uma}-R00.dwg`));
  await coordenador.setViewportSize({ width: 1440, height: 900 });
  await coordenador.goto(em("aprovacoes"));
  await abrirItem(coordenador, daEstrutura);
  const pedido = mesa(coordenador, "Planta F001, R00");
  await botao(pedido, "Devolver").click();
  await pedido.getByLabel("O que precisa ser corrigido").fill("Falta a cota do eixo B, e o selo ainda é o antigo.");
  await botao(pedido, "Devolver").click();
  await expect(abaDaFila(coordenador, /^Pedidos/)).toHaveText("Pedidos (3)");
  for (const uma of doLote) await caixa(coordenador, uma).check();
  await botao(mesa(coordenador, "3 pedidos no lote"), "Aprovar 3").click();
  await botao(dialogo(coordenador, "Aprovar 3 pedidos?"), "Aprovar 3").click();
  await expect(abaDaFila(coordenador, /^Pedidos/)).toHaveText("Pedidos (0)");

  await projetista.goto(em("avisos"));
  await expect(projetista.getByText("devolveu o pedido de")).toBeVisible();
  await fotografarEmTodas(projetista, "avisos");
  await fotografarEmTodas(projetista, "avisos-grupo-aberto", async () => {
    await projetista.goto(em("avisos"));
    await projetista.getByRole("button", { name: /aprovou 3 pedidos/ }).click();
    await expect(projetista.getByRole("link", { name: prancha("F003") })).toBeVisible();
  });
  // Um lido e outro não.
  await projetista.getByRole("link", { name: /devolveu o pedido de/ }).click();
  await expect(projetista).toHaveURL(/\?rev=R00$/);
  await projetista.goto(em("avisos?filtro=todos"));
  await expect(projetista.getByText("2 avisos", { exact: true })).toBeVisible();
  await fotografarEmTodas(projetista, "avisos-todos");
  await botao(projetista, "Marcar todos como lidos").click();
  await expect(botao(projetista, "Marcar todos como lidos")).toHaveCount(0);
  await projetista.goto(em("avisos"));
  await expect(projetista.getByText("Nenhum aviso não lido")).toBeVisible();
  await fotografarEmTodas(projetista, "avisos-sem-nao-lidos");
});

test("avisos em páginas, e um grupo já aberto em outra aba", async ({ browser }) => {
  test.setTimeout(240_000);
  const { projetista: page, em } = await projetoComComentarios(browser, 21);
  await fotografarEmTodas(page, "avisos-em-paginas", async () => {
    await page.goto(em("avisos"));
    await expect(page.getByText("1 a 20 de 22 avisos")).toBeVisible();
  });
  await fotografarEmTodas(page, "avisos-em-paginas-fim", async () => {
    await page.goto(em("avisos"));
    await page.getByRole("link", { name: "Próxima página" }).scrollIntoViewIfNeeded();
    await page.getByRole("main").getByRole("list").last().hover();
    await page.mouse.wheel(0, 5_000);
    await expect(page.getByText("1 a 20 de 22 avisos")).toBeInViewport({ ratio: 1 });
  });
  await page.goto(em("avisos"));
  await page.getByRole("button", { name: /21 apontamentos/ }).click();
  const [aba] = await Promise.all([
    page.context().waitForEvent("page"),
    page.getByRole("link", { name: "“Item 21”" }).last().click({ modifiers: ["ControlOrMeta"] }),
  ]);
  await aba.close();
  await expect(page.getByRole("button", { name: /^21 apontamentos/ })).toBeVisible();
  await fotografarEmTodas(page, "avisos-grupo-lido", () => page.getByRole("button", { name: /^21 apontamentos/ }).scrollIntoViewIfNeeded());
});

test("convite com o e-mail enviado, sem ele e de quem já tinha conta", async ({ browser }) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  // O servidor do teste sempre entrega, e cada largura pediria outra conta: as demais situações são escritas na resposta.
  let trocar = (corpo: string) => corpo;
  await page.route(/configuracoes\/membros/, async (rota) => {
    if (rota.request().method() !== "POST") return rota.continue();
    const resposta = await rota.fetch();
    await rota.fulfill({ response: resposta, body: trocar(await resposta.text()) });
  });
  const convidar = (resultado: RegExp) => async () => {
    await page.goto(em("configuracoes/membros"));
    await botao(page, "Convidar").click();
    await page.getByLabel("E-mail").fill(emailNovo());
    await page.getByLabel("Papel").selectOption({ label: "Obra" });
    await botao(page, "Criar convite").click();
    await expect(page.getByRole("group", { name: resultado })).toBeVisible();
  };
  await fotografarEmTodas(page, "convite-email-enviado", convidar(/^E-mail enviado a/));
  trocar = (corpo) => corpo.replace('"emailEnviado":true', '"emailEnviado":false');
  await fotografarEmTodas(page, "convite-email-nao-enviado", convidar(/^O e-mail não foi enviado/));
  trocar = (corpo) => corpo.replace(/"link":"[^"]+"/, '"link":null');
  await fotografarEmTodas(page, "convite-quem-ja-tem-conta", convidar(/já tem conta e entrou/));
});

test("espaço usado acima de 80%", async ({ browser }) => {
  const { id, codigo, coordenador, projetista, em } = await projetoComProjetista(browser);
  // Só reservas: nenhum arquivo é transferido.
  for (let reservado = 0, folha = 100; reservado < ESPACO_TOTAL * 0.8; reservado += TAMANHO_MAXIMO, folha += 1) {
    const arquivo = {
      nome: `${codigo}-ARQ-EX-PL-F${folha}-R00.pdf`,
      tamanho: TAMANHO_MAXIMO,
      sha256: "a".repeat(64),
      md5: "b".repeat(32),
    };
    expect(await chamarAction(projetista, "iniciarEnvio", { projetoId: id, arquivo })).toContain('"ok":true');
  }
  await coordenador.goto(em("configuracoes/projeto"));
  await expect(coordenador.getByText("O espaço está acabando")).toBeVisible();
  await fotografarEmTodas(coordenador, "configuracoes-projeto-espaco-acabando");
});
