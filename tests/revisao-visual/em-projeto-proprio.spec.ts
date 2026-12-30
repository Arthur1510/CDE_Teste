import { expect, test, type Page } from "@playwright/test";
import { chamarAction } from "../e2e/apoio/action";
import { emailNovo } from "../e2e/apoio/conta";
import { linhaDoDocumento, pastas } from "../e2e/apoio/documentos";
import { arquivo, enviarTudo, escolher } from "../e2e/apoio/envio";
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
