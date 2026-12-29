import { expect, test, type Page } from "@playwright/test";
import { emailNovo } from "./apoio/conta";
import { abrirCampo, adicionarCampo, botaoAdicionar, exemplo, tirarDoNome } from "./apoio/nomenclatura";
import {
  abrirDaLista,
  convidarPelaTela,
  criarContaPeloLink,
  criarEquipePelaTela,
  entrarComo,
  irParaAba,
  outraPessoa,
  projetoComCoordenador,
  PROJETO_SEMEADO,
} from "./apoio/projeto";
import { percorrerComTab, sobraNaLargura } from "./apoio/tela";

const ABAS_NOVAS = ["disciplinas", "nomenclatura", "pastas"];
const resultado = (page: Page) => page.getByRole("list", { name: "Resultado de cada campo" }).getByRole("listitem");
const previa = (page: Page) => page.getByRole("list", { name: "Prévia das pastas" });
const primeiroNivel = (page: Page) => previa(page).locator(":scope > li");

async function testarNome(page: Page, nome: string) {
  await page.getByLabel("Nome do arquivo").fill(nome);
  await page.getByRole("button", { name: "Testar nome" }).click();
}

async function salvar(page: Page, botao: string, aviso: string) {
  await page.getByRole("button", { name: botao }).click();
  await expect(page.getByText(aviso, { exact: true })).toBeVisible();
}

test("testar um nome mostra cada campo, e trocar o separador vale antes de salvar (C33)", async ({ browser }) => {
  const { coordenador: page, codigo, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/nomenclatura"));

  await testarNome(page, `${codigo}-ARQ-LG-XX-F1-R00.pdf`);
  await expect(page.getByText("Nome recusado")).toBeVisible();
  await expect(resultado(page)).toHaveCount(6);
  await expect(resultado(page).nth(0)).toContainText("Válido");
  await expect(resultado(page).nth(1)).toContainText("Válido: Arquitetura");
  await expect(resultado(page).nth(2)).toContainText("Válido: Legal");
  await expect(resultado(page).nth(3)).toContainText("Tipo “XX” não existe no padrão");
  await expect(resultado(page).nth(4)).toContainText("Folha “F1” está fora do formato");
  await expect(resultado(page).nth(5)).toContainText("Válido");
  await expect(page.getByText("A fase Legal não está prevista para Arquitetura.")).toBeVisible();
  await expect(page.getByText("Arquitetura está sem equipe: ninguém pode enviar.")).toBeVisible();

  const comHifen = `${codigo}-ARQ-EX-PL-F001-R00`;
  await testarNome(page, comHifen);
  await expect(page.getByText("Nome aceito")).toBeVisible();

  await page.getByLabel("Sublinhado (_)").check();
  await expect(exemplo(page)).toHaveText(comHifen.replaceAll("-", "_"));
  await expect(page.getByText("Nome aceito")).toHaveCount(0);
  await expect(page.getByLabel("Nome do arquivo")).toHaveValue(comHifen);
  await page.getByRole("button", { name: "Testar nome" }).click();
  await expect(page.getByText("O padrão tem 6 campos, e este nome tem 1.")).toBeVisible();
  await testarNome(page, comHifen.replaceAll("-", "_"));
  await expect(page.getByText("Nome aceito")).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Hífen (-)")).toBeChecked();
});

test("um campo extra salvo continua no padrão e aparece no exemplo (C34)", async ({ browser }) => {
  const { coordenador: page, codigo, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/nomenclatura"));
  await expect(exemplo(page)).toHaveText(`${codigo}-ARQ-EX-PL-F001-R00`);

  await adicionarCampo(page, "Campo extra");
  await expect(page.getByLabel("Nome do campo")).toBeFocused();
  await page.getByLabel("Nome do campo").fill("Bloco");
  await page.getByRole("button", { name: "Salvar padrão" }).click();
  await expect(page.getByLabel("Códigos aceitos")).toHaveAccessibleDescription(/Informe ao menos um código para Bloco\./);
  await expect(page.getByLabel("Códigos aceitos")).toBeFocused();
  await expect(page.getByLabel("Nome do campo")).toHaveValue("Bloco");

  await page.getByLabel("Códigos aceitos").fill("A, B");
  const subir = page.getByRole("button", { name: "Mover Bloco para antes" });
  await subir.press("Enter");
  await expect(subir).toBeFocused();
  await subir.press("Enter");
  const comBloco = `${codigo}-ARQ-EX-PL-A-F001-R00`;
  await expect(exemplo(page)).toHaveText(comBloco);
  await salvar(page, "Salvar padrão", "Padrão salvo");
  await expect(page.getByText("Versão 2 do padrão.")).toBeVisible();

  await page.reload();
  await expect(exemplo(page)).toHaveText(comBloco);
  await abrirCampo(page, "Bloco");
  await expect(page.getByLabel("Nome do campo")).toHaveValue("Bloco");
  await expect(page.getByLabel("Códigos aceitos")).toHaveValue("A, B");
  await testarNome(page, comBloco.replace("-A-", "-B-"));
  await expect(resultado(page)).toHaveCount(7);
  await expect(page.getByText("Nome aceito")).toBeVisible();

  await tirarDoNome(page);
  await expect(botaoAdicionar(page)).toBeFocused();
  await salvar(page, "Salvar padrão", "Padrão salvo");
  await expect(page.getByText("Versão 3 do padrão.")).toBeVisible();
});

test("um código repetido entre os tipos é apontado na linha dele, mesmo depois de remover outra", async ({
  browser,
}) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/nomenclatura"));
  await abrirCampo(page, "Tipo");
  await page.getByRole("button", { name: "Remover o tipo Planta" }).click();
  await page.getByLabel("Código 3", { exact: true }).fill("CT");
  await page.getByRole("button", { name: "Salvar padrão" }).click();
  await expect(page.getByLabel("Código 3", { exact: true })).toHaveAccessibleDescription(/O código CT está repetido/);
  await expect(page.getByLabel("Código 3", { exact: true })).toBeFocused();

  await abrirCampo(page, "Folha");
  await testarNome(page, "qualquer");
  await expect(page.getByRole("complementary").getByRole("alert")).toContainText("Corrija o padrão antes de testar.");
  await expect(page.getByLabel("Código 3", { exact: true })).toBeVisible();
});

test("quem salva sobre uma versão antiga é avisado, e a mudança da outra pessoa permanece", async ({ browser }) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  const outraAba = await page.context().newPage();
  for (const tela of [page, outraAba]) await tela.goto(em("configuracoes/nomenclatura"));
  await outraAba.getByLabel("Sublinhado (_)").check();
  await salvar(outraAba, "Salvar padrão", "Padrão salvo");

  await page.getByLabel("Executivo", { exact: true }).fill("XE");
  await page.getByRole("button", { name: "Salvar padrão" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Outra pessoa mudou o padrão de nomes.");
  await expect(page.getByLabel("Executivo", { exact: true })).toHaveValue("XE");
  await page.reload();
  await expect(page.getByLabel("Sublinhado (_)")).toBeChecked();
});

test("a ordem e as fases mudam a prévia na hora, e o que foi salvo permanece (C35)", async ({ browser }) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/pastas"));
  await expect(primeiroNivel(page)).toHaveCount(7);
  const arquitetura = primeiroNivel(page).filter({ hasText: "Arquitetura" });
  await expect(arquitetura.getByRole("listitem")).toHaveText([
    "Estudo preliminar",
    "Anteprojeto",
    "Pré-executivo",
    "Executivo",
  ]);

  await page.getByLabel("Legal em Arquitetura").check();
  await page.getByLabel("Anteprojeto em Arquitetura").uncheck();
  const fasesDeArquitetura = ["Estudo preliminar", "Legal", "Pré-executivo", "Executivo"];
  await expect(arquitetura.getByRole("listitem")).toHaveText(fasesDeArquitetura);

  await page.getByLabel("Fase, depois disciplina").check();
  const legal = primeiroNivel(page).filter({ hasText: "Legal" });
  const conferir = async () => {
    await expect(primeiroNivel(page)).toHaveCount(5);
    await expect(legal.getByRole("listitem")).toHaveText(["ARQArquitetura"]);
  };
  await conferir();
  await salvar(page, "Salvar pastas", "Pastas salvas");
  await conferir();

  await page.reload();
  await expect(page.getByLabel("Fase, depois disciplina")).toBeChecked();
  await expect(page.getByLabel("Legal em Arquitetura")).toBeChecked();
  await expect(page.getByLabel("Anteprojeto em Arquitetura")).not.toBeChecked();
  await conferir();

  for (const fase of fasesDeArquitetura) await page.getByLabel(`${fase} em Arquitetura`, { exact: true }).uncheck();
  await page.getByRole("button", { name: "Salvar pastas" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Marque ao menos uma fase para Arquitetura");
});

test("as fases que a obra recebe persistem, com o aviso do alcance e erro se nenhuma ficar marcada (C36)", async ({
  browser,
}) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/pastas"));
  const obra = page.getByRole("group", { name: "Fases que a obra recebe" });
  await expect(obra.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await expect(obra.getByLabel("Executivo", { exact: true })).toBeChecked();
  await expect(obra).toContainText("A mudança também alcança o que já foi publicado");

  await obra.getByLabel("Pré-executivo").check();
  await salvar(page, "Salvar pastas", "Pastas salvas");
  await page.reload();
  await expect(obra.getByLabel("Pré-executivo")).toBeChecked();
  await expect(obra.getByLabel("Executivo", { exact: true })).toBeChecked();

  await obra.getByLabel("Pré-executivo").uncheck();
  await obra.getByLabel("Executivo", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Salvar pastas" }).click();
  await expect(obra).toHaveAccessibleDescription(/Marque ao menos uma fase para a obra receber\./);
  await expect(obra).toBeFocused();
  await page.reload();
  await expect(obra.getByLabel("Pré-executivo")).toBeChecked();
});

test("o coordenador vê as sete abas; os outros papéis e o administrador não membro recebem 404 nas novas (C37)", async ({
  browser,
}) => {
  const { coordenador, admin, nome, em } = await projetoComCoordenador(browser);
  await coordenador.goto(em("configuracoes/projeto"));
  const abas = (page: Page) => page.getByRole("navigation", { name: "Configurações" }).getByRole("link");
  await expect(abas(coordenador)).toHaveText([
    "Projeto",
    "Disciplinas",
    "Equipes",
    "Membros",
    "Permissões",
    "Nomenclatura",
    "Pastas",
  ]);
  for (const aba of ABAS_NOVAS) expect((await coordenador.goto(em(`configuracoes/${aba}`)))?.status(), aba).toBe(200);

  await irParaAba(coordenador, "Equipes");
  await criarEquipePelaTela(coordenador, "Estrutura", ["EST"]);
  await irParaAba(coordenador, "Membros");
  for (const papel of ["Projetista", "Obra", "Leitor"]) {
    const equipe = papel === "Projetista" ? "Estrutura" : undefined;
    const link = await convidarPelaTela(coordenador, { email: emailNovo(), papel, equipe });
    const pessoa = await outraPessoa(browser);
    await criarContaPeloLink(pessoa, link!, `Pessoa ${papel}`);
    // Com acesso ao projeto: o 404 abaixo é da aba, e não de quem nem é membro.
    await abrirDaLista(pessoa, nome);
    for (const aba of ABAS_NOVAS) {
      expect((await pessoa.goto(em(`configuracoes/${aba}`)))?.status(), `${papel} em ${aba}`).toBe(404);
    }
  }

  await admin.goto(em("configuracoes/equipes"));
  await expect(abas(admin)).toHaveText(["Projeto", "Equipes", "Membros"]);
  await expect(admin.getByRole("link", { name: "Falta uma disciplina?" })).toHaveCount(0);
  for (const aba of ABAS_NOVAS) expect((await admin.goto(em(`configuracoes/${aba}`)))?.status(), aba).toBe(404);
});

test("as três abas novas funcionam só com o teclado, com foco visível (C37)", async ({ page }) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  const controles = page.locator(
    "a:visible, button:visible, select:visible, input:not([type=radio]):visible, input[type=radio]:checked:visible",
  );
  for (const aba of ABAS_NOVAS) {
    await page.goto(`/p/${id}/configuracoes/${aba}`);
    await expect(page.getByRole("heading", { name: "Configurações" })).toBeVisible();
    await percorrerComTab(page, aba, controles);
  }

  await page.goto(`/p/${id}/configuracoes/disciplinas`);
  await page.getByRole("button", { name: "Cadastrar disciplinas" }).press("Enter");
  const painel = page.getByRole("complementary", { name: "Cadastrar disciplinas" });
  await expect(painel.getByRole("heading")).toBeFocused();
  await painel.getByRole("button", { name: "Adicionar linha" }).press("Enter");
  await page.keyboard.type("DRE");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Drenagem");
  await expect(painel.getByRole("group", { name: "Linha 2" }).getByLabel("Nome")).toHaveValue("Drenagem");
  await page.keyboard.press("Escape");
  await expect(painel).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cadastrar disciplinas" })).toBeFocused();
});

test("as abas novas cabem em 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  for (const aba of ABAS_NOVAS) {
    await page.goto(`/p/${id}/configuracoes/${aba}`);
    await expect(page.getByRole("heading", { name: "Configurações" })).toBeVisible();
    expect(await sobraNaLargura(page), aba).toBe(0);
  }
});
