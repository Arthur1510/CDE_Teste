import { expect, test, type Page } from "@playwright/test";
import {
  abaDaFila,
  abrirItem,
  botao,
  conferirPedidos,
  convidar,
  dialogo,
  enviarEPedir,
  itensDaFila,
  mesa,
  NO_COMPUTADOR,
  projetoComVizinha,
} from "./apoio/aprovacoes";
import { linhasDaLista } from "./apoio/documentos";
import { entrarComo, itensDoMenu, PROJETO_SEMEADO, projetoNaLista } from "./apoio/projeto";

test.use({ viewport: NO_COMPUTADOR });

const abrirFiltro = async (page: Page, rotulo: RegExp, opcao: string | RegExp) => {
  await page.getByRole("button", { name: rotulo }).click();
  await page.getByRole("menuitem", { name: opcao }).click();
};

test("o coordenador filtra a auditoria, encontra devolução com motivo e publicação com ressalvas, e o endereço reproduz a tela (C46)", async ({
  browser,
}) => {
  test.slow();
  const { projetista, coordenador: page, codigo, em } = await projetoComVizinha(browser);
  const f = (folha: string) => `${codigo}-ARQ-EX-PL-${folha}`;

  // Envia duas pranchas com pedido de aprovação
  await enviarEPedir(projetista, em("enviar"), [`${f("F001")}-R00.pdf`, `${f("F002")}-R00.pdf`]);

  // Coordenador devolve F001 com motivo e aprova + publica F002 com ressalvas
  await page.goto(em("aprovacoes"));
  await abrirItem(page, f("F001"));
  const mesaF001 = mesa(page, "Planta F001, R00");
  await botao(mesaF001, "Devolver").click();
  await mesaF001.getByRole("textbox", { name: "O que precisa ser corrigido" }).fill("Falta a cota da escada no eixo B.");
  await botao(mesaF001, "Devolver").click();
  await conferirPedidos(page, 1);

  await abrirItem(page, f("F002"));
  await botao(mesa(page, "Planta F002, R00"), "Aprovar").click();
  await conferirPedidos(page, 0);

  await abaDaFila(page, /^Publicar/).click();
  await abrirItem(page, f("F002"));
  const mesaPub = mesa(page, "Planta F002, R00");
  await botao(mesaPub, "Publicar com ressalvas").click();
  await mesaPub.getByRole("textbox", { name: "Ressalvas" }).fill("Conferir posição do shaft na obra.");
  await botao(mesaPub, "Publicar com ressalvas").click();
  await dialogo(page, "Publicar a R00 com ressalvas?").getByRole("button", { name: "Publicar" }).click();
  await expect(page.getByText("Nenhuma revisão compartilhada")).toBeVisible();

  // Abre Auditoria pelo menu lateral
  await itensDoMenu(page).filter({ hasText: "Auditoria" }).click();
  await expect(page).toHaveURL(/\/auditoria$/);
  await expect(page.getByRole("heading", { name: "Auditoria" })).toBeVisible();
  await expect(page.getByText("Não pode ser editada nem excluída")).toBeVisible();

  // Filtra por pessoa (coordenador) + grupo (Aprovações) + período (7 dias)
  await abrirFiltro(page, /^Ações:/, "Aprovações");
  await expect(page).toHaveURL(/grupo=aprovacoes/);
  await abrirFiltro(page, /^Pessoa:/, "Coordenadora");
  await expect(page).toHaveURL(/pessoa=/);
  await abrirFiltro(page, /^Período:/, "Últimos 7 dias");
  await expect(page).toHaveURL(/periodo=7/);

  const tabela = page.getByRole("table", { name: "Auditoria" });
  const linhaDevolucao = tabela.getByRole("row", { name: new RegExp(`${f("F001")}-R00`) });
  await expect(linhaDevolucao).toContainText("Devolveu");
  await expect(linhaDevolucao).toContainText("Falta a cota da escada no eixo B.");

  const linhaPublicacao = tabela.getByRole("row", { name: new RegExp(`Publicou com ressalvas.*${f("F002")}-R00`) });
  await expect(linhaPublicacao).toContainText("Conferir posição do shaft na obra.");

  // O endereço reproduz exatamente a tela ao recarregar e ao abrir de novo
  const urlFiltrada = page.url();
  await page.reload();
  await expect(page).toHaveURL(urlFiltrada);
  await expect(page.getByRole("button", { name: /^Pessoa: .*Coordenadora/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Ações: Aprovações/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Período: Últimos 7 dias/ })).toBeVisible();
  await expect(linhaDevolucao).toContainText("Falta a cota da escada no eixo B.");
  await expect(linhaPublicacao).toContainText("Conferir posição do shaft na obra.");

  // Filtro sem resultado mostra estado vazio com "Limpar filtros"
  await abrirFiltro(page, /^Ações:/, "Pastas e acessos");
  await expect(page.getByText("Nenhum registro para o filtro")).toBeVisible();
  await page.getByRole("link", { name: "Limpar filtros" }).first().click();
  await expect(page).toHaveURL(/\/auditoria$/);
  await expect(tabela.getByRole("row").nth(1)).toBeVisible();
});

test("Meus projetos mostra pedidos para a coordenação e devolvidas da equipe para o projetista, abrindo a lista filtrada com o mesmo total, e nada para os demais (C47)", async ({
  browser,
}) => {
  test.slow();
  const projeto = await projetoComVizinha(browser);
  const { id, nome, coordenador, projetista, vizinha, codigo, em } = projeto;
  const f = (folha: string) => `${codigo}-ARQ-EX-PL-${folha}`;

  // Convida também Obra e Leitor para o projeto
  const obra = await convidar(browser, projeto, { chamada: "Otávio Obra", papel: "Obra" });
  const leitor = await convidar(browser, projeto, { chamada: "Lia Leitora", papel: "Leitor" });

  // Projetista envia 3 pranchas com pedido; coordenação devolve 1 e deixa 2 pendentes
  await enviarEPedir(projetista, em("enviar"), [`${f("F001")}-R00.pdf`, `${f("F002")}-R00.pdf`, `${f("F003")}-R00.pdf`]);
  await coordenador.goto(em("aprovacoes"));
  await abrirItem(coordenador, f("F001"));
  const mesaF001 = mesa(coordenador, "Planta F001, R00");
  await botao(mesaF001, "Devolver").click();
  await mesaF001.getByRole("textbox", { name: "O que precisa ser corrigido" }).fill("Ajustar título da prancha.");
  await botao(mesaF001, "Devolver").click();
  await conferirPedidos(coordenador, 2);

  // Coordenador em Meus projetos vê "2 pedidos para decidir" e abre Aprovações com 2 itens
  await coordenador.goto("/projetos");
  const cartaoCoord = projetoNaLista(coordenador, nome);
  const linkCoord = cartaoCoord.getByRole("link", { name: "2 pedidos para decidir" });
  await expect(linkCoord).toBeVisible();
  await linkCoord.click();
  await expect(coordenador).toHaveURL(new RegExp(`/p/${id}/aprovacoes$`));
  await expect(itensDaFila(coordenador)).toHaveCount(2);

  // Projetista de ARQ em Meus projetos vê "1 devolvida para corrigir" e abre Documentos filtrado com 1 linha
  await projetista.goto("/projetos");
  const cartaoProj = projetoNaLista(projetista, nome);
  const linkProj = cartaoProj.getByRole("link", { name: "1 devolvida para corrigir" });
  await expect(linkProj).toBeVisible();
  await linkProj.click();
  await expect(projetista).toHaveURL(new RegExp(`/p/${id}/documentos\\?pedido=devolvido$`));
  await expect(linhasDaLista(projetista)).toHaveCount(1);

  // Vizinha (outra equipe, sem devolvidas), Obra e Leitor não veem contagem no cartão
  for (const pessoa of [vizinha, obra, leitor]) {
    await pessoa.goto("/projetos");
    const cartao = projetoNaLista(pessoa, nome);
    await expect(cartao).toBeVisible();
    await expect(cartao.getByText(/pedido|devolvida/i)).toHaveCount(0);
  }

  // Administrador geral não membro também não vê contagem no projeto semeado
  const adminPage = await browser.newPage();
  try {
    await entrarComo(adminPage, "Administrador geral");
    const linhaSemeado = projetoNaLista(adminPage, PROJETO_SEMEADO);
    await expect(linhaSemeado).toBeVisible();
    await expect(linhaSemeado.getByText(/pedido|devolvida/i)).toHaveCount(0);
  } finally {
    await adminPage.close();
  }
});
