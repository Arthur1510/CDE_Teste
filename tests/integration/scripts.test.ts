import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { arquivosDaVersao, ESTADOS, wipMaisNovo } from "@/core/domain/documento";
import { lerEmail } from "@/core/domain/usuario";
import { escopoDeVisibilidade } from "@/core/domain/visibilidade";
import { listarPessoas } from "@/core/use-cases/abrir-projeto";
import { entrarNaConta } from "@/core/use-cases/entrar-na-conta";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import { credencialDeTeste, criarContainer, encerrarContainer, listarUsuariosDeTeste } from "@/infra/container";
import { conteudoDeTeste, DOCUMENTOS_DE_TESTE } from "@/infra/local/documentos-de-teste";
import { ArquivosEmDisco } from "@/infra/local/storage-local";
import { AGORA } from "../apoio/cenario";
import { abrirNavegador } from "./apoio/navegador";
import { provedorLocal } from "./apoio/provedores-de-auth";

let provedor: Awaited<ReturnType<typeof provedorLocal>>;
beforeAll(async () => {
  provedor = await provedorLocal();
  for (const [nome, valor] of Object.entries({ APP_RUNTIME: "local", APP_LOCAL_DIR: provedor.pasta, VERCEL: "", VERCEL_ENV: "" })) {
    vi.stubEnv(nome, valor);
  }
});
afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

/** Solta a pasta antes: só um processo a usa por vez. */
async function executar(script: string, argumentos: string[] = [], ambiente: Record<string, string> = {}) {
  await encerrarContainer();
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ["--import", "tsx", `src/infra/scripts/${script}.mts`, ...argumentos],
    { encoding: "utf8", env: { ...process.env, ...ambiente } },
  );
  return { status, stdout, stderr };
}

async function entrar(email: string, senha = credencialDeTeste(email)!.senha) {
  const { auth, unitOfWork } = await criarContainer(abrirNavegador().requisicao);
  const { identidade } = await entrarNaConta({ auth, unitOfWork, agora: AGORA }, { email, senha });
  return { unitOfWork, identidade, agora: AGORA };
}

describe("db:semear", () => {
  it("cria um usuário por papel e equipe, já no projeto, e pode ser repetido", async () => {
    expect(await listarUsuariosDeTeste()).toEqual([]);
    for (let vez = 0; vez < 2; vez += 1) expect(await executar("semear")).toMatchObject({ status: 0, stderr: "" });

    const administrador = await entrar("admin@teste.local");
    const { projetos, podeCriarProjeto } = await listarMeusProjetos(administrador);
    expect([podeCriarProjeto, projetos.map(({ papel }) => papel)]).toEqual([true, [null]]);

    const { membros, equipes, convites } = await listarPessoas(administrador, projetos[0].projeto.id);
    expect(membros.map(({ papel }) => papel.valor).sort()).toEqual([
      "COORDENADOR",
      "LEITOR",
      "OBRA",
      ...Array(5).fill("PROJETISTA"),
    ]);
    expect(equipes.map(({ membrosAtivos }) => membrosAtivos)).toEqual([1, 1, 1, 1, 1]);
    expect(convites).toEqual([]);
    for (const { email } of (await listarUsuariosDeTeste())!) await expect(entrar(email)).resolves.toBeDefined();
  });

  it("cria documentos em todos os estados, em três fases e em várias equipes, sem os repetir", async () => {
    const ler = async () => {
      const coordenador = await entrar("coordenador@teste.local");
      const { projetos } = await listarMeusProjetos(coordenador);
      const projetoId = projetos[0].projeto.id;
      return coordenador.unitOfWork.run(async (repositorios) => {
        const usuario = (await repositorios.usuarios.porEmail(lerEmail("coordenador@teste.local")))!;
        const membro = (await repositorios.projetos.membroAtivo(projetoId, usuario.id))!;
        const disciplinas = await repositorios.projetos.disciplinas(projetoId);
        const { documentos } = repositorios;
        const pastas = await documentos.semEscopo.pastas(projetoId);
        const dados = { disciplinasDoProjeto: disciplinas, fasesDaObra: [], liberacoes: [], pastas };
        const escopo = escopoDeVisibilidade(membro, dados, AGORA);
        const pagina = { ordem: "CODIGO", sentido: "CRESCENTE", pagina: 1, porPagina: 100 } as const;
        const { linhas } = await documentos.listar(escopo, {}, pagina);
        const revisoes = await Promise.all(linhas.map(({ documento: { id } }) => documentos.semEscopo.revisoes(id)));
        return { disciplinas, pastas, linhas, revisoes: revisoes.flat() };
      });
    };

    const antes = await ler();
    expect(await executar("semear")).toMatchObject({ status: 0, stderr: "" });
    expect(await ler()).toEqual(antes);

    const { disciplinas, pastas, linhas, revisoes } = antes;
    expect(linhas).toHaveLength(DOCUMENTOS_DE_TESTE.length);
    expect(new Set(revisoes.map(({ revisao }) => revisao.estado))).toEqual(new Set(ESTADOS));
    expect(new Set(linhas.map(({ documento }) => documento.fase)).size).toBe(3);
    const equipes = disciplinas.filter(({ id }) => linhas.some(({ documento }) => documento.disciplinaId === id));
    expect(new Set(equipes.map(({ equipeId }) => equipeId)).size).toBeGreaterThan(2);
    expect(pastas.map(({ nome }) => nome)).toEqual(["Pavimento tipo", "Plantas"]);

    const planta = linhas.find(({ exibida }) => exibida.codigo === "RIA-ARQ-EX-PL-F001")!;
    expect(planta.exibida).toMatchObject({ numero: 1, estado: "PUBLICADO", titulo: "Planta baixa do térreo" });
    expect(wipMaisNovo(planta.visiveis, planta.exibida)).toEqual({ numero: 2, estado: "WIP" });
    expect(linhas.find(({ exibida }) => exibida.codigo === "RIA-ARQ-EX-CT-F001")?.exibida.titulo).toBe("Corte F001");

    for (const { revisao, arquivos } of revisoes) {
      expect(arquivosDaVersao(arquivos, revisao.versaoAtual)).not.toEqual([]);
      for (const { nomeOriginal, versaoInterna, formato, tamanho, sha256 } of arquivos) {
        const conteudo = conteudoDeTeste(nomeOriginal, versaoInterna, formato);
        expect([tamanho, sha256]).toEqual([conteudo.length, createHash("sha256").update(conteudo).digest("hex")]);
      }
    }
  });

  it("cria pedidos nas quatro situações e uma publicada com ressalvas (F03)", async () => {
    const coordenador = await entrar("coordenador@teste.local");
    const { projetos } = await listarMeusProjetos(coordenador);
    const tudo = { disciplinas: "TODAS", fases: "TODAS", pastas: "TODAS", estados: ESTADOS } as const;
    const { lidas, rafael } = await coordenador.unitOfWork.run(async ({ documentos, usuarios }) => {
      const pagina = { ordem: "CODIGO", sentido: "CRESCENTE", pagina: 1, porPagina: 100 } as const;
      const { linhas } = await documentos.listar({ projetoId: projetos[0].projeto.id, regras: [tudo] }, {}, pagina);
      const revisoes = await Promise.all(linhas.map(({ documento: { id } }) => documentos.semEscopo.revisoes(id)));
      return { lidas: revisoes.flat(), rafael: (await usuarios.porEmail(lerEmail("coordenador@teste.local")))!.id };
    });

    for (const { revisao, submissoes } of lidas) {
      // Só se chega a Compartilhado, Publicado e Arquivado, nos dados de teste, por um pedido aprovado.
      if (revisao.estado !== "WIP") expect(submissoes.map(({ situacao }) => situacao), revisao.codigo).toEqual(["APROVADA"]);
      const publicada = revisao.estado === "PUBLICADO";
      expect([revisao.publicadaEm !== null, revisao.publicadaPor]).toEqual([publicada, publicada ? rafael : null]);
    }
    const doWip = lidas.filter(({ revisao }) => revisao.estado === "WIP").map(({ submissoes }) => submissoes[0]?.situacao ?? null);
    expect(doWip.toSorted()).toEqual(["CANCELADA", "DEVOLVIDA", "PENDENTE", null].toSorted());
    expect(lidas.filter(({ revisao }) => revisao.ressalvas !== null).map(({ revisao }) => revisao.estado)).toEqual(["PUBLICADO"]);
  });

  it("grava os arquivos dos documentos, também os que faltam de quem já semeou, e não mexe nos que existem", async () => {
    const administrador = await entrar("admin@teste.local");
    const { projetos } = await listarMeusProjetos(administrador);
    const tudo = { disciplinas: "TODAS", fases: "TODAS", pastas: "TODAS", estados: ESTADOS } as const;
    const revisoes = await administrador.unitOfWork.run(async ({ documentos }) => {
      const pagina = { ordem: "CODIGO", sentido: "CRESCENTE", pagina: 1, porPagina: 100 } as const;
      const escopo = { projetoId: projetos[0].projeto.id, regras: [tudo] };
      const { linhas } = await documentos.listar(escopo, {}, pagina);
      return (await Promise.all(linhas.map(({ documento: { id } }) => documentos.semEscopo.revisoes(id)))).flat();
    });
    const arquivos = revisoes.flatMap(({ revisao, arquivos }) => arquivos.map((arquivo) => ({ revisao, ...arquivo })));
    expect(arquivos.length).toBeGreaterThan(DOCUMENTOS_DE_TESTE.length);

    const emDisco = new ArquivosEmDisco(provedor.pasta);
    const conferirTodos = async () => {
      for (const { revisao, chaveStorage, nomeOriginal, versaoInterna, formato, tamanho } of arquivos) {
        const nomeParaDownload = `${revisao.codigo}-R0${revisao.numero}.${formato.toLowerCase()}`;
        expect(await emDisco.ler(chaveStorage)).toMatchObject({ tamanho, nomeParaDownload });
        const gravado = Buffer.concat(await emDisco.abrir(chaveStorage).toArray());
        expect(gravado.equals(conteudoDeTeste(nomeOriginal, versaoInterna, formato)), nomeOriginal).toBe(true);
      }
    };
    await conferirTodos();

    const [primeiro, ...demais] = arquivos;
    const inicial = await emDisco.ler(primeiro.chaveStorage);
    for (const { chaveStorage } of demais) await emDisco.apagar(chaveStorage);
    expect(await executar("semear")).toMatchObject({ status: 0, stderr: "" });
    await conferirTodos();
    expect(await emDisco.ler(primeiro.chaveStorage)).toEqual(inicial);
  });

  it("é recusado no modo de nuvem", async () => {
    const nuvem = {
      APP_RUNTIME: "cloud",
      DATABASE_URL: "postgresql://usuario:senha@127.0.0.1:1/postgres",
      SUPABASE_URL: "https://projeto.invalid",
      SUPABASE_SECRET_KEY: "sb_secret_de-teste",
    };
    expect(await executar("semear", [], nuvem)).toMatchObject({
      status: 1,
      stderr: expect.stringContaining("só existem no modo local"),
    });
  });
});

describe("admin:conceder", () => {
  it("concede a quem confirmou o e-mail e recusa os demais", async () => {
    expect(await executar("conceder-administrador", ["Leitor@teste.local"])).toMatchObject({ status: 0, stderr: "" });
    expect((await listarMeusProjetos(await entrar("leitor@teste.local"))).podeCriarProjeto).toBe(true);

    // Conta que nunca passou pelo link do e-mail, como a criada pelo link de um convite.
    const email = provedor.emailNovo();
    await provedor.auth().criarConta({ nome: "Outra pessoa", email, senha: "senha de outra pessoa" });
    await entrar(email, "senha de outra pessoa");
    for (const [argumentos, motivo] of [
      [[email], "não foi confirmado"],
      [["ninguem@exemplo.com"], "Nenhuma conta"],
      [[], "Informe o e-mail"],
    ] as const) {
      const { status, stderr } = await executar("conceder-administrador", [...argumentos]);
      expect([status, stderr]).toEqual([1, expect.stringContaining(motivo)]);
      expect(stderr).not.toContain("    at ");
    }
    expect((await listarMeusProjetos(await entrar(email, "senha de outra pessoa"))).podeCriarProjeto).toBe(false);
  });
});
