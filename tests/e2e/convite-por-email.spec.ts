import { readdir, readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { cadastrarPelaTela, criarSenhaPelaTela, emailNovo } from "./apoio/conta";
import {
  abrirDaLista,
  criarContaPeloLink,
  linkMostrado,
  outraPessoa,
  projetoComCoordenador,
  projetoNaLista,
} from "./apoio/projeto";
import { conferirFolgaDeToque } from "./apoio/tela";

const PASTA = ".local/e2e/emails";

/** As que falam do projeto, da mais antiga à mais nova. Saem antes da resposta da action: não é preciso esperar. */
async function mensagensSobre(projeto: string, email: string): Promise<string[]> {
  const nomes = (await readdir(PASTA)).sort();
  const textos = await Promise.all(nomes.map((nome) => readFile(`${PASTA}/${nome}`, "utf8")));
  return textos.filter((texto) => texto.startsWith(`Para: ${email}\n`) && texto.includes(projeto));
}

const linkDa = (mensagem: string) => /https?:\/\/\S+/.exec(mensagem)![0];

async function convidar(page: Page, email: string) {
  await page.getByRole("button", { name: "Convidar", exact: true }).click();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Papel").selectOption({ label: "Obra" });
  await page.getByRole("button", { name: "Criar convite" }).click();
  await expect(page.getByRole("heading", { name: "Convite criado" })).toBeVisible();
}

test("a tela diz que o e-mail foi enviado e mantém o link; o da mensagem leva à entrada no projeto (C38)", async ({
  browser,
}) => {
  const { coordenador, nome, em } = await projetoComCoordenador(browser);
  await coordenador.goto(em("configuracoes/membros"));
  const email = emailNovo();
  await convidar(coordenador, email);

  const resultado = coordenador.getByRole("group", { name: `E-mail enviado a ${email}` });
  await expect(resultado).toBeFocused();
  const link = await linkMostrado(coordenador);
  await coordenador.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await resultado.getByRole("button", { name: "Copiar link" }).click();
  await expect(coordenador.getByText("Link copiado")).toBeVisible();
  expect(await coordenador.evaluate(() => navigator.clipboard.readText())).toBe(link);

  const mensagens = await mensagensSobre(nome, email);
  expect(mensagens).toHaveLength(1);
  expect(mensagens[0]).toContain(`Assunto: CDE: convite para o projeto ${nome}\n`);
  expect(mensagens[0]).toContain("O seu papel: Obra.");
  expect(linkDa(mensagens[0])).toBe(link);

  const convidada = await outraPessoa(browser);
  await criarContaPeloLink(convidada, linkDa(mensagens[0]), "Olga da Obra");
  await expect(projetoNaLista(convidada, nome)).toContainText("Obra");
  await abrirDaLista(convidada, nome);
  await expect(convidada.getByRole("heading", { name: "Documentos" })).toBeVisible();
});

test("o novo link também vai por e-mail, e em 360 px o resultado cabe na tela (C38)", async ({ browser }) => {
  const { coordenador, nome, em } = await projetoComCoordenador(browser);
  await coordenador.setViewportSize({ width: 360, height: 640 });
  await coordenador.goto(em("configuracoes/membros"));
  const email = emailNovo();
  await convidar(coordenador, email);
  const primeiro = await linkMostrado(coordenador);
  await coordenador.getByRole("button", { name: "Fechar" }).click();

  await coordenador.getByRole("button", { name: email }).click();
  await coordenador.getByRole("button", { name: "Gerar novo link" }).click();
  await coordenador.getByRole("button", { name: "Gerar link" }).click();
  const resultado = coordenador.getByRole("group", { name: `E-mail enviado a ${email}` });
  await expect(resultado).toBeVisible();
  await conferirFolgaDeToque(coordenador, resultado);

  const segundo = await linkMostrado(coordenador);
  expect(segundo).not.toBe(primeiro);
  expect((await mensagensSobre(nome, email)).map(linkDa)).toEqual([primeiro, segundo]);
});

test("quem já tem conta entra na hora, e a tela diz que a pessoa foi avisada, sem link (C38)", async ({ page, browser }) => {
  const email = emailNovo();
  await cadastrarPelaTela(page, email);
  await criarSenhaPelaTela(page, email);

  const { coordenador, nome, em } = await projetoComCoordenador(browser);
  await coordenador.goto(em("configuracoes/membros"));
  await convidar(coordenador, email);
  const resultado = coordenador.getByRole("group", { name: `${email} já tem conta e entrou no projeto` });
  await expect(resultado).toContainText("Enviamos um e-mail para avisar.");
  await expect(coordenador.getByLabel("Link do convite")).toHaveCount(0);

  const [mensagem] = await mensagensSobre(nome, email);
  expect(mensagem).toContain(`Assunto: CDE: você entrou no projeto ${nome}\n`);
  expect(mensagem).not.toContain("/convite/");
  await page.goto(linkDa(mensagem));
  await expect(page).toHaveURL(em("documentos"));
  await expect(page.getByRole("heading", { name: "Documentos" })).toBeVisible();
});
