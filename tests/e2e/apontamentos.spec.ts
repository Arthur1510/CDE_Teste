import { expect, test, type Browser, type Page, type Route } from "@playwright/test";
import { imagemDeTeste } from "@/infra/local/apontamentos-de-teste";
import {
  abrirItem,
  abrirSoComOEsqueleto,
  botao,
  convidar,
  enviarEPedir,
  mesa,
  NO_COMPUTADOR,
} from "./apoio/aprovacoes";
import { escolher, enviarTudo, naoPedirAprovacao } from "./apoio/envio";
import { abrirPeloInspetor, esperarDesenho, pdf } from "./apoio/pagina-do-documento";
import {
  abrirDaLista,
  criarEquipePelaTela,
  entrarComo,
  itensDoMenu,
  PROJETO_SEMEADO,
  projetoComCoordenador,
  projetoNaLista,
} from "./apoio/projeto";

test.use({ viewport: NO_COMPUTADOR });

const itemApontamentos = (page: Page) => itensDoMenu(page).filter({ hasText: "Apontamentos" });
const painelLateral = (page: Page, nome?: string | RegExp) =>
  nome ? page.getByRole("complementary", { name: nome }) : page.getByRole("complementary").first();

function pngDeTeste(nome: string) {
  return {
    name: nome,
    mimeType: "image/png",
    buffer: imagemDeTeste(nome),
  };
}

/** Projeto com Coordenador e 3 equipes independentes: Arquitetura (ARQ), Estrutura (EST) e Hidrossanitário (HID). */
async function projetoComTresEquipes(browser: Browser) {
  const projeto = await projetoComCoordenador(browser);
  const { coordenador, em } = projeto;
  await coordenador.setViewportSize(NO_COMPUTADOR);

  await coordenador.goto(em("configuracoes/equipes"));
  await criarEquipePelaTela(coordenador, "Arquitetura", ["Arquitetura"]);
  await criarEquipePelaTela(coordenador, "Estrutura", ["Estrutura"]);
  await criarEquipePelaTela(coordenador, "Hidrossanitário", ["Hidrossanitário"]);

  const arq = await convidar(browser, projeto, {
    chamada: "Ana Arquiteta",
    papel: "Projetista",
    equipe: "Arquitetura",
  });
  const est = await convidar(browser, projeto, {
    chamada: "Eduardo Estrutural",
    papel: "Projetista",
    equipe: "Estrutura",
  });
  const hid = await convidar(browser, projeto, {
    chamada: "Helena Hidráulica",
    papel: "Projetista",
    equipe: "Hidrossanitário",
  });

  return {
    ...projeto,
    arq,
    est,
    hid,
    pranchaArq: (folha: string, fase = "EX") => `${projeto.codigo}-ARQ-${fase}-PL-${folha}`,
  };
}

test("criar apontamento avulso com equipes específicas e imagem, alterar equipes visíveis e validar acesso real (C37, C39)", async ({
  browser,
}) => {
  test.slow();
  const { coordenador, arq, est, hid, em } = await projetoComTresEquipes(browser);

  // Coordenador cria apontamento avulso de ARQ visível apenas para Arquitetura (da disciplina) e Estrutura
  await coordenador.goto(em("apontamentos"));
  await botao(coordenador, "Novo apontamento").first().click();
  const painel = painelLateral(coordenador, "Novo apontamento");
  await expect(painel).toBeVisible();

  await painel.getByLabel("Disciplina", { exact: true }).selectOption({ label: "ARQ · Arquitetura (Arquitetura)" });
  await painel.getByRole("radio", { name: /Equipes escolhidas/ }).check();
  await painel.getByRole("checkbox", { name: /Estrutura/ }).check();
  await expect(painel.getByRole("checkbox", { name: /Hidrossanitário/ })).not.toBeChecked();

  // Anexa imagem (upload em 2 fases após criar)
  await painel.locator('input[type="file"]').setInputFiles(pngDeTeste("c37-avulso.png"));
  await expect(painel.getByRole("list", { name: "Imagens para anexar" }).getByRole("listitem")).toHaveCount(1);

  await painel.getByLabel("Título").fill("Definir cota do forro da recepção");
  await painel.getByLabel("Descrição (opcional)").fill("Compatibilizar pé-direito entre arquitetura e estrutura.");
  await painel.getByLabel("Pavimento").fill("Térreo");
  await painel.getByLabel("Local (opcional)").fill("Recepção");
  await painel.getByLabel("Responsável").selectOption({ label: "Ana Arquiteta (Arquitetura)" });
  await painel.getByLabel("Prazo").fill("2027-08-20");
  await painel.getByLabel("Prioridade").selectOption("ALTA");

  await botao(painel, "Criar apontamento").click();
  const detalhe = painelLateral(coordenador, "Definir cota do forro da recepção");
  await expect(detalhe).toBeVisible({ timeout: 20_000 });
  await expect(detalhe.getByText("Quem vê:")).toBeVisible();
  await expect(detalhe.getByRole("region", { name: "Visibilidade do apontamento" })).toContainText("Estrutura");
  await expect(detalhe.getByRole("region", { name: "Visibilidade do apontamento" })).not.toContainText("Hidrossanitário");
  await expect(detalhe.getByRole("list", { name: "Galeria de imagens do apontamento" }).getByRole("listitem")).toHaveCount(1);

  const apontamentoId = new URL(coordenador.url()).searchParams.get("apontamento");
  expect(apontamentoId).toBeTruthy();

  // C37: Equipe marcada (Estrutura) e equipe da disciplina (Arquitetura) veem; não marcada (Hidrossanitário) não vê
  for (const pessoa of [arq, est]) {
    await pessoa.goto(em("apontamentos"));
    await expect(pessoa.getByRole("link", { name: "Definir cota do forro da recepção" })).toBeVisible();
  }
  await hid.goto(em("apontamentos"));
  await expect(hid.getByText("Ainda não há apontamentos")).toBeVisible();
  await hid.goto(em(`apontamentos?apontamento=${apontamentoId}`));
  await expect(painelLateral(hid, "Apontamento não encontrado")).toBeVisible();

  // C39: Equipe da disciplina altera visibilidade: adiciona Hidrossanitário e remove Estrutura
  await arq.goto(em(`apontamentos?apontamento=${apontamentoId}`));
  const detalheArq = painelLateral(arq, "Definir cota do forro da recepção");
  await detalheArq.getByRole("region", { name: "Visibilidade do apontamento" }).getByRole("button", { name: "Alterar" }).click();
  await expect(detalheArq.getByRole("heading", { name: "Alterar quem vê" })).toBeVisible();
  await detalheArq.getByRole("checkbox", { name: /Estrutura/ }).uncheck();
  await detalheArq.getByRole("checkbox", { name: /Hidrossanitário/ }).check();
  await botao(detalheArq, "Salvar visibilidade").click();

  await expect(detalheArq.getByRole("region", { name: "Visibilidade do apontamento" })).toContainText("Hidrossanitário");
  await expect(detalheArq.getByRole("region", { name: "Visibilidade do apontamento" })).not.toContainText("Estrutura");

  // Acesso real atualizado imediatamente: Hidrossanitário vê, Estrutura deixa de ver
  await hid.goto(em("apontamentos"));
  await expect(hid.getByRole("link", { name: "Definir cota do forro da recepção" })).toBeVisible();

  await est.goto(em("apontamentos"));
  await expect(est.getByText("Ainda não há apontamentos")).toBeVisible();
  await est.goto(em(`apontamentos?apontamento=${apontamentoId}`));
  await expect(painelLateral(est, "Apontamento não encontrado")).toBeVisible();
});

test("vincular prancha posterior em apontamento avulso e marcar pino no PDF com destaque bidirecional (C38)", async ({
  browser,
}) => {
  test.slow();
  const { coordenador, arq, em, pranchaArq } = await projetoComTresEquipes(browser);
  const codigo = pranchaArq("F001");

  // Envia prancha PDF de ARQ e compartilha para poder vincular a apontamento visível a todas as equipes
  await enviarEPedir(arq, em("enviar"), [pdf(`${codigo}-R00.pdf`)]);
  await coordenador.goto(em("aprovacoes"));
  await abrirItem(coordenador, codigo);
  await botao(mesa(coordenador, "Planta F001, R00"), "Aprovar").click();
  await expect(coordenador.getByText("Nenhum pedido espera decisão")).toBeVisible();

  // Cria apontamento avulso de ARQ
  await arq.goto(em("apontamentos"));
  await botao(arq, "Novo apontamento").first().click();
  const form = painelLateral(arq, "Novo apontamento");
  await form.getByLabel("Disciplina", { exact: true }).selectOption({ label: "ARQ · Arquitetura (Arquitetura)" });
  await form.getByLabel("Título").fill("Ajustar sentido de abertura da porta corta-fogo");
  await form.getByLabel("Pavimento").fill("Térreo");
  await form.getByLabel("Responsável").selectOption({ label: "Ana Arquiteta (Arquitetura)" });
  await form.getByLabel("Prazo").fill("2027-09-10");
  await botao(form, "Criar apontamento").click();

  const detalhe = painelLateral(arq, "Ajustar sentido de abertura da porta corta-fogo");
  await expect(detalhe).toBeVisible();
  await expect(detalhe.getByText("Apontamento avulso (sem prancha vinculada)")).toBeVisible();

  // Vincula a prancha posterior
  await botao(detalhe, "Vincular prancha").click();
  await expect(detalhe.getByRole("heading", { name: "Vincular prancha" })).toBeVisible();
  await detalhe.getByLabel("Documento").selectOption({ index: 1 });
  await expect(detalhe.getByLabel("Revisão")).toContainText("R00");
  await botao(detalhe, "Vincular prancha").click();
  await expect(detalhe.getByRole("link", { name: "Abrir na prancha" })).toBeVisible();

  // Abre a prancha vinculada e marca o pino no PDF
  await detalhe.getByRole("link", { name: "Abrir na prancha" }).click();
  await esperarDesenho(arq);
  await expect(arq.getByRole("tab", { name: "Apontamentos (1)" })).toHaveAttribute("aria-selected", "true");

  await botao(arq, "Marcar ponto no PDF").click();
  await expect(arq.getByText("Clique na prancha para marcar o ponto")).toBeVisible();

  const camada = arq.locator('[data-pagina-marcas="1"]');
  await expect(camada).toBeVisible();
  const box = (await camada.boundingBox())!;
  await camada.click({ position: { x: box.width * 0.45, y: box.height * 0.5 } });

  const pino = arq.locator("[data-marca-id]").first();
  await expect(pino).toBeVisible({ timeout: 15_000 });
  await expect(pino).toHaveAttribute("aria-pressed", "true");

  // Destaque bidirecional pino ↔ item na aba Apontamentos
  await arq.getByRole("button", { name: /^Todos os apontamentos/ }).click();
  await expect(pino).toHaveAttribute("aria-pressed", "false");

  // Clicar no pino seleciona o item na aba e ativa o pino
  await pino.click();
  await expect(pino).toHaveAttribute("aria-pressed", "true");
  await expect(arq.getByRole("heading", { level: 2, name: "Ajustar sentido de abertura da porta corta-fogo" })).toBeVisible();

  // Voltar para a lista e clicar no item da aba destaca o pino novamente
  await arq.getByRole("button", { name: /^Todos os apontamentos/ }).click();
  await expect(pino).toHaveAttribute("aria-pressed", "false");
  await arq
    .getByRole("list", { name: "Apontamentos deste documento" })
    .getByRole("button", { name: /Ajustar sentido de abertura da porta corta-fogo/ })
    .click();
  await expect(pino).toHaveAttribute("aria-pressed", "true");
});

test("criar apontamento direto no PDF em revisão WIP (pino + imagem + travado em Interno) e recarregar URL (C40)", async ({
  browser,
}) => {
  test.slow();
  const { arq, em, pranchaArq } = await projetoComTresEquipes(browser);
  const codigo = pranchaArq("F002");

  // Envia PDF em WIP sem pedir aprovação
  await arq.goto(em("enviar"));
  await escolher(arq, pdf(`${codigo}-R00.pdf`));
  await naoPedirAprovacao(arq);
  await enviarTudo(arq, 1);

  await arq.goto(em("documentos"));
  await abrirPeloInspetor(arq, codigo, "Planta F002");
  await esperarDesenho(arq);

  await arq.getByRole("tab", { name: "Apontamentos (0)" }).click();
  await botao(arq, "Novo apontamento").click();

  // Visibilidade obrigatoriamente travada em Interno enquanto WIP
  await expect(arq.getByText(/Enquanto a revisão estiver em WIP, o apontamento fica interno/i)).toBeVisible();

  // Marca o pino diretamente no PDF
  await botao(arq, "Marcar ponto no PDF").click();
  const camada = arq.locator('[data-pagina-marcas="1"]');
  const box = (await camada.boundingBox())!;
  await camada.click({ position: { x: box.width * 0.6, y: box.height * 0.4 } });
  await expect(arq.getByText(/Ponto marcado \(pág\. 1\)/)).toBeVisible();

  // Seleciona imagem e preenche campos
  const aside = arq.getByRole("complementary");
  await aside.locator('input[type="file"]').setInputFiles(pngDeTeste("c40-wip.png"));
  await aside.getByLabel("Título").fill("Conferir cota interna do banheiro");
  await aside.getByLabel("Pavimento").fill("Pavimento tipo");
  await aside.getByLabel("Responsável").selectOption({ label: "Ana Arquiteta (Arquitetura)" });
  await aside.getByLabel("Prazo").fill("2027-09-15");
  await botao(aside, "Criar apontamento").click();

  const pino = arq.locator("[data-marca-id]").first();
  await expect(pino).toBeVisible({ timeout: 20_000 });
  await expect(aside.getByRole("heading", { level: 2, name: "Conferir cota interna do banheiro" })).toBeVisible();
  await expect(aside.getByRole("list", { name: "Galeria de imagens do apontamento" }).getByRole("listitem")).toHaveCount(1);

  // Volta à lista e clica no pino -> seleciona apontamento e atualiza URL ?aba=apontamentos&apontamento=...
  await aside.getByRole("button", { name: /^Todos os apontamentos/ }).click();
  await pino.click();
  await expect(arq).toHaveURL(/[?&]aba=apontamentos/);
  await expect(arq).toHaveURL(/[?&]apontamento=/);
  await expect(pino).toHaveAttribute("aria-pressed", "true");

  // Recarrega e verifica que a seleção e o pino se reproduzem
  await arq.reload();
  await esperarDesenho(arq);
  await expect(arq.getByRole("tab", { name: "Apontamentos (1)" })).toHaveAttribute("aria-selected", "true");
  await expect(arq.getByRole("heading", { level: 2, name: "Conferir cota interna do banheiro" })).toBeVisible();
  await expect(arq.locator("[data-marca-id]").first()).toHaveAttribute("aria-pressed", "true");
});

test("Criar e adicionar outro limpa título, descrição e imagens mantendo o contexto preenchido (C41)", async ({
  browser,
}) => {
  test.slow();
  const { coordenador, em } = await projetoComTresEquipes(browser);

  await coordenador.goto(em("apontamentos"));
  await botao(coordenador, "Novo apontamento").first().click();
  const form = painelLateral(coordenador, "Novo apontamento");

  await form.getByLabel("Disciplina", { exact: true }).selectOption({ label: "ARQ · Arquitetura (Arquitetura)" });
  const disciplinaValor = await form.getByLabel("Disciplina", { exact: true }).inputValue();
  await form.locator('input[type="file"]').setInputFiles(pngDeTeste("c41-um.png"));
  await form.getByLabel("Título").fill("Pendência número um");
  await form.getByLabel("Descrição (opcional)").fill("Descrição da primeira pendência.");
  await form.getByLabel("Pavimento").fill("Pavimento tipo");
  await form.getByLabel("Local (opcional)").fill("Corredor norte");
  await form.getByLabel("Responsável").selectOption({ label: "Ana Arquiteta (Arquitetura)" });
  const responsavelValor = await form.getByLabel("Responsável").inputValue();
  await form.getByLabel("Prazo").fill("2027-10-01");

  await botao(form, "Criar e adicionar outro").click();

  // Continua no formulário com título/descrição/imagens limpos e contexto preservado
  await expect(form.getByLabel("Título")).toHaveValue("", { timeout: 20_000 });
  await expect(form.getByLabel("Descrição (opcional)")).toHaveValue("");
  await expect(form.getByText("Imagens (0/10)")).toBeVisible();
  await expect(form.getByLabel("Disciplina", { exact: true })).toHaveValue(disciplinaValor);
  await expect(form.getByLabel("Pavimento")).toHaveValue("Pavimento tipo");
  await expect(form.getByLabel("Responsável")).toHaveValue(responsavelValor);
  await expect(form.getByLabel("Prazo")).toHaveValue("2027-10-01");

  // Cria o segundo aproveitando o contexto mantido
  await form.getByLabel("Título").fill("Pendência número dois");
  await botao(form, "Criar apontamento").click();
  await expect(painelLateral(coordenador, "Pendência número dois")).toBeVisible();
  await expect(coordenador.getByRole("link", { name: "Pendência número um" })).toBeVisible();
  await expect(coordenador.getByRole("link", { name: "Pendência número dois" })).toBeVisible();
});

test("alternar Cards (padrão), Tabela e Kanban preserva filtros (incluindo disciplina) e sobrevive ao reload (C42)", async ({
  page,
}) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  await page.goto(`/p/${id}/apontamentos`);

  // Padrão inicial: Cards
  await expect(page.getByRole("button", { name: "Cards", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("list", { name: "Cartões de apontamentos" })).toBeVisible();

  // Aplica filtros: disciplina ARQ + prioridade Alta + visibilidade Todas as equipes + status Todos
  await page.getByLabel("Filtrar por status").selectOption("TODOS");
  await expect(page).toHaveURL(/status=todos/);
  await page.getByLabel("Filtrar por disciplina").selectOption({ label: "ARQ · Arquitetura" });
  await expect(page).toHaveURL(/disciplina=[^&]+/);
  const disciplinaId = new URL(page.url()).searchParams.get("disciplina")!;
  await page.getByLabel("Filtrar por prioridade").selectOption("ALTA");
  await expect(page).toHaveURL(/prioridade=alta/);
  await page.getByLabel("Filtrar por visibilidade").selectOption("TODAS_EQUIPES");
  await expect(page).toHaveURL(/visibilidade=todas/);
  await expect(page).toHaveURL(new RegExp(`disciplina=${disciplinaId}`));
  await expect(page).toHaveURL(/prioridade=alta/);
  await expect(page).toHaveURL(/status=todos/);
  await expect(page.getByRole("link", { name: /Interferência do pilar P4/ })).toBeVisible();

  // Alterna para Tabela mantendo filtros
  await botao(page, "Tabela").click();
  await expect(page.getByRole("table", { name: "Lista de apontamentos" })).toBeVisible();
  await expect(page).toHaveURL(/visao=tabela/);
  await expect(page).toHaveURL(new RegExp(`disciplina=${disciplinaId}`));
  await expect(page.getByLabel("Filtrar por disciplina")).toHaveValue(disciplinaId);
  await expect(page.getByLabel("Filtrar por prioridade")).toHaveValue("ALTA");
  await expect(page.getByLabel("Filtrar por visibilidade")).toHaveValue("TODAS_EQUIPES");
  await expect(page.getByRole("table", { name: "Lista de apontamentos" })).toContainText("Interferência do pilar P4");

  // Alterna para Kanban mantendo filtros
  await botao(page, "Kanban").click();
  await expect(page.getByRole("region", { name: "Quadro Kanban de apontamentos" })).toBeVisible();
  await expect(page).toHaveURL(/visao=kanban/);
  await expect(page).toHaveURL(new RegExp(`disciplina=${disciplinaId}`));
  await expect(page.locator('[data-kanban-coluna="EM_ANDAMENTO"]')).toContainText("Interferência do pilar P4");

  // Recarrega e confirma que visão Kanban e filtros sobrevivem
  await page.reload();
  await expect(page.getByRole("button", { name: "Kanban", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("region", { name: "Quadro Kanban de apontamentos" })).toBeVisible();
  await expect(page.getByLabel("Filtrar por disciplina")).toHaveValue(disciplinaId);
  await expect(page.getByLabel("Filtrar por prioridade")).toHaveValue("ALTA");
  await expect(page.getByLabel("Filtrar por visibilidade")).toHaveValue("TODAS_EQUIPES");
  await expect(page.locator('[data-kanban-coluna="EM_ANDAMENTO"]')).toContainText("Interferência do pilar P4");
});

test("no Kanban, mover card persiste após reload e usuário sem permissão não consegue concluir transição proibida (C43)", async ({
  browser,
}) => {
  test.slow();
  const { coordenador, arq, est, em } = await projetoComTresEquipes(browser);

  // Coordenador cria apontamento em ARQ visível para Estrutura (convidada, sem ser autor nem responsável)
  await coordenador.goto(em("apontamentos"));
  await botao(coordenador, "Novo apontamento").first().click();
  const form = painelLateral(coordenador, "Novo apontamento");
  await form.getByLabel("Disciplina", { exact: true }).selectOption({ label: "ARQ · Arquitetura (Arquitetura)" });
  await form.getByRole("radio", { name: /Equipes escolhidas/ }).check();
  await form.getByRole("checkbox", { name: /Estrutura/ }).check();
  await form.getByLabel("Título").fill("Card para mover no Kanban");
  await form.getByLabel("Pavimento").fill("Térreo");
  await form.getByLabel("Responsável").selectOption({ label: "Ana Arquiteta (Arquitetura)" });
  await form.getByLabel("Prazo").fill("2027-10-15");
  await botao(form, "Criar apontamento").click();
  await expect(painelLateral(coordenador, "Card para mover no Kanban")).toBeVisible();

  // Responsável (ARQ) abre Kanban e move ABERTO -> EM_ANDAMENTO pelo menu acessível
  await arq.goto(em("apontamentos?visao=kanban"));
  const colAberto = arq.locator('[data-kanban-coluna="ABERTO"]');
  const colAndamento = arq.locator('[data-kanban-coluna="EM_ANDAMENTO"]');
  const colResolvido = arq.locator('[data-kanban-coluna="RESOLVIDO"]');
  await expect(colAberto).toContainText("Card para mover no Kanban");

  await colAberto.getByRole("button", { name: "Mover “Card para mover no Kanban”" }).click();
  await arq.getByRole("menuitem", { name: "Mover para Em andamento" }).click();
  await expect(colAndamento).toContainText("Card para mover no Kanban");

  // Move EM_ANDAMENTO -> RESOLVIDO por drag-and-drop e confirma persistência após reload
  const itemCard = colAndamento.locator("li", { hasText: "Card para mover no Kanban" });
  await itemCard.dragTo(colResolvido);
  await expect(colResolvido).toContainText("Card para mover no Kanban");

  await arq.reload();
  await expect(arq.locator('[data-kanban-coluna="RESOLVIDO"]')).toContainText("Card para mover no Kanban");

  // Equipe convidada (Estrutura) sem permissão de encerrar/reabrir tenta arrastar para Encerrado -> bloqueado e permanece
  await est.goto(em("apontamentos?visao=kanban&status=todos"));
  const estResolvido = est.locator('[data-kanban-coluna="RESOLVIDO"]');
  const estEncerrado = est.locator('[data-kanban-coluna="ENCERRADO"]');
  await expect(estResolvido).toContainText("Card para mover no Kanban");
  await expect(estResolvido.getByRole("button", { name: "Mover “Card para mover no Kanban”" })).toHaveCount(0);

  await estResolvido.locator("li", { hasText: "Card para mover no Kanban" }).dragTo(estEncerrado);
  await expect(est.getByRole("main").getByRole("alert")).toContainText(/encerr|permissão/i);
  await expect(estResolvido).toContainText("Card para mover no Kanban");
  await expect(estEncerrado).not.toContainText("Card para mover no Kanban");

  await est.reload();
  await expect(est.locator('[data-kanban-coluna="RESOLVIDO"]')).toContainText("Card para mover no Kanban");
});

test("inspetor mostra Quem vê, lightbox navegável por teclado, comentar, editar, anexar/remover imagem, encerrar e reabrir (C44)", async ({
  browser,
}) => {
  test.slow();
  const { coordenador, em } = await projetoComTresEquipes(browser);

  await coordenador.goto(em("apontamentos"));
  await botao(coordenador, "Novo apontamento").first().click();
  const form = painelLateral(coordenador, "Novo apontamento");
  await form.getByLabel("Disciplina", { exact: true }).selectOption({ label: "ARQ · Arquitetura (Arquitetura)" });
  await form.locator('input[type="file"]').setInputFiles(pngDeTeste("c44-foto-1.png"));
  await form.getByLabel("Título").fill("Inspecionar junta de dilatação");
  await form.getByLabel("Pavimento").fill("Subsolo");
  await form.getByLabel("Responsável").selectOption({ label: "Ana Arquiteta (Arquitetura)" });
  await form.getByLabel("Prazo").fill("2027-11-01");
  await botao(form, "Criar apontamento").click();

  const detalhe = painelLateral(coordenador, "Inspecionar junta de dilatação");
  await expect(detalhe).toBeVisible({ timeout: 20_000 });
  await expect(detalhe.getByRole("region", { name: "Visibilidade do apontamento" })).toContainText("Quem vê:");

  // Anexa segunda imagem pela galeria do inspetor
  await detalhe.locator('input[type="file"]').setInputFiles(pngDeTeste("c44-foto-2.png"));
  const galeria = detalhe.getByRole("list", { name: "Galeria de imagens do apontamento" });
  await expect(galeria.getByRole("listitem")).toHaveCount(2, { timeout: 20_000 });

  // Lightbox navegável pelas setas do teclado
  await galeria.getByRole("button", { name: "Ampliar imagem c44-foto-1.png" }).click();
  const lightbox = coordenador.getByRole("dialog", { name: /Visualizar imagem/ });
  await expect(lightbox).toBeVisible();
  await expect(lightbox).toContainText("1 de 2");
  await coordenador.keyboard.press("ArrowRight");
  await expect(lightbox).toContainText("2 de 2");
  await expect(lightbox).toContainText("c44-foto-2.png");
  await coordenador.keyboard.press("ArrowLeft");
  await expect(lightbox).toContainText("1 de 2");
  await coordenador.keyboard.press("Escape");
  await expect(lightbox).toHaveCount(0);

  // Comenta
  await detalhe.getByLabel("Adicionar comentário").fill("Confirmado em reunião semanal.");
  await botao(detalhe, "Comentar").click();
  await expect(detalhe.getByRole("region", { name: "Comentários" })).toContainText("Confirmado em reunião semanal.");

  // Edita campos
  await botao(detalhe, "Editar").click();
  await detalhe.getByLabel("Título").fill("Inspecionar junta de dilatação atualizada");
  await detalhe.getByLabel("Pavimento").fill("Térreo");
  await botao(detalhe, "Salvar alterações").click();
  const detalheAtualizado = painelLateral(coordenador, "Inspecionar junta de dilatação atualizada");
  await expect(detalheAtualizado).toBeVisible();
  await expect(detalheAtualizado).toContainText("Térreo");

  // Remove imagem com confirmação inline
  await detalheAtualizado.getByRole("button", { name: "Remover imagem c44-foto-2.png" }).click();
  await expect(detalheAtualizado.getByRole("heading", { name: "Remover “c44-foto-2.png”?" })).toBeVisible();
  await botao(detalheAtualizado, "Remover imagem").click();
  await expect(
    detalheAtualizado.getByRole("list", { name: "Galeria de imagens do apontamento" }).getByRole("listitem"),
  ).toHaveCount(1);

  // Encerra e reabre (ENCERRADO -> EM_ANDAMENTO)
  await botao(detalheAtualizado, "Encerrar").click();
  await expect(detalheAtualizado.getByText("Encerrado", { exact: true }).first()).toBeVisible();
  await expect(detalheAtualizado.getByLabel("Adicionar comentário")).toHaveCount(0);

  await botao(detalheAtualizado, "Reabrir").click();
  await expect(detalheAtualizado.getByText("Em andamento", { exact: true }).first()).toBeVisible();
  await expect(detalheAtualizado.getByLabel("Adicionar comentário")).toBeVisible();
});

test("OBRA e LEITOR recebem Não encontrado em Apontamentos, sem item no menu nem aba na página do documento (C49)", async ({
  page,
}) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);

  for (const papel of ["Obra", "Leitor"]) {
    await entrarComo(page, papel);
    await abrirDaLista(page, PROJETO_SEMEADO);

    // Item Apontamentos ausente no menu lateral
    await expect(itensDoMenu(page).filter({ hasText: "Apontamentos" })).toHaveCount(0);

    // Acesso direto à rota responde 404 / "Não encontrado"
    const resposta = await page.goto(`/p/${id}/apontamentos`);
    expect(resposta?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Não encontrado" })).toBeVisible();

    // Página do documento não tem aba Apontamentos
    await page.goto(`/p/${id}/documentos`);
    await abrirPeloInspetor(page, "RIA-ARQ-EX-PL-F001", "Planta baixa do térreo");
    await expect(page.getByRole("tab", { name: /^Apontamentos/ })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: /^Revisões/ })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Histórico" })).toBeVisible();
  }
});

test("4 estados da tela, URL reproduz estado e contador no menu + Meus projetos atualizam ao resolver/encerrar (C50)", async ({
  browser,
}) => {
  test.slow();
  const { id, nome, coordenador, em } = await projetoComTresEquipes(browser);

  // 1) Estado carregando (Skeleton)
  const enderecoBase = em("apontamentos");
  await abrirSoComOEsqueleto(coordenador, enderecoBase);
  await expect(coordenador.getByRole("heading", { name: "Apontamentos", level: 1 })).toBeVisible();
  await expect(coordenador.getByRole("status").filter({ hasText: /Carregando/ })).toBeVisible();
  await coordenador.unroute(enderecoBase);

  // 2) Estado vazio inicial com próxima ação
  await coordenador.goto(enderecoBase);
  await expect(coordenador.getByText("Ainda não há apontamentos")).toBeVisible();
  await expect(coordenador.getByRole("main").getByRole("button", { name: "Novo apontamento" }).first()).toBeVisible();

  // Cria apontamento atribuído ao próprio Coordenador para testar contador + Meus projetos + filtro + erro
  await botao(coordenador, "Novo apontamento").first().click();
  const form = painelLateral(coordenador, "Novo apontamento");
  await form.getByLabel("Disciplina", { exact: true }).selectOption({ label: "ARQ · Arquitetura (Arquitetura)" });
  await form.getByLabel("Título").fill("Validar detalhe da fachada");
  await form.getByLabel("Pavimento").fill("Térreo");
  await form.getByLabel("Responsável").selectOption({ label: "Carla Coordenadora (Coordenador)" });
  await form.getByLabel("Prazo").fill("2027-12-01");
  await botao(form, "Criar apontamento").click();
  await expect(painelLateral(coordenador, "Validar detalhe da fachada")).toBeVisible();

  // Contador amarelo no menu mostra 1 e Meus projetos mostra "1 apontamento pendente"
  await expect(itemApontamentos(coordenador)).toHaveAccessibleName("Apontamentos, 1 pendentes");
  await expect(itemApontamentos(coordenador).locator("strong")).toHaveText("1");
  await coordenador.goto("/projetos");
  await expect(projetoNaLista(coordenador, nome).getByRole("link", { name: "1 apontamento pendente" })).toBeVisible();

  // 3) Estado vazio para filtro com "Limpar filtros"
  await coordenador.goto(em("apontamentos?q=termo-que-nao-existe"));
  await expect(coordenador.getByText("Nenhum apontamento encontrado")).toBeVisible();
  await coordenador.getByRole("link", { name: "Limpar filtros" }).click();
  await expect(coordenador.getByRole("link", { name: "Validar detalhe da fachada" })).toBeVisible();

  // 4) Estado de erro com "Tentar de novo" mantendo o título da página
  const truncarRsc = async (rota: Route) => {
    if (rota.request().headers()["next-router-prefetch"]) return rota.fallback();
    const resposta = await rota.fetch();
    const corpo = await resposta.text();
    const corte = corpo.indexOf("Validar detalhe da fachada");
    if (corte <= 0) return rota.fulfill({ status: 500, body: "erro" });
    await rota.fulfill({ response: resposta, body: corpo.slice(0, corpo.lastIndexOf("\n", corte) + 1) });
  };
  await coordenador.route(/status=aberto/, truncarRsc);
  await coordenador.getByLabel("Filtrar por status").selectOption("ABERTO");
  const alerta = coordenador.getByRole("main").getByRole("alert");
  await expect(alerta).toContainText("Não foi possível carregar a lista.");
  await expect(coordenador.getByRole("heading", { name: "Apontamentos", level: 1 })).toBeVisible();
  await coordenador.unroute(/status=aberto/);
  await botao(alerta, "Tentar de novo").click();
  await expect(coordenador.getByRole("link", { name: "Validar detalhe da fachada" })).toBeVisible();

  // URL reproduz filtros + visão + item aberto
  await botao(coordenador, "Tabela").click();
  await expect(coordenador).toHaveURL(/visao=tabela/);
  await coordenador.getByRole("link", { name: "Validar detalhe da fachada" }).click();
  const detalhe = painelLateral(coordenador, "Validar detalhe da fachada");
  await expect(detalhe).toBeVisible();
  const urlCompleta = coordenador.url();
  expect(urlCompleta).toContain("visao=tabela");
  expect(urlCompleta).toContain("status=aberto");
  expect(urlCompleta).toContain("apontamento=");
  await coordenador.reload();
  await expect(coordenador).toHaveURL(urlCompleta);
  await expect(coordenador.getByRole("table", { name: "Lista de apontamentos" })).toBeVisible();
  await expect(painelLateral(coordenador, "Validar detalhe da fachada")).toBeVisible();

  // Ao encerrar o apontamento, contador no menu e resumo em Meus projetos zeram/somem
  await botao(painelLateral(coordenador, "Validar detalhe da fachada"), "Encerrar").click();
  await expect(itemApontamentos(coordenador)).toHaveAccessibleName("Apontamentos");
  await expect(itemApontamentos(coordenador).locator("strong")).toHaveCount(0);
  await coordenador.goto("/projetos");
  await expect(projetoNaLista(coordenador, nome).getByRole("link", { name: /apontamento/i })).toHaveCount(0);
  expect(id).toBeTruthy();
});
