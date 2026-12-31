import { expect, test, type Page } from "@playwright/test";
import { abrirEnvio, arquivo, enviarTudo, escolher } from "./apoio/envio";
import { abrirCampo, adicionarCampo, botaoAdicionar, opcaoDoMenu } from "./apoio/nomenclatura";
import { irParaAba, projetoComCoordenador, projetoComProjetista } from "./apoio/projeto";

const TROCA = "a equipe que recebe a disciplina passa a vê-lo, e a que a perde deixa de vê-lo";
const ANTES_DO_PRIMEIRO = "depois do primeiro arquivo enviado, eles não mudam mais";

const painel = (page: Page, nome: string) => page.getByRole("complementary", { name: nome });
const abrirPainel = (page: Page, nome: string) => page.getByRole("button", { name: nome, exact: true }).click();
const ajustes = (page: Page, campo: string) => page.getByRole("region", { name: campo });

type Projeto = Awaited<ReturnType<typeof projetoComProjetista>>;

/** De Arquitetura, no Executivo, com o tipo PL. */
async function enviarUm({ projetista, codigo }: Projeto) {
  await abrirEnvio(projetista);
  await escolher(projetista, arquivo(`${codigo}-ARQ-EX-PL-F001-R00.pdf`));
  await enviarTudo(projetista, 1);
}

test("com documentos, a disciplina mostra por que o código e a exclusão estão travados (C64)", async ({ browser }) => {
  const projeto = await projetoComProjetista(browser);
  const { coordenador: page, em } = projeto;
  await enviarUm(projeto);
  await page.goto(em("configuracoes/disciplinas"));

  await abrirPainel(page, "Arquitetura");
  const arquitetura = painel(page, "Arquitetura");
  const codigo = arquitetura.getByLabel("Código");
  await expect(codigo).toHaveJSProperty("readOnly", true);
  await expect(codigo).toHaveAccessibleDescription(/já tem documentos enviados, e o código faz parte do nome deles/);
  const excluir = arquitetura.getByRole("button", { name: "Excluir disciplina" });
  await expect(excluir).toBeDisabled();
  await expect(excluir).toHaveAccessibleDescription(/já tem documentos enviados e não pode ser excluída/);
  await excluir.focus();
  await expect(excluir).toBeFocused();

  await arquitetura.getByLabel("Nome").fill("Arquitetura e urbanismo");
  await arquitetura.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Disciplina salva")).toBeVisible();

  await abrirPainel(page, "Estrutura");
  await expect(painel(page, "Estrutura").getByLabel("Código")).toBeEditable();
  await expect(painel(page, "Estrutura").getByRole("button", { name: "Excluir disciplina" })).toBeEnabled();
});

test("com documentos, a nomenclatura trava só o que identifica as pranchas, e o resto salva (C64)", async ({
  browser,
}) => {
  const projeto = await projetoComProjetista(browser);
  const { coordenador: page, em } = projeto;
  await page.goto(em("configuracoes/nomenclatura"));
  await expect(page.getByText(ANTES_DO_PRIMEIRO)).toBeVisible();
  await enviarUm(projeto);
  await page.reload();
  await expect(page.getByText(ANTES_DO_PRIMEIRO)).toHaveCount(0);

  await abrirCampo(page, "Tipo");
  const tipo = ajustes(page, "Tipo");
  const tirar = tipo.getByRole("button", { name: "Tirar do nome" });
  await expect(tirar).toBeDisabled();
  await expect(tirar).toHaveAccessibleDescription(/já tem documentos enviados/);
  await tirar.focus();
  await page.keyboard.press("Enter");
  await expect(tipo).toBeVisible();
  const planta = tipo.getByLabel("Código 1");
  await expect(planta).toHaveValue("PL");
  await expect(planta).toHaveJSProperty("readOnly", true);
  await expect(planta).toHaveAccessibleDescription(/O tipo PL está em documentos já enviados/);
  await expect(tipo.getByRole("button", { name: "Remover o tipo Planta" })).toBeDisabled();
  await expect(tipo.getByLabel("Código 2")).toBeEditable();
  await tipo.getByRole("button", { name: "Remover o tipo Corte" }).click();

  await abrirCampo(page, "Folha");
  for (const campo of ["Letras antes do número", "Quantidade de dígitos"]) {
    const controle = ajustes(page, "Folha").getByLabel(campo);
    await expect(controle).toHaveJSProperty("readOnly", true);
    await expect(controle).toHaveAccessibleDescription(/formato da folha faz parte da identificação/);
  }

  await botaoAdicionar(page).focus();
  await page.keyboard.press("Enter");
  const extra = opcaoDoMenu(page, "Campo extra");
  await expect(extra).toBeDisabled();
  await expect(extra).toContainText("já tem documentos enviados");
  await page.keyboard.press("End");
  await expect(extra).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(ajustes(page, "Campo extra")).toHaveCount(0);

  await adicionarCampo(page, "Descrição");
  await page.getByRole("button", { name: "Salvar padrão" }).click();
  await expect(page.getByText("Padrão salvo")).toBeVisible();
});

test("o primeiro documento chega com a Nomenclatura aberta: a recusa traz o motivo, e dá para desfazer (C64)", async ({
  browser,
}) => {
  const projeto = await projetoComProjetista(browser);
  const { coordenador: page, em } = projeto;
  await page.goto(em("configuracoes/nomenclatura"));
  await abrirCampo(page, "Folha");
  await enviarUm(projeto);

  const digitos = ajustes(page, "Folha").getByLabel("Quantidade de dígitos");
  await digitos.selectOption("4");
  await page.getByRole("button", { name: "Salvar padrão" }).click();
  await expect(digitos).toHaveAccessibleDescription(/já tem documentos enviados/);

  await expect(page.getByText(ANTES_DO_PRIMEIRO)).toHaveCount(0);
  await digitos.selectOption("3");
  await expect(digitos).toHaveJSProperty("readOnly", true);
});

test("com documentos, a fase não pode ser desmarcada em Pastas, e as outras seguem livres (C64)", async ({ browser }) => {
  const projeto = await projetoComProjetista(browser);
  const { coordenador: page, em } = projeto;
  await page.goto(em("configuracoes/pastas"));
  const executivo = page.getByLabel("Executivo em Arquitetura", { exact: true });
  await expect(executivo).toBeEnabled();
  await enviarUm(projeto);
  await page.reload();

  await expect(executivo).toBeDisabled();
  await expect(executivo).toHaveAccessibleDescription(/já têm documentos enviados e não podem ser desmarcadas/);
  await expect(page.getByText("As fases com cadeado já têm documentos enviados")).toBeVisible();
  await executivo.focus();
  await page.keyboard.press("Space");
  await expect(executivo).toBeChecked();

  await expect(page.getByLabel("Executivo em Estrutura", { exact: true })).toBeEnabled();
  await page.getByLabel("Legal em Arquitetura").check();
  await page.getByRole("button", { name: "Salvar pastas" }).click();
  await page.reload();
  await expect(page.getByLabel("Legal em Arquitetura")).toBeChecked();
  await expect(executivo).toBeChecked();
});

test("trocar a equipe da disciplina avisa, em Disciplinas e em Equipes, que o WIP muda de mãos (C64)", async ({
  browser,
}) => {
  const projeto = await projetoComProjetista(browser);
  const { coordenador: page, admin, em } = projeto;
  await page.goto(em("configuracoes/disciplinas"));
  await abrirPainel(page, "Arquitetura");
  const aviso = page.getByRole("status").filter({ hasText: TROCA });
  await expect(aviso).toHaveCount(0);
  await painel(page, "Arquitetura").getByLabel("Equipe").selectOption({ label: "Sem equipe" });
  await expect(aviso).toBeVisible();
  await painel(page, "Arquitetura").getByLabel("Equipe").selectOption({ label: "Projetos" });
  await expect(aviso).toHaveCount(0);

  /** Só o texto que a pessoa lê e os dados que a página traz, sem o que muda a cada resposta. */
  const lidoPeloAdministrador = async () => {
    const respostas = [];
    for (const aba of ["equipes", "projeto", "membros"]) {
      await admin.goto(em(`configuracoes/${aba}`));
      const texto = await admin.getByRole("main").innerText();
      // O total de todos os projetos muda a cada envio, também com os dos outros testes.
      const espaco = aba === "projeto" ? await admin.getByRole("region", { name: "Espaço usado" }).innerText() : "";
      if (aba === "projeto") expect(espaco).toContain("de 10 GB");
      respostas.push(texto.replace(espaco, ""));
      expect(await admin.content(), aba).not.toMatch(/documentos? (já )?enviado|fasesPorDisciplina|travaDoCodigo|formatosAceitos/);
    }
    await admin.goto(em("configuracoes/equipes"));
    await abrirPainel(admin, "Projetos");
    await painel(admin, "Projetos").getByLabel("Arquitetura").uncheck();
    await expect(admin.getByRole("status").filter({ hasText: TROCA })).toBeVisible();
    respostas.push(await painel(admin, "Projetos").innerText());
    return respostas;
  };
  const antes = await lidoPeloAdministrador();
  await enviarUm(projeto);
  expect(await lidoPeloAdministrador()).toEqual(antes);

  await painel(admin, "Projetos").getByRole("button", { name: "Salvar" }).click();
  await expect(admin.getByText("Equipe salva")).toBeVisible();
});

test("a coordenação escolhe os formatos, e a mudança vale para o próximo envio (C43)", async ({ browser }) => {
  const { coordenador: page, projetista, codigo, em } = await projetoComProjetista(browser);
  await page.goto(em("configuracoes/projeto"));
  await expect(page.getByRole("region", { name: "Espaço usado" })).toContainText("de 10 GB");
  await expect(page.getByRole("meter", { name: "Espaço usado" })).toBeVisible();
  await expect(page.getByText("Cada arquivo pode ter até 500 MB.")).toBeVisible();

  const formatos = page.getByRole("group", { name: "Formatos aceitos" });
  const atualizar = page.getByRole("button", { name: "Atualizar formatos" });
  await expect(formatos.getByRole("checkbox", { checked: true })).toHaveCount(9);
  for (const marcado of (await formatos.getByRole("checkbox", { checked: true }).all()).reverse()) await marcado.uncheck();
  await atualizar.click();
  await expect(page.getByText("Marque ao menos um formato.")).toBeVisible();

  await formatos.getByLabel("SKP").check();
  await atualizar.click();
  await expect(page.getByText("Formatos atualizados")).toBeVisible();
  await page.reload();
  await expect(formatos.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await expect(formatos.getByLabel("SKP")).toBeChecked();

  await abrirEnvio(projetista);
  await escolher(projetista, arquivo(`${codigo}-ARQ-EX-PL-F001-R00.skp`), arquivo(`${codigo}-ARQ-EX-PL-F002-R00.pdf`));
  await expect(projetista.getByRole("main").getByRole("heading", { level: 2 })).toHaveText("1 pronto, 1 com problema");
});

test("sem documentos, Disciplinas, Nomenclatura e Pastas continuam livres (C64)", async ({ browser }) => {
  const { coordenador: page, em } = await projetoComCoordenador(browser);
  await page.goto(em("configuracoes/disciplinas"));
  await abrirPainel(page, "Arquitetura");
  await expect(painel(page, "Arquitetura").getByLabel("Código")).toBeEditable();
  await irParaAba(page, "Nomenclatura");
  await abrirCampo(page, "Tipo");
  await expect(page.getByRole("button", { name: "Tirar do nome" })).toBeEnabled();
  await irParaAba(page, "Pastas");
  await expect(page.getByLabel("Executivo em Arquitetura", { exact: true })).toBeEnabled();
  await expect(page.getByText(/cadeado/)).toHaveCount(0);
});
