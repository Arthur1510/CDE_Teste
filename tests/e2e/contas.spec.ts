import { expect, test } from "@playwright/test";
import {
  cadastrarPelaTela,
  codigoRecebido,
  criarSenhaPelaTela,
  emailNovo,
  entrarPelaTela,
  linkDoConvite,
  SENHA,
} from "./apoio/conta";
import { convidarPelaTela, projetoComCoordenador, projetoNaLista } from "./apoio/projeto";
import { conteudo, percorrerComTab, sobraNaLargura } from "./apoio/tela";

test("cadastro: a senha nasce no link do e-mail, e abri-lo não o gasta (C36, C38)", async ({ page, request }) => {
  const email = emailNovo();
  await cadastrarPelaTela(page, email);
  const codigo = await codigoRecebido(email);
  for (let visita = 0; visita < 3; visita += 1) {
    expect((await request.get(`/confirmar?codigo=${codigo}`)).status()).toBe(200);
  }

  await criarSenhaPelaTela(page, email);
  await expect(page.getByRole("heading", { name: "Meus projetos" })).toBeVisible();

  await page.goto(`/confirmar?codigo=${codigo}`);
  await page.getByLabel("Nova senha").fill(SENHA);
  await page.getByRole("button", { name: "Criar senha e entrar" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Este link não vale mais. Peça um novo.");
});

test("cadastro e recuperação mostram a mesma mensagem, exista ou não a conta (C41)", async ({ page }) => {
  const comConta = emailNovo();
  await cadastrarPelaTela(page, comConta);
  const esperado = await conteudo(page);

  await cadastrarPelaTela(page, comConta);
  expect(await conteudo(page)).toBe(esperado);
  for (const email of [comConta, emailNovo()]) {
    await page.goto("/recuperar");
    await page.getByLabel("E-mail").fill(email);
    await page.getByRole("button", { name: "Enviar link" }).click();
    await expect(page.getByRole("heading", { name: "Veja o seu e-mail" })).toBeVisible();
    expect(await conteudo(page)).toBe(esperado);
  }
});

test("depois do login, ?voltar= só leva a endereços do próprio site (C41)", async ({ page, baseURL }) => {
  const email = emailNovo();
  await cadastrarPelaTela(page, email);
  await criarSenhaPelaTela(page, email);

  const destinos = [
    ["/projetos?ordem=nome", "/projetos?ordem=nome"],
    ["//example.com", "/projetos"],
    ["/\\example.com", "/projetos"],
    ["https:example.com", "/projetos"],
    ["/.//example.com", "/projetos"],
    ["/\t/example.com", "/projetos"],
    ["javascript:alert(1)", "/projetos"],
  ];
  for (const [voltar, destino] of destinos) {
    await page.context().clearCookies();
    await page.goto(`/entrar?voltar=${encodeURIComponent(voltar)}`);
    await entrarPelaTela(page, email);
    await expect(page, voltar).toHaveURL(`${baseURL}${destino}`);
  }
});

test("uma página que exige sessão leva ao login e de volta a ela; sair encerra a sessão", async ({ page }) => {
  await page.goto("/projetos");
  await expect(page).toHaveURL("/entrar?voltar=%2Fprojetos");
  await page.getByLabel("Projetista · Estrutura").check();
  await page.getByRole("button", { name: "Entrar como usuário de teste" }).click();
  await expect(page).toHaveURL("/projetos");
  await expect(projetoNaLista(page, "Residencial Ipê Amarelo")).toContainText("Projetista · Estrutura");

  await page.getByRole("button", { name: /^Conta/ }).click();
  await page.getByRole("menuitem", { name: "Sair" }).click();
  await expect(page).toHaveURL("/entrar");
  await page.goto("/projetos");
  await expect(page).toHaveURL(/\/entrar/);
});

test("convite vencido, usado, cancelado e inexistente mostram a mesma tela, com o mesmo status (C41)", async ({ page }) => {
  const telas = [];
  for (const endereco of [
    await linkDoConvite("vencido"),
    await linkDoConvite("usado"),
    await linkDoConvite("cancelado"),
    "/convite/inexistente",
  ]) {
    const resposta = await page.goto(endereco);
    telas.push({ status: resposta?.status(), titulo: await page.title(), texto: await conteudo(page) });
  }
  expect(telas[0]).toMatchObject({ status: 404, texto: expect.stringContaining("Convite não encontrado ou vencido") });
  for (const tela of telas) expect(tela).toEqual(telas[0]);
});

test("pelo convite, a pessoa cria a conta e entra no projeto", async ({ page }) => {
  const resposta = await page.goto(await linkDoConvite("contaNova"));
  expect(resposta?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(page.getByLabel("E-mail")).toHaveValue("conta-nova@exemplo.com");
  await expect(page.getByLabel("E-mail")).not.toBeEditable();
  await page.getByLabel("Nome").fill("Olga");
  await page.getByLabel("Crie uma senha").fill(SENHA);
  await page.getByRole("button", { name: "Criar conta e entrar no projeto" }).click();
  await expect(page).toHaveURL("/projetos");
  await expect(projetoNaLista(page, "Residencial Ipê Amarelo")).toContainText("Obra");
});

test("pelo convite, quem já tem conta é levado a entrar com ela", async ({ page }) => {
  // Já cadastrada, mas ainda sem senha: o convite não pode criá-la (ADR-006).
  await cadastrarPelaTela(page, "conta-existente@exemplo.com");
  await codigoRecebido("conta-existente@exemplo.com");
  await page.goto(await linkDoConvite("contaExistente"));
  await page.getByLabel("Nome").fill("Olga");
  await page.getByLabel("Crie uma senha").fill(SENHA);
  await page.getByRole("button", { name: "Criar conta e entrar no projeto" }).click();
  await expect(page.getByText("Já existe uma conta com este e-mail.")).toBeVisible();
  await expect(page.getByLabel("Senha")).toBeFocused();
  await page.getByLabel("Senha").fill(SENHA);
  await page.getByRole("button", { name: "Entrar no projeto" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("E-mail ou senha incorretos.");

  await criarSenhaPelaTela(page, "conta-existente@exemplo.com");
  await expect(projetoNaLista(page, "Residencial Ipê Amarelo")).toContainText("Obra");
});

test("o convite de outra pessoa não revela o e-mail dela e permite trocar de conta (C37)", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("Leitor").check();
  await page.getByRole("button", { name: "Entrar como usuário de teste" }).click();
  await expect(page).toHaveURL("/projetos");

  await page.goto(await linkDoConvite("outraPessoa"));
  await expect(page.getByRole("heading", { name: "Este convite é para outra pessoa" })).toBeVisible();
  expect(await conteudo(page)).toContain("o•••@exemplo.com");
  expect(await page.content()).not.toContain("outra-pessoa@exemplo.com");

  await page.getByRole("button", { name: "Sair desta conta" }).click();
  await expect(page.getByLabel("E-mail")).toHaveValue("outra-pessoa@exemplo.com");
});

test.describe("erros (C51)", () => {
  test("aparecem junto do campo ou do formulário, e o que foi digitado permanece", async ({ page }) => {
    await page.goto("/cadastro");
    await page.getByLabel("Nome").fill("Ana Ribeiro");
    await page.getByLabel("E-mail").fill("ana@");
    await page.getByRole("button", { name: "Enviar link" }).click();
    await expect(page.getByLabel("E-mail")).toHaveAccessibleDescription("Informe um e-mail válido.");
    await expect(page.getByLabel("E-mail")).toBeFocused();
    await expect(page.getByLabel("E-mail")).toHaveValue("ana@");
    await expect(page.getByLabel("Nome")).toHaveValue("Ana Ribeiro");

    await page.goto("/entrar");
    await entrarPelaTela(page, "ninguem@exemplo.com", "senha errada");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("E-mail ou senha incorretos.");
    await expect(page.getByRole("main").getByRole("alert")).toBeFocused();
    await expect(page.getByLabel("E-mail")).toHaveValue("ninguem@exemplo.com");
    await expect(page.getByLabel("Senha", { exact: true })).toHaveValue("senha errada");
  });

  test("no convite, o nome e a senha permanecem mesmo quando a conta já existia", async ({ page, browser }) => {
    const { coordenador, em } = await projetoComCoordenador(browser);
    const email = emailNovo();
    await cadastrarPelaTela(page, email);
    await codigoRecebido(email);
    await coordenador.goto(em("configuracoes/membros"));
    await page.goto((await convidarPelaTela(coordenador, { email, papel: "Leitor" }))!);

    await page.getByLabel("Nome").fill("Olga");
    await page.getByLabel("Crie uma senha").fill(SENHA);
    await page.getByRole("button", { name: "Criar conta e entrar no projeto" }).click();
    await expect(page.getByText("Já existe uma conta com este e-mail.")).toBeVisible();
    await expect(page.getByLabel("Senha")).toHaveValue(SENHA);
    await page.getByRole("button", { name: "Entrar no projeto" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("E-mail ou senha incorretos.");
    await expect(page.getByLabel("Senha")).toHaveValue(SENHA);

    await page.getByRole("button", { name: "Ainda não tenho conta" }).click();
    await expect(page.getByLabel("Nome")).toHaveValue("Olga");
    await expect(page.getByLabel("Crie uma senha")).toHaveValue(SENHA);
  });

  test("depois do sucesso, a senha sai da tela antes mesmo de a próxima abrir", async ({ page }) => {
    const email = emailNovo();
    await cadastrarPelaTela(page, email);
    await page.goto(`/confirmar?codigo=${await codigoRecebido(email)}`);
    let liberar = () => {};
    const liberada = new Promise<void>((resolver) => (liberar = resolver));
    await page.route(/\/projetos(\?|$)/, async (rota) => {
      await liberada;
      await rota.continue();
    });
    await page.getByLabel("Nova senha").fill(SENHA);
    await page.getByRole("button", { name: "Criar senha e entrar" }).click();
    await expect(page.getByLabel("Nova senha")).toHaveValue("");
    await expect(page).toHaveURL(/\/confirmar/);
    liberar();
    await expect(page).toHaveURL("/projetos");
  });

  test("sem conexão, o formulário avisa e guarda os dados", async ({ page, context }) => {
    await page.goto("/cadastro");
    await page.getByLabel("Nome").fill("Ana Ribeiro");
    await page.getByLabel("E-mail").fill("ana@exemplo.com");
    await context.setOffline(true);
    await page.getByRole("button", { name: "Enviar link" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Não foi possível concluir");
    await expect(page.getByLabel("Nome")).toHaveValue("Ana Ribeiro");
    await context.setOffline(false);
    await page.getByRole("button", { name: "Enviar link" }).click();
    await expect(page.getByRole("heading", { name: "Veja o seu e-mail" })).toBeVisible();
  });
});

test.describe("em 360 px", () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test("as telas de conta cabem na largura e funcionam só com o teclado, com foco visível", async ({ page }) => {
    const convite = await linkDoConvite("celular");
    for (const endereco of ["/entrar", "/cadastro", "/recuperar", "/confirmar?codigo=x", convite, "/convite/x"]) {
      await page.goto(endereco);
      expect(await sobraNaLargura(page), endereco).toBe(0);
      await percorrerComTab(page, endereco);
    }

    await page.goto(convite);
    await page.getByLabel("E-mail").focus();
    await page.keyboard.press("Tab");
    await page.keyboard.type("Olga");
    await page.keyboard.press("Tab");
    await page.keyboard.type(SENHA);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/projetos");
  });
});
