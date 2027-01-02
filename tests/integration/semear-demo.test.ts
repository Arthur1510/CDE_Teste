import { spawnSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ESTADOS } from "@/core/domain/documento";
import { lerEmail } from "@/core/domain/usuario";
import { TIPOS_DE_AVISO } from "@/core/domain/aviso";
import { escopoDeVisibilidade } from "@/core/domain/visibilidade";
import { entrarNaConta } from "@/core/use-cases/entrar-na-conta";
import { listarAvisos } from "@/core/use-cases/listar-avisos";
import { listarFila } from "@/core/use-cases/listar-fila";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import { credencialDeTeste, criarContainer, encerrarContainer } from "@/infra/container";
import { APONTAMENTOS_DEMO, DOCUMENTOS_DEMO, PROJETO_DEMO } from "@/infra/local/dados-demo";
import { ArquivosEmDisco } from "@/infra/local/storage-local";
import { PARTICIPANTES_DE_TESTE } from "@/infra/local/usuarios-de-teste";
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

async function executar(script: string, ambiente: Record<string, string> = {}) {
  await encerrarContainer();
  return spawnSync(process.execPath, ["--import", "tsx", `src/infra/scripts/${script}.mts`], {
    encoding: "utf8",
    env: { ...process.env, ...ambiente },
  });
}

async function entrar(email: string) {
  const { auth, unitOfWork } = await criarContainer(abrirNavegador().requisicao);
  const { identidade } = await entrarNaConta({ auth, unitOfWork, agora: AGORA }, { email, senha: credencialDeTeste(email)!.senha });
  return { unitOfWork, identidade, agora: AGORA };
}

describe("db:semear:demo", () => {
  it("popula projeto realista completo com PDFs vetoriais, subpastas, aprovações e apontamentos sem quebrar idempotência", async () => {
    expect(await executar("semear-demo")).toMatchObject({ status: 0, stderr: "" });
    // Repetir não duplica projeto, documentos nem apontamentos.
    expect(await executar("semear-demo")).toMatchObject({ status: 0, stderr: "" });

    const coordenador = await entrar("coordenador@teste.local");
    const { projetos } = await listarMeusProjetos(coordenador);
    const demo = projetos.find(({ projeto }) => projeto.codigo === PROJETO_DEMO.codigo);
    expect(demo).toBeDefined();
    const projetoId = demo!.projeto.id;

    const dados = await coordenador.unitOfWork.run(async (repositorios) => {
      const usuario = (await repositorios.usuarios.porEmail(lerEmail("coordenador@teste.local")))!;
      const membro = (await repositorios.projetos.membroAtivo(projetoId, usuario.id))!;
      const disciplinas = await repositorios.projetos.disciplinas(projetoId);
      const pastas = await repositorios.documentos.semEscopo.pastas(projetoId);
      const escopoDocs = escopoDeVisibilidade(membro, { disciplinasDoProjeto: disciplinas, fasesDaObra: [], liberacoes: [], pastas }, AGORA);
      const { linhas } = await repositorios.documentos.listar(escopoDocs, {}, { ordem: "CODIGO", sentido: "CRESCENTE", pagina: 1, porPagina: 100 });
      const revisoes = (await Promise.all(linhas.map(({ documento: { id } }) => repositorios.documentos.semEscopo.revisoes(id)))).flat();
      const apontamentos = await repositorios.apontamentos.listar(
        { projetoId, acesso: "TODOS_PROJETO" },
        { status: "TODOS" },
        { ordem: "CRIADO_EM", sentido: "CRESCENTE", pagina: 1, porPagina: 100 },
      );
      return { disciplinas, pastas, linhas, revisoes, apontamentos };
    });

    expect(dados.linhas).toHaveLength(DOCUMENTOS_DEMO.length);
    expect(dados.pastas.length).toBeGreaterThanOrEqual(8);
    expect(new Set(dados.revisoes.map(({ revisao }) => revisao.estado))).toEqual(new Set(ESTADOS));
    expect(dados.apontamentos.total).toBe(APONTAMENTOS_DEMO.length);

    // Verifica fila de aprovações (pedidos pendentes com destinos agendados + revisões para publicar)
    const filaPedidos = await listarFila(coordenador, { projetoId, parametros: { aba: "pedidos" } });
    expect(filaPedidos.itens.length).toBeGreaterThanOrEqual(4);
    expect(filaPedidos.itens.some((item) => (item.apontamentosEmAberto?.length ?? 0) > 0)).toBe(true);
    const filaPublicar = await listarFila(coordenador, { projetoId, parametros: { aba: "publicar" } });
    expect(filaPublicar.itens.length).toBeGreaterThanOrEqual(4);

    // Avisos de todos os tipos, antigos já lidos e recentes por ler, uma vez só mesmo repetindo o script.
    const avisosDe = async (email: string) => {
      const contexto = { ...(await entrar(email)), agora: new Date() };
      const paginas = [1, 2, 3].map((pagina) => listarAvisos(contexto, { projetoId, parametros: { filtro: "todos", pagina: String(pagina) } }));
      const [primeira, ...outras] = await Promise.all(paginas);
      return { ...primeira, avisos: [primeira, ...outras].flatMap(({ avisos }) => avisos) };
    };
    const porPessoa = new Map<string, Awaited<ReturnType<typeof avisosDe>>>();
    for (const { email } of PARTICIPANTES_DE_TESTE) porPessoa.set(email, await avisosDe(email));
    const todos = [...porPessoa.values()].flatMap(({ avisos }) => avisos);
    expect(new Set(todos.map(({ tipo }) => tipo))).toEqual(new Set(TIPOS_DE_AVISO));
    for (const [email, { naoLidos }] of porPessoa) expect(naoLidos, email).toBeGreaterThan(0);
    expect(todos.some(({ lido }) => lido)).toBe(true);
    const daObra = porPessoa.get("obra@teste.local")!.avisos;
    expect(daObra.filter(({ tipo }) => tipo === "REVISAO_SUBSTITUIDA")).toMatchObject([{ lido: false }]);
    const daArquitetura = porPessoa.get("projetista.arq@teste.local")!.avisos;
    expect(daArquitetura.find(({ tipo }) => tipo === "PEDIDO_APROVADO")).toMatchObject({ lido: false, itens: { length: 3 } });

    // Confere PDF vetorial válido e PNG 640x400 real em disco
    const emDisco = new ArquivosEmDisco(provedor.pasta);
    const primeiroPdf = dados.revisoes.flatMap(({ arquivos }) => arquivos).find(({ formato }) => formato === "PDF")!;
    const bytesPdf = Buffer.concat(await emDisco.abrir(primeiroPdf.chaveStorage).toArray());
    expect(bytesPdf.subarray(0, 8).toString("ascii")).toBe("%PDF-1.4");
    expect(bytesPdf.length).toBeGreaterThan(2_000);

    const comImagem = dados.apontamentos.itens.find(({ totalImagens }) => totalImagens > 0)!;
    const detalhe = await coordenador.unitOfWork.run(({ apontamentos }) =>
      apontamentos.abrir({ projetoId, acesso: "TODOS_PROJETO" }, comImagem.apontamento.id),
    );
    const bytesPng = Buffer.concat(await emDisco.abrir(detalhe!.imagens[0].chaveStorage).toArray());
    expect(bytesPng.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    expect(bytesPng.readUInt32BE(16)).toBe(640);
    expect(bytesPng.readUInt32BE(20)).toBe(400);
  });

  it("é recusado no modo de nuvem", async () => {
    const nuvem = {
      APP_RUNTIME: "cloud",
      DATABASE_URL: "postgresql://usuario:senha@127.0.0.1:1/postgres",
      SUPABASE_URL: "https://projeto.invalid",
      SUPABASE_SECRET_KEY: "sb_secret_de-teste",
    };
    expect(await executar("semear-demo", nuvem)).toMatchObject({
      status: 1,
      stderr: expect.stringContaining("só existe no modo local"),
    });
  });
});
