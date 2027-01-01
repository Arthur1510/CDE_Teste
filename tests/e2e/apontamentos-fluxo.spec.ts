import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  abaDaFila,
  abrirItem,
  botao,
  convidar,
  dialogo,
  enviarEPedir,
  mesa,
  NO_COMPUTADOR,
} from "./apoio/aprovacoes";
import { escolher, enviarTudo, naoPedirAprovacao } from "./apoio/envio";
import { abrirPeloInspetor, esperarDesenho, pdf } from "./apoio/pagina-do-documento";
import { criarEquipePelaTela, projetoComCoordenador } from "./apoio/projeto";

test.use({ viewport: NO_COMPUTADOR });

async function projetoDeFluxo(browser: Browser) {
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

async function criarApontamentoNaPrancha(
  page: Page,
  {
    titulo,
    pavimento,
    responsavel,
    prazo,
    marcarPino = false,
  }: {
    titulo: string;
    pavimento: string;
    responsavel: string;
    prazo: string;
    marcarPino?: boolean;
  },
) {
  const aside = page.getByRole("complementary");
  await botao(aside, "Novo apontamento").click();
  if (marcarPino) {
    await botao(aside, "Marcar ponto no PDF").click();
    const camada = page.locator('[data-pagina-marcas="1"]');
    const box = (await camada.boundingBox())!;
    await camada.click({ position: { x: box.width * 0.5, y: box.height * 0.5 } });
    await expect(aside.getByText(/Ponto marcado/)).toBeVisible();
  }
  await aside.getByLabel("Título").fill(titulo);
  await aside.getByLabel("Pavimento").fill(pavimento);
  await aside.getByLabel("Responsável").selectOption({ label: responsavel });
  await aside.getByLabel("Prazo").fill(prazo);
  await botao(aside, "Criar apontamento").click();
  await expect(aside.getByRole("heading", { level: 2, name: titulo })).toBeVisible({ timeout: 15_000 });
  await aside.getByRole("button", { name: /^Todos os apontamentos/ }).click();
  await expect(aside.getByRole("list", { name: "Apontamentos deste documento" })).toContainText(titulo);
}

test("pedir aprovação com destinos (RESOLVER + LIBERAR_VISIBILIDADE para equipes + troca de responsável), coordenador vê alerta e aprova com efeitos reais (C45)", async ({
  browser,
}) => {
  test.slow();
  const { coordenador, arq, est, hid, em, pranchaArq } = await projetoDeFluxo(browser);
  const codigo = pranchaArq("F001");

  // 1) ARQ envia R00 v1 em WIP sem pedir aprovação
  await arq.goto(em("enviar"));
  await escolher(arq, pdf(`${codigo}-R00.pdf`));
  await naoPedirAprovacao(arq);
  await enviarTudo(arq, 1);

  // Abre documento e cria 2 apontamentos internos (o segundo com pino na v1!)
  await arq.goto(em("documentos"));
  await abrirPeloInspetor(arq, codigo, "Planta F001");
  await esperarDesenho(arq);
  await arq.getByRole("tab", { name: "Apontamentos (0)" }).click();

  await criarApontamentoNaPrancha(arq, {
    titulo: "Cota interna corrigida na R00",
    pavimento: "Térreo",
    responsavel: "Ana Arquiteta (Arquitetura)",
    prazo: "2027-09-20",
  });
  await criarApontamentoNaPrancha(arq, {
    titulo: "Compatibilizar abertura com Estrutura",
    pavimento: "Térreo",
    responsavel: "Ana Arquiteta (Arquitetura)",
    prazo: "2027-09-25",
    marcarPino: true,
  });

  // Envia v2 da R00 (novo PDF diferente) para que o pino criado na v1 fique em versão interna anterior
  // e portanto invisível para Estrutura após a aprovação (C45)
  const basePdf = pdf(`${codigo}-R00.pdf`);
  const pdfV2 = {
    ...basePdf,
    buffer: Buffer.concat([basePdf.buffer, Buffer.from("\n% v2 revisada\n")]),
  };
  await arq.goto(em("enviar"));
  await escolher(arq, pdfV2);
  await naoPedirAprovacao(arq);
  await enviarTudo(arq, 1);

  // 2) Na página do documento, ARQ pede aprovação definindo os destinos dos 2 apontamentos internos
  await arq.goto(em("documentos"));
  await abrirPeloInspetor(arq, codigo, "Planta F001");
  await botao(arq, "Pedir aprovação").click();

  const secaoDestinos = arq.getByRole("region", { name: "Apontamentos em aberto" });
  await expect(secaoDestinos).toBeVisible();
  await expect(secaoDestinos).toContainText("Nada aqui impede o pedido");

  // Apontamento 1 -> Resolvido nesta revisão
  const grupo1 = secaoDestinos.getByRole("group", { name: "Destino de Cota interna corrigida na R00" });
  await grupo1.getByRole("radio", { name: "Resolvido nesta revisão" }).check();

  // Apontamento 2 -> Liberar para equipes -> Equipes escolhidas (Estrutura) + trocar responsável para Eduardo
  const grupo2 = secaoDestinos.getByRole("group", { name: "Destino de Compatibilizar abertura com Estrutura" });
  await grupo2.getByRole("radio", { name: "Liberar para equipes" }).check();
  const item2 = secaoDestinos.locator("li", { hasText: "Compatibilizar abertura com Estrutura" });
  await item2.getByRole("radio", { name: "Equipes escolhidas" }).check();
  await item2.getByRole("checkbox", { name: /Estrutura/ }).check();
  await item2.getByLabel("Quem deve resolver (opcional)").selectOption({ label: "Eduardo Estrutural (Estrutura)" });

  await arq.getByRole("complementary").getByRole("button", { name: "Pedir aprovação", exact: true }).click();
  await expect(arq.getByRole("heading", { name: "Esperando decisão" })).toBeVisible();

  // 3) Coordenador vê o alerta não bloqueante com destinos na mesa de Aprovações e aprova
  await coordenador.goto(em("aprovacoes"));
  await abrirItem(coordenador, codigo);
  const mesaAberta = mesa(coordenador, "Planta F001, R00");
  const blocoAlert = mesaAberta.getByRole("region", { name: "Apontamentos em aberto" });
  await expect(blocoAlert).toBeVisible();
  await expect(blocoAlert).toContainText("Estes apontamentos não impedem aprovar nem publicar.");
  await expect(blocoAlert).toContainText("Cota interna corrigida na R00");
  await expect(blocoAlert).toContainText("Compatibilizar abertura com Estrutura");
  await expect(blocoAlert).toContainText(/Destino ao aprovar:/);
  await expect(blocoAlert).toContainText(/Estrutura/);

  await botao(mesaAberta, "Aprovar").click();
  await expect(coordenador.getByText("Nenhum pedido espera decisão")).toBeVisible();

  // 4) Efeitos pós-aprovação:
  // - Estrutura vê o apontamento promovido sob sua responsabilidade e SEM marca no PDF (v1 interna oculta)
  await est.goto(em("apontamentos"));
  await expect(est.getByRole("link", { name: "Compatibilizar abertura com Estrutura" })).toBeVisible();
  await expect(est.getByRole("link", { name: "Cota interna corrigida na R00" })).toHaveCount(0);
  await est.getByRole("link", { name: "Compatibilizar abertura com Estrutura" }).click();
  const detalheEst = est.getByRole("complementary", { name: "Compatibilizar abertura com Estrutura" });
  await expect(detalheEst).toContainText("Eduardo Estrutural");
  await detalheEst.getByRole("link", { name: "Abrir na prancha" }).click();
  await esperarDesenho(est);
  await expect(est.locator("[data-marca-id]")).toHaveCount(0);

  // - Hidrossanitário NÃO vê o apontamento promovido (só Estrutura foi marcada)
  await hid.goto(em("apontamentos"));
  await expect(hid.getByText("Ainda não há apontamentos")).toBeVisible();

  // - Coordenador vê o primeiro apontamento como RESOLVIDO com revisão R00 indicada
  await coordenador.goto(em("apontamentos?status=resolvido"));
  await coordenador.getByRole("link", { name: "Cota interna corrigida na R00" }).click();
  const detalheCoord = coordenador.getByRole("complementary", { name: "Cota interna corrigida na R00" });
  await expect(detalheCoord.getByText("Resolvido", { exact: true }).first()).toBeVisible();
  await expect(detalheCoord).toContainText("Resolvido na revisão");
  await expect(detalheCoord).toContainText("R00");
});

test("devolver pedido com destinos agendados não altera os apontamentos (C46)", async ({ browser }) => {
  test.slow();
  const { coordenador, arq, est, em, pranchaArq } = await projetoDeFluxo(browser);
  const codigo = pranchaArq("F002");

  await arq.goto(em("enviar"));
  await escolher(arq, pdf(`${codigo}-R00.pdf`));
  await naoPedirAprovacao(arq);
  await enviarTudo(arq, 1);

  await arq.goto(em("documentos"));
  await abrirPeloInspetor(arq, codigo, "Planta F002");
  await esperarDesenho(arq);
  await arq.getByRole("tab", { name: "Apontamentos (0)" }).click();

  await criarApontamentoNaPrancha(arq, {
    titulo: "Item marcado para resolver mas devolvido",
    pavimento: "Térreo",
    responsavel: "Ana Arquiteta (Arquitetura)",
    prazo: "2027-09-20",
  });
  await criarApontamentoNaPrancha(arq, {
    titulo: "Item interno marcado para liberar mas devolvido",
    pavimento: "Térreo",
    responsavel: "Ana Arquiteta (Arquitetura)",
    prazo: "2027-09-25",
  });

  await botao(arq, "Pedir aprovação").click();
  const secaoDestinos = arq.getByRole("region", { name: "Apontamentos em aberto" });
  await secaoDestinos
    .getByRole("group", { name: "Destino de Item marcado para resolver mas devolvido" })
    .getByRole("radio", { name: "Resolvido nesta revisão" })
    .check();
  await secaoDestinos
    .getByRole("group", { name: "Destino de Item interno marcado para liberar mas devolvido" })
    .getByRole("radio", { name: "Liberar para equipes" })
    .check();
  await arq.getByRole("complementary").getByRole("button", { name: "Pedir aprovação", exact: true }).click();
  await expect(arq.getByRole("heading", { name: "Esperando decisão" })).toBeVisible();

  // Coordenador devolve o pedido
  await coordenador.goto(em("aprovacoes"));
  await abrirItem(coordenador, codigo);
  const mesaAberta = mesa(coordenador, "Planta F002, R00");
  await botao(mesaAberta, "Devolver").click();
  await mesaAberta.getByRole("textbox", { name: "O que precisa ser corrigido" }).fill("Revisar cotas antes de aprovar.");
  await botao(mesaAberta, "Devolver").click();
  await expect(coordenador.getByText("Nenhum pedido espera decisão")).toBeVisible();

  // Apontamento marcado como resolvido continua ABERTO e o interno continua INTERNO (Estrutura não vê)
  await est.goto(em("apontamentos"));
  await expect(est.getByText("Ainda não há apontamentos")).toBeVisible();

  await coordenador.goto(em("apontamentos?status=aberto"));
  await expect(coordenador.getByRole("link", { name: "Item marcado para resolver mas devolvido" })).toBeVisible();
  await expect(coordenador.getByRole("link", { name: "Item interno marcado para liberar mas devolvido" })).toBeVisible();
});

test("aba Publicar em Aprovações com apontamentos em aberto mostra alerta não bloqueante e publica normalmente (C47)", async ({
  browser,
}) => {
  test.slow();
  const { coordenador, arq, em, pranchaArq } = await projetoDeFluxo(browser);
  const codigo = pranchaArq("F003");

  await enviarEPedir(arq, em("enviar"), [pdf(`${codigo}-R00.pdf`)]);
  await coordenador.goto(em("aprovacoes"));
  await abrirItem(coordenador, codigo);
  await botao(mesa(coordenador, "Planta F003, R00"), "Aprovar").click();
  await expect(coordenador.getByText("Nenhum pedido espera decisão")).toBeVisible();

  // Cria um apontamento em aberto sobre a revisão compartilhada
  await coordenador.goto(em("documentos"));
  await abrirPeloInspetor(coordenador, codigo, "Planta F003");
  await esperarDesenho(coordenador);
  await coordenador.getByRole("tab", { name: "Apontamentos (0)" }).click();
  await criarApontamentoNaPrancha(coordenador, {
    titulo: "Pendência aberta na revisão compartilhada",
    pavimento: "Térreo",
    responsavel: "Ana Arquiteta (Arquitetura)",
    prazo: "2027-10-10",
  });

  // Aba Publicar exibe alerta não bloqueante na mesa e no diálogo, e publica normalmente
  await coordenador.goto(em("aprovacoes"));
  await abaDaFila(coordenador, /^Publicar/).click();
  await abrirItem(coordenador, codigo);
  const mesaPub = mesa(coordenador, "Planta F003, R00");
  const blocoAlert = mesaPub.getByRole("region", { name: "Apontamentos em aberto" });
  await expect(blocoAlert).toBeVisible();
  await expect(blocoAlert).toContainText("Estes apontamentos não impedem aprovar nem publicar.");
  await expect(blocoAlert).toContainText("Pendência aberta na revisão compartilhada");

  await botao(mesaPub, "Publicar").click();
  const confirmacao = dialogo(coordenador, "Publicar a R00?");
  await expect(confirmacao).toContainText("Isso não impede publicar.");
  await botao(confirmacao, "Publicar").click();
  await expect(coordenador.getByText("Nenhuma revisão compartilhada")).toBeVisible();
});

test("enviar 1ª revisão da mesma prancha na fase seguinte propaga apontamento em aberto indicando revisão de origem (C48)", async ({
  browser,
}) => {
  test.slow();
  const { arq, em, pranchaArq } = await projetoDeFluxo(browser);
  const codigoAp = pranchaArq("F004", "AP");
  const codigoEx = pranchaArq("F004", "EX");

  // Envia prancha na fase Anteprojeto (AP) e cria apontamento em aberto nela
  await arq.goto(em("enviar"));
  await escolher(arq, pdf(`${codigoAp}-R00.pdf`));
  await naoPedirAprovacao(arq);
  await enviarTudo(arq, 1);

  await arq.goto(em("documentos"));
  await abrirPeloInspetor(arq, codigoAp, "Planta F004");
  await esperarDesenho(arq);
  await arq.getByRole("tab", { name: "Apontamentos (0)" }).click();
  await criarApontamentoNaPrancha(arq, {
    titulo: "Detalhar impermeabilização na fase executiva",
    pavimento: "Cobertura",
    responsavel: "Ana Arquiteta (Arquitetura)",
    prazo: "2027-11-15",
  });

  // Envia a 1ª revisão da mesma folha (F004) na fase seguinte Executivo (EX)
  await arq.goto(em("enviar"));
  await escolher(arq, pdf(`${codigoEx}-R00.pdf`));
  await naoPedirAprovacao(arq);
  await enviarTudo(arq, 1);

  // Abre a prancha da fase EX e verifica o apontamento propagado indicando revisão de origem
  await arq.goto(em("documentos"));
  await abrirPeloInspetor(arq, codigoEx, "Planta F004");
  await arq.getByRole("tab", { name: "Apontamentos (1)" }).click();
  const lista = arq.getByRole("list", { name: "Apontamentos deste documento" });
  await expect(lista).toContainText("Detalhar impermeabilização na fase executiva");
  await expect(lista).toContainText(/Fase anterior.*R00/);
  await expect(lista).toContainText(codigoAp);
});
