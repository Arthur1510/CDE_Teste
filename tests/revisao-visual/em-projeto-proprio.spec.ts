import { expect, test, type Page } from "@playwright/test";
import { chamarAction } from "../e2e/apoio/action";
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
