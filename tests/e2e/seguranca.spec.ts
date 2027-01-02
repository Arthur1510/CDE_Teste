import { expect, test, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chamarAction } from "./apoio/action";
import { cadastrarPelaTela, codigoRecebido, criarSenhaPelaTela, emailNovo, entrarPelaTela, SENHA } from "./apoio/conta";
import { linhasDaLista } from "./apoio/documentos";
import { abrirEnvio, arquivo, enviarTudo, escolher } from "./apoio/envio";
import {
  abrirDaLista,
  convidarPelaTela,
  criarContaPeloLink,
  entrarComo,
  outraPessoa,
  projetoComCoordenador,
  projetoComProjetista,
  PROJETO_SEMEADO,
} from "./apoio/projeto";
import { CHAVES_FALSAS_DO_R2, SEGREDO_FALSO_DA_ROTINA } from "./apoio/sentinelas";

const OUTRA_SENHA = "outra senha bem longa";
const inicio = (page: Page) => page.goto("/projetos").then(() => new URL(page.url()).pathname);

test("actions chamadas direto respeitam o projeto e o papel de quem chama (C39, C40)", async ({ page, browser }) => {
  const { id, nome, coordenador, em } = await projetoComCoordenador(browser);
  const ataques = [
    ["alterarProjeto", { projetoId: id, nome: "Projeto invadido" }],
    ["convidarMembro", { projetoId: id, email: "invasor@exemplo.com", papel: "COORDENADOR" }],
  ] as const;

  for (const [quem, codigo] of [
    [null, "NAO_AUTENTICADO"],
    ["Coordenador", "NAO_ENCONTRADO"],
    ["Leitor", "NAO_ENCONTRADO"],
  ] as const) {
    if (quem) await entrarComo(page, quem);
    for (const [action, dados] of ataques) {
      expect(await chamarAction(page, action, dados), `${quem} ${action}`).toContain(`"codigo":"${codigo}"`);
    }
  }

  const semeado = await abrirDaLista(page, PROJETO_SEMEADO);
  for (const [action, dados] of ataques) {
    const resposta = await chamarAction(page, action, { ...dados, projetoId: semeado });
    expect(resposta, `Leitor ${action}`).toContain('"codigo":"NEGADO"');
  }

  await coordenador.goto(em("configuracoes/membros"));
  await expect(coordenador.getByRole("banner")).toContainText(nome);
  await expect(coordenador.getByText("invasor@exemplo.com")).toHaveCount(0);
});

test("pular o layout na navegação não pula a permissão da página", async ({ page, browser }) => {
  await entrarComo(page, "Coordenador");
  const id = await abrirDaLista(page, PROJETO_SEMEADO);
  const folha = ["__PAGE__", {}, null, "refetch"];
  const arvore = ["", { children: ["(sessao)", { children: ["p", { children: [["projetoId", id, "d", null], { children: ["configuracoes", { children: ["membros", { children: folha }] }] }] }] }] }];
  const buscar = async (quem: Page) =>
    (
      await quem.request.get(`/p/${id}/configuracoes/membros`, {
        headers: { RSC: "1", "Next-Router-State-Tree": encodeURIComponent(JSON.stringify(arvore)) },
      })
    ).text();

  expect(await buscar(page)).toContain("coordenador@teste.local");
  const leitor = await outraPessoa(browser);
  await entrarComo(leitor, "Leitor");
  for (const quem of [leitor, await outraPessoa(browser)]) {
    const corpo = await buscar(quem);
    expect(corpo).not.toContain("teste.local");
    expect(corpo).not.toContain(PROJETO_SEMEADO);
  }
});

test("trocar a senha e sair derrubam as sessões copiadas (C38)", async ({ page, browser }) => {
  const email = emailNovo();
  await cadastrarPelaTela(page, email);
  await criarSenhaPelaTela(page, email);
  const outroAparelho = await outraPessoa(browser);
  await outroAparelho.goto("/entrar");
  await entrarPelaTela(outroAparelho, email);
  await expect(outroAparelho).toHaveURL("/projetos");

  await page.goto("/perfil");
  await page.getByLabel("Senha atual").fill(SENHA);
  await page.getByLabel("Nova senha").fill(OUTRA_SENHA);
  await page.getByRole("button", { name: "Trocar a senha" }).click();
  await expect(page.getByText("Senha trocada")).toBeVisible();
  expect(await inicio(page)).toBe("/projetos");
  expect(await inicio(outroAparelho)).toBe("/entrar");
  expect(await chamarAction(outroAparelho, "alterarPerfil", { nome: "Invasor" }, "/perfil")).toContain("NAO_AUTENTICADO");

  const comCopia = await outraPessoa(browser, { storageState: await page.context().storageState() });
  expect(await inicio(comCopia)).toBe("/projetos");
  await page.getByRole("button", { name: /^Conta/ }).click();
  await page.getByRole("menuitem", { name: "Sair" }).click();
  await expect(page).toHaveURL("/entrar");
  expect(await inicio(comCopia)).toBe("/entrar");
});

test("quem ocupou o e-mail alheio pelo convite de outro projeto perde o acesso (C56)", async ({ browser }) => {
  const [doInvasor, daAna] = await Promise.all([projetoComCoordenador(browser), projetoComCoordenador(browser)]);
  const email = emailNovo();
  for (const { coordenador, em } of [doInvasor, daAna]) await coordenador.goto(em("configuracoes/membros"));
  const repassado = await convidarPelaTela(doInvasor.coordenador, { email, papel: "Leitor" });
  const invasor = await outraPessoa(browser);
  await criarContaPeloLink(invasor, repassado!, "Invasor");
  await convidarPelaTela(daAna.coordenador, { email, papel: "Leitor" });
  await invasor.goto("/projetos");
  await expect(invasor.getByRole("link", { name: daAna.nome })).toHaveCount(0);

  const ana = await outraPessoa(browser);
  await cadastrarPelaTela(ana, email);
  await criarSenhaPelaTela(ana, email, OUTRA_SENHA);
  await expect(ana.getByRole("link", { name: daAna.nome })).toBeVisible();
  expect(await inicio(invasor)).toBe("/entrar");
  await entrarPelaTela(invasor, email);
  await expect(invasor.getByRole("main").getByRole("alert")).toHaveText("E-mail ou senha incorretos.");

  const reuso = { codigo: await codigoRecebido(email), senha: SENHA };
  expect(await chamarAction(invasor, "criarSenha", reuso, "/confirmar")).toContain("Este link não vale mais");
});

test("o código enviado ao navegador não traz segredos nem usuários de teste", () => {
  const pasta = ".next/static";
  const arquivos = readdirSync(pasta, { recursive: true, encoding: "utf8" }).filter((nome) => nome.endsWith(".js"));
  expect(arquivos.length).toBeGreaterThan(0);
  const codigo = arquivos.map((nome) => readFileSync(join(pasta, nome), "utf8")).join("\n");
  for (const segredo of ["senha-de-teste", "teste.local", "SUPABASE_", "DATABASE_URL", "sb_secret_", "cde_sessao"]) {
    expect(codigo.includes(segredo), segredo).toBe(false);
  }
});

/** Os nomes das variáveis, os valores que o servidor do teste recebeu e o endereço do R2. */
const SEGREDOS = [
  ...Object.entries(CHAVES_FALSAS_DO_R2).flat(),
  "r2.cloudflarestorage.com",
  "CRON_SECRET",
  SEGREDO_FALSO_DA_ROTINA,
  "EMAIL_SMTP_",
];

test("nenhuma chave do R2 nem o segredo da rotina chega ao navegador, no código, nas telas ou nas respostas das actions (C77)", async ({ browser }) => {
  const pasta = ".next/static";
  const estaticos = readdirSync(pasta, { recursive: true, withFileTypes: true }).filter((item) => item.isFile());
  expect(estaticos.length).toBeGreaterThan(0);
  for (const { parentPath, name } of estaticos) {
    const conteudo = readFileSync(join(parentPath, name), "latin1");
    for (const segredo of SEGREDOS) expect(conteudo.includes(segredo), `${segredo} em ${name}`).toBe(false);
  }

  const { projetista: page, codigo, em } = await projetoComProjetista(browser);
  const servidor = new URL(page.url()).origin;
  const respostas: Promise<{ tipo: string; texto: string }>[] = [];
  // O navegador descarta o corpo das respostas ao carregar outra página: antes disso, todas precisam ter sido lidas.
  const carregar = async (endereco: string) => {
    await page.waitForLoadState("networkidle");
    await Promise.all(respostas);
    await page.goto(endereco);
  };
  await page.waitForLoadState("networkidle");
  page.on("response", (resposta) => {
    const pedido = resposta.request();
    const { origin, pathname } = new URL(pedido.url());
    if (origin !== servidor || !pathname.startsWith("/p/")) return;
    const tipo = pedido.method() === "POST" ? "action" : pedido.headers().rsc ? "RSC" : "HTML";
    const ler = async () => `${JSON.stringify(await resposta.allHeaders())}\n${await resposta.text()}`;
    respostas.push(ler().then((texto) => ({ tipo: `${tipo} de ${pathname.split("/")[3]}`, texto })));
  });

  await carregar(em("documentos"));
  await abrirEnvio(page);
  await escolher(page, arquivo(`${codigo}-ARQ-EX-PL-F001-R00.pdf`));
  await enviarTudo(page, 1);
  await carregar(em("enviar"));
  await page.getByRole("navigation", { name: "Navegação do projeto" }).getByRole("link", { name: "Documentos" }).click();
  await linhasDaLista(page).first().getByRole("link").click();
  const baixado = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar PDF" }).click();
  await baixado;

  const recebidas = await Promise.all(respostas);
  const tipos = new Set(recebidas.map(({ tipo }) => tipo));
  for (const tela of ["documentos", "enviar"]) {
    for (const tipo of ["HTML", "RSC", "action"]) expect(tipos).toContain(`${tipo} de ${tela}`);
  }
  // Prova de que as respostas foram lidas por inteiro: as de envio e de download trazem um endereço de arquivo.
  for (const tipo of ["action de enviar", "action de documentos"]) {
    expect(recebidas.some((recebida) => recebida.tipo === tipo && recebida.texto.includes('"url":')), tipo).toBe(true);
  }
  for (const { tipo, texto } of recebidas) {
    for (const segredo of SEGREDOS) expect(texto.includes(segredo), `${segredo} em ${tipo}`).toBe(false);
  }
});
