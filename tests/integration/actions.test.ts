import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { actionAutenticada } from "@/app/_servidor/criar-action";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { abrirProjeto, listarPessoas } from "@/core/use-cases/abrir-projeto";
import { FORMATOS_INICIAIS } from "@/core/domain/formato";
import { PADRAO_INICIAL } from "@/core/domain/padrao-nomenclatura";
import { novaLiberacao, type DestinatarioDaLiberacao } from "@/core/domain/liberacao-pasta";
import { novaPasta } from "@/core/domain/pasta";
import { pedirAprovacao } from "@/core/domain/submissao";
import { concederAdministrador } from "@/core/use-cases/conceder-administrador";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import type { IUnitOfWork } from "@/core/ports/unit-of-work";
import { criarContainer, encerrarContainer } from "@/infra/container";
import { ContasEmArquivo } from "@/infra/local/contas-em-arquivo";
import { SENHA_DE_TESTE } from "@/infra/local/usuarios-de-teste";
import { iniciarEnvio } from "@/core/use-cases/iniciar-envio";
import { AGORA, criarCenario, type Cenario, type MontagemDeProjeto } from "../apoio/cenario";
import { arquivoCom } from "../apoio/envio";
import { gravarDocumento } from "./apoio/documentos";
import { abrirNavegador } from "./apoio/navegador";
import { terminarOQueFicouParaDepois, usarNavegador } from "./apoio/next-de-teste";
import { provedorLocal } from "./apoio/provedores-de-auth";
import { carregarTodasAsActions, type Action } from "./apoio/todas-as-actions";

vi.mock("next/headers", async () => (await import("./apoio/next-de-teste")).nextHeaders);
vi.mock("next/server", async () => (await import("./apoio/next-de-teste")).nextServer);

/** Chamadas por quem ainda não entrou. Incluir uma aqui é declarar que ela não depende de sessão. */
const PUBLICAS = [
  "app/(conta)/actions.ts#cadastrar",
  "app/(conta)/actions.ts#criarContaDoConvite",
  "app/(conta)/actions.ts#criarSenha",
  "app/(conta)/actions.ts#entrar",
  "app/(conta)/actions.ts#entrarComoUsuarioDeTeste",
  "app/(conta)/actions.ts#entrarPeloConvite",
  "app/(conta)/actions.ts#pedirRecuperacao",
];

/** Autenticadas que não recebem `projetoId`. */
const SEM_PROJETO = [
  "app/(conta)/actions.ts#aceitarConviteAberto",
  "app/(conta)/actions.ts#sair",
  "app/(sessao)/perfil/actions.ts#alterarPerfil",
  "app/(sessao)/perfil/actions.ts#alterarResumoPorEmail",
  "app/(sessao)/perfil/actions.ts#alterarSenha",
  "app/(sessao)/projetos/actions.ts#criarProjeto",
];

/** Tudo existe no projeto: a entrada só falha por causa de quem a envia. */
interface Alvo {
  /** De um projetista do projeto, com o arquivo já no armazenamento. */
  readonly envioId: string;
  /** PDF de uma revisão publicada, que todo membro vê. */
  readonly arquivoId: string;
  readonly id: string;
  readonly equipeId: string;
  readonly equipeVaziaId: string;
  readonly disciplinaDaEquipe: string;
  readonly disciplinaLivre: string;
  /** Todas as do projeto. */
  readonly disciplinas: readonly string[];
  readonly membroId: string;
  readonly conviteId: string;
  /** De `disciplinaDaEquipe`, solto no executivo. */
  readonly documentoId: string;
  /** As duas do mesmo par do documento, e vazias. */
  readonly pastaId: string;
  readonly outraPastaId: string;
  /** De um documento dessa disciplina: a arquivada que pode voltar. */
  readonly revisaoId: string;
  readonly documentoDaRevisaoId: string;
  /** Da equipe da disciplina, em aberto, em `outraPastaId`. */
  readonly liberacaoId: string;
  /** De um documento dessa disciplina, com a `R00` compartilhada e a `R01` esperando a decisão. */
  readonly documentoComPedidoId: string;
  readonly compartilhadaId: string;
  readonly submissaoId: string;
}

const CONFIGURACOES = "app/(sessao)/p/[projetoId]/configuracoes/actions.ts";

/**
 * Todas as demais, menos as de envio, de documentos, de revisões, de subpastas, de acesso, de pedidos, de decisões, de
 * apontamentos e de avisos: uma entrada válida para o projeto recebido. Toda action nova precisa entrar em uma das doze listas, ou o teste falha. Na
 * ordem em que podem ser executadas uma depois da outra.
 */
const DE_PROJETO: Record<string, (alvo: Alvo) => unknown> = {
  [`${CONFIGURACOES}#alterarProjeto`]: ({ id }) => ({ projetoId: id, nome: "Outro nome" }),
  [`${CONFIGURACOES}#criarEquipe`]: ({ id, disciplinaLivre }) => ({
    projetoId: id,
    nome: "Equipe nova",
    disciplinas: [disciplinaLivre],
  }),
  [`${CONFIGURACOES}#alterarEquipe`]: ({ id, equipeId, disciplinaDaEquipe }) => ({
    projetoId: id,
    equipeId,
    nome: "Equipe renomeada",
    disciplinas: [disciplinaDaEquipe],
    origem: { nome: "Estrutura", disciplinas: [disciplinaDaEquipe] },
  }),
  [`${CONFIGURACOES}#excluirEquipe`]: ({ id, equipeVaziaId }) => ({ projetoId: id, equipeId: equipeVaziaId }),
  [`${CONFIGURACOES}#convidarMembro`]: ({ id, equipeId }) => ({
    projetoId: id,
    email: "convite-por-action@exemplo.com",
    papel: "PROJETISTA",
    equipeId,
  }),
  [`${CONFIGURACOES}#renovarConvite`]: ({ id, conviteId }) => ({ projetoId: id, conviteId }),
  [`${CONFIGURACOES}#cancelarConvite`]: ({ id, conviteId }) => ({ projetoId: id, conviteId }),
  [`${CONFIGURACOES}#alterarMembro`]: ({ id, membroId }) => ({ projetoId: id, membroId, papel: "OBRA" }),
  [`${CONFIGURACOES}#removerMembro`]: ({ id, membroId }) => ({ projetoId: id, membroId }),
  [`${CONFIGURACOES}#definirPadrao`]: ({ id }) => ({
    projetoId: id,
    versaoBase: 1,
    definicao: { ...PADRAO_INICIAL, separador: "_" },
  }),
  [`${CONFIGURACOES}#definirEstruturaPastas`]: ({ id, disciplinas }) => ({
    projetoId: id,
    versaoBase: 1,
    ordem: "FASE_DISCIPLINA",
    fasesDaObra: ["EXECUTIVO"],
    fasesPorDisciplina: disciplinas.map((disciplinaId) => ({ disciplinaId, fases: ["EXECUTIVO"] })),
  }),
  [`${CONFIGURACOES}#cadastrarDisciplinas`]: ({ id, equipeId }) => ({
    projetoId: id,
    disciplinas: [{ codigo: "GAS", nome: "Gás", equipeId }],
  }),
  [`${CONFIGURACOES}#alterarDisciplina`]: ({ id, disciplinaDaEquipe, equipeId }) => ({
    projetoId: id,
    disciplinaId: disciplinaDaEquipe,
    codigo: "CAL",
    nome: "Cálculo",
    equipeId,
    origem: { codigo: "EST", nome: "Estrutura", equipeId },
  }),
  // A equipe continua com a que foi cadastrada acima.
  [`${CONFIGURACOES}#excluirDisciplina`]: ({ id, disciplinaDaEquipe }) => ({
    projetoId: id,
    disciplinaId: disciplinaDaEquipe,
  }),
  [`${CONFIGURACOES}#testarNome`]: ({ id }) => ({ projetoId: id, nome: "planta.pdf" }),
  ["app/(sessao)/p/[projetoId]/configuracoes/projeto/actions.ts#definirFormatos"]: ({ id }) => ({
    projetoId: id,
    formatos: ["PDF"],
    origem: FORMATOS_INICIAIS,
  }),
};

const ENVIAR = "app/(sessao)/p/[projetoId]/enviar/actions.ts";
const ARQUIVO = arquivoCom("RIA-EST-EX-PL-F001-R00.pdf");

/** Ao contrário das de `DE_PROJETO`, são do projetista, e não da coordenação. */
const DE_ENVIO: Record<string, (alvo: Alvo) => unknown> = {
  [`${ENVIAR}#conferirLote`]: ({ id }) => ({ projetoId: id, arquivos: [{ nome: ARQUIVO.nome, tamanho: ARQUIVO.tamanho }] }),
  [`${ENVIAR}#iniciarEnvio`]: ({ id }) => ({ projetoId: id, arquivo: ARQUIVO }),
  [`${ENVIAR}#confirmarEnvio`]: ({ envioId }) => ({ envioId }),
};

const DOCUMENTOS = "app/(sessao)/p/[projetoId]/documentos/actions.ts";

/** De qualquer membro que veja o arquivo. */
const DE_DOCUMENTOS: Record<string, (alvo: Alvo) => unknown> = {
  [`${DOCUMENTOS}#baixarArquivo`]: ({ id, arquivoId }) => ({ projetoId: id, arquivoId }),
  [`${DOCUMENTOS}#abrirPrancha`]: ({ id, arquivoId }) => ({ projetoId: id, arquivoId }),
};

/** Só dos projetistas da equipe da disciplina, e não da coordenação. */
const DE_REVISOES: Record<string, (alvo: Alvo) => unknown> = {
  [`${DOCUMENTOS}#retomarRevisao`]: ({ id, documentoDaRevisaoId, revisaoId }) => ({
    projetoId: id,
    documentoId: documentoDaRevisaoId,
    revisaoId,
    motivo: "A R01 saiu sem a escada",
  }),
};

/** Da equipe da disciplina e da coordenação. Na ordem em que podem ser executadas uma depois da outra. */
const DE_SUBPASTAS: Record<string, (alvo: Alvo) => unknown> = {
  [`${DOCUMENTOS}#criarSubpasta`]: ({ id, disciplinaDaEquipe, pastaId }) => ({
    projetoId: id,
    disciplinaId: disciplinaDaEquipe,
    fase: "EXECUTIVO",
    maeId: pastaId,
    nome: "Térreo",
  }),
  [`${DOCUMENTOS}#renomearSubpasta`]: ({ id, pastaId }) => ({ projetoId: id, pastaId, nome: "Outro nome" }),
  [`${DOCUMENTOS}#moverSubpasta`]: ({ id, pastaId, outraPastaId }) => ({
    projetoId: id,
    pastaId,
    destinoId: outraPastaId,
  }),
  [`${DOCUMENTOS}#moverDocumento`]: ({ id, documentoId, outraPastaId }) => ({
    projetoId: id,
    documentoId,
    destinoId: outraPastaId,
  }),
  [`${DOCUMENTOS}#excluirSubpasta`]: ({ id, pastaId }) => ({ projetoId: id, pastaId }),
};

/** Só da coordenação. */
const DE_ACESSO: Record<string, (alvo: Alvo) => unknown> = {
  [`${DOCUMENTOS}#liberarAcesso`]: ({ id, disciplinaDaEquipe, pastaId, equipeVaziaId }) => ({
    projetoId: id,
    disciplinaId: disciplinaDaEquipe,
    fase: "EXECUTIVO",
    pastaId,
    para: { tipo: "EQUIPE", id: equipeVaziaId },
    estados: ["WIP"],
    ultimoDia: "2999-12-31",
  }),
  [`${DOCUMENTOS}#removerAcesso`]: ({ id, liberacaoId }) => ({ projetoId: id, liberacaoId }),
};

/** Só dos projetistas da equipe da disciplina, e não da coordenação. */
const DE_PEDIDOS: Record<string, (alvo: Alvo) => unknown> = {
  [`${DOCUMENTOS}#pedirAprovacao`]: ({ id, documentoComPedidoId }) => ({
    projetoId: id,
    documentoId: documentoComPedidoId,
    numero: 1,
    versao: 1,
    oQueMudou: "A escada mudou de lado",
  }),
  [`${DOCUMENTOS}#cancelarPedido`]: ({ id, submissaoId }) => ({ projetoId: id, submissaoId }),
};

const APROVACOES = "app/(sessao)/p/[projetoId]/aprovacoes/actions.ts";

/** Só da coordenação. */
const DE_DECISOES: Record<string, (alvo: Alvo) => unknown> = {
  [`${APROVACOES}#aprovarPedido`]: ({ id, submissaoId }) => ({ projetoId: id, submissaoId }),
  [`${APROVACOES}#devolverPedido`]: ({ id, submissaoId }) => ({ projetoId: id, submissaoId, motivo: "Falta a cota" }),
  [`${APROVACOES}#publicarRevisao`]: ({ id, documentoComPedidoId, compartilhadaId }) => ({
    projetoId: id,
    documentoId: documentoComPedidoId,
    revisaoId: compartilhadaId,
    ressalvas: "Conferir o shaft",
  }),
  [`${APROVACOES}#aprovarEmLote`]: ({ id, submissaoId }) => ({ projetoId: id, submissoes: [submissaoId] }),
  [`${APROVACOES}#devolverEmLote`]: ({ id, submissaoId }) => ({
    projetoId: id,
    submissoes: [submissaoId],
    motivo: "Falta a cota",
  }),
  [`${APROVACOES}#publicarEmLote`]: ({ id, documentoComPedidoId, compartilhadaId }) => ({
    projetoId: id,
    itens: [{ documentoId: documentoComPedidoId, revisaoId: compartilhadaId }],
  }),
};

const APONTAMENTOS = "app/(sessao)/p/[projetoId]/apontamentos/actions.ts";
const SHA256_EXEMPLO = "a".repeat(64);
const MD5_EXEMPLO = "b".repeat(32);

/** Só coordenação e projetistas (OBRA, LEITOR e adminGeral não membro recebem NAO_ENCONTRADO). */
const DE_APONTAMENTOS: Record<string, (alvo: Alvo) => unknown> = {
  [`${APONTAMENTOS}#criarApontamentoAction`]: ({ id, disciplinaDaEquipe, membroId }) => ({
    projetoId: id,
    disciplinaId: disciplinaDaEquipe,
    titulo: "Conferir cota do eixo",
    pavimento: "Térreo",
    responsavelId: membroId,
    prazo: "2027-02-15",
    visibilidade: "TODAS_EQUIPES",
  }),
  [`${APONTAMENTOS}#atualizarApontamentoAction`]: ({ id, documentoId }) => ({
    projetoId: id,
    apontamentoId: documentoId,
    titulo: "Título revisado",
  }),
  [`${APONTAMENTOS}#vincularPranchaApontamentoAction`]: ({ id, documentoId, compartilhadaId }) => ({
    projetoId: id,
    apontamentoId: documentoId,
    documentoId,
    revisaoId: compartilhadaId,
  }),
  [`${APONTAMENTOS}#alterarVisibilidadeApontamentoAction`]: ({ id, documentoId }) => ({
    projetoId: id,
    apontamentoId: documentoId,
    visibilidade: "INTERNO",
  }),
  [`${APONTAMENTOS}#alterarStatusApontamentoAction`]: ({ id, documentoId }) => ({
    projetoId: id,
    apontamentoId: documentoId,
    acao: "INICIAR",
  }),
  [`${APONTAMENTOS}#reabrirApontamentoAction`]: ({ id, documentoId }) => ({
    projetoId: id,
    apontamentoId: documentoId,
  }),
  [`${APONTAMENTOS}#comentarApontamentoAction`]: ({ id, documentoId }) => ({
    projetoId: id,
    apontamentoId: documentoId,
    texto: "Ajuste verificado",
  }),
  [`${APONTAMENTOS}#iniciarEnvioImagemAction`]: ({ id, documentoId }) => ({
    projetoId: id,
    apontamentoId: documentoId,
    nomeOriginal: "captura.png",
    mime: "image/png",
    tamanho: 1024,
    sha256: SHA256_EXEMPLO,
    md5: MD5_EXEMPLO,
  }),
  [`${APONTAMENTOS}#confirmarEnvioImagemAction`]: ({ envioId }) => ({ envioId }),
  [`${APONTAMENTOS}#removerImagemApontamentoAction`]: ({ id, documentoId, arquivoId }) => ({
    projetoId: id,
    apontamentoId: documentoId,
    imagemId: arquivoId,
  }),
  [`${APONTAMENTOS}#abrirApontamentoAction`]: ({ id, documentoId }) => ({
    projetoId: id,
    apontamentoId: documentoId,
  }),
  [`${APONTAMENTOS}#prepararNovoApontamentoAction`]: ({ id }) => ({ projetoId: id }),
  [`${APONTAMENTOS}#listarApontamentosAction`]: ({ id }) => ({ projetoId: id }),
};

const AVISOS = "app/(sessao)/p/[projetoId]/avisos/actions.ts";

/** De todo membro. Os avisos de verdade estão em tela-de-avisos.test.ts. */
const DE_AVISOS: Record<string, (alvo: Alvo) => unknown> = {
  [`${AVISOS}#marcarAvisoLido`]: ({ id, submissaoId }) => ({
    projetoId: id,
    grupo: submissaoId,
    ultimoId: submissaoId,
  }),
  [`${AVISOS}#marcarTodosOsAvisosLidos`]: ({ id, submissaoId }) => ({ projetoId: id, ultimoId: submissaoId }),
};

const COM_PROJETO = {
  ...DE_PROJETO,
  ...DE_ENVIO,
  ...DE_DOCUMENTOS,
  ...DE_REVISOES,
  ...DE_SUBPASTAS,
  ...DE_ACESSO,
  ...DE_PEDIDOS,
  ...DE_DECISOES,
  ...DE_APONTAMENTOS,
  ...DE_AVISOS,
};

let provedor: Awaited<ReturnType<typeof provedorLocal>>;
let actions: Map<string, Action>;
let cenario: Cenario;
let unitOfWork: IUnitOfWork;

beforeAll(async () => {
  provedor = await provedorLocal();
  vi.stubEnv("APP_RUNTIME", "local");
  vi.stubEnv("APP_LOCAL_DIR", provedor.pasta);
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("VERCEL_ENV", "");
  ({ unitOfWork } = await criarContainer(abrirNavegador().requisicao));
  cenario = criarCenario(unitOfWork);
  actions = await carregarTodasAsActions();
});
afterEach(terminarOQueFicouParaDepois);
afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

const chamar = async (nome: string, entrada: unknown) => {
  const resultado = await actions.get(`app/(conta)/actions.ts#${nome}`)!(entrada);
  await terminarOQueFicouParaDepois();
  return resultado;
};
const codigoDe = (resultado: ResultadoDaAction<unknown>) => (resultado.ok ? null : resultado.erro.codigo);

const SENHA = "senha de quem entrou";
async function entrarComoAlguem() {
  const email = provedor.emailNovo();
  await provedor.auth().criarConta({ nome: "Ana", email, senha: SENHA });
  const navegador = usarNavegador();
  expect(await chamar("entrar", { email, senha: SENHA })).toEqual({ ok: true, dados: { destino: "/projetos" } });
  return { email, navegador };
}

describe("todas as actions (C39)", () => {
  it("cada uma está em exatamente uma das listas deste arquivo", () => {
    expect([...PUBLICAS, ...SEM_PROJETO, ...Object.keys(COM_PROJETO)].sort()).toEqual([...actions.keys()].sort());
  });

  it("sem sessão, ou com uma sessão inválida, as que não são públicas devolvem NAO_AUTENTICADO", async () => {
    const adulterado = abrirNavegador();
    adulterado.cookies.set("cde_sessao", "x.y");
    const projeto = alvoInexistente(randomUUID());
    for (const [nome, action] of actions) {
      if (PUBLICAS.includes(nome)) continue;
      for (const navegador of [abrirNavegador(), adulterado]) {
        for (const entrada of [undefined, {}, COM_PROJETO[nome]?.(projeto)]) {
          usarNavegador(navegador);
          expect(codigoDe(await action(entrada)), nome).toBe("NAO_AUTENTICADO");
        }
      }
    }
  });

  async function respostas(action: Action, entrada: (alvo: Alvo) => unknown, alheio: Alvo) {
    const { navegador } = await entrarComoAlguem();
    const obtidas = [];
    for (const alvo of [alheio, alvoInexistente(randomUUID()), alvoInexistente("id-malformado")]) {
      usarNavegador(navegador);
      obtidas.push(await action(entrada(alvo)));
    }
    return obtidas;
  }
  const NAO_ENCONTRADO = { ok: false, erro: { codigo: "NAO_ENCONTRADO", mensagem: "Não encontrado." } };

  it("sobre projeto alheio, as de projeto respondem o mesmo que sobre um inexistente", async () => {
    const { alvo } = await montarAlvoComEnvio("RIA");
    // Leitura também: nenhuma das actions de hoje é só de consulta.
    const exemplo = actionAutenticada(z.object({ projetoId: z.string() }), (dados, sessao) =>
      abrirProjeto(sessao, dados),
    ) as Action;
    expect(await respostas(exemplo, ({ id }) => ({ projetoId: id }), alvo)).toEqual(Array(3).fill(NAO_ENCONTRADO));

    for (const [nome, entrada] of Object.entries(COM_PROJETO)) {
      expect(await respostas(actions.get(nome)!, entrada, alvo), nome).toEqual(Array(3).fill(NAO_ENCONTRADO));
    }
  });
});

const alvoInexistente = (id: string): Alvo => ({
  id,
  envioId: id,
  arquivoId: id,
  equipeId: randomUUID(),
  equipeVaziaId: randomUUID(),
  disciplinaDaEquipe: randomUUID(),
  disciplinaLivre: randomUUID(),
  disciplinas: [randomUUID()],
  membroId: randomUUID(),
  conviteId: randomUUID(),
  documentoId: randomUUID(),
  pastaId: randomUUID(),
  outraPastaId: randomUUID(),
  revisaoId: randomUUID(),
  documentoDaRevisaoId: randomUUID(),
  liberacaoId: randomUUID(),
  documentoComPedidoId: randomUUID(),
  compartilhadaId: randomUUID(),
  submissaoId: randomUUID(),
});

async function montarAlvo(codigo: string): Promise<{ alvo: Alvo; projeto: MontagemDeProjeto }> {
  const projeto = await cenario.projeto(codigo);
  const equipe = await cenario.equipe(projeto, "Estrutura", ["EST"]);
  const vazia = await cenario.equipe(projeto, "Vazia", ["ELE"]);
  const { membroId } = await cenario.membro(projeto, `leitor-${codigo.toLowerCase()}`);
  const { convite } = await cenario.convidar(projeto, provedor.emailNovo());
  return {
    projeto,
    alvo: {
      id: projeto.id,
      envioId: randomUUID(),
      arquivoId: randomUUID(),
      equipeId: equipe.id,
      equipeVaziaId: vazia.id,
      disciplinaDaEquipe: projeto.disciplinas.EST,
      disciplinaLivre: projeto.disciplinas.PAI,
      disciplinas: Object.values(projeto.disciplinas),
      membroId,
      conviteId: convite.id,
      documentoId: randomUUID(),
      pastaId: randomUUID(),
      outraPastaId: randomUUID(),
      revisaoId: randomUUID(),
      documentoDaRevisaoId: randomUUID(),
      liberacaoId: randomUUID(),
      documentoComPedidoId: randomUUID(),
      compartilhadaId: randomUUID(),
      submissaoId: randomUUID(),
    },
  };
}

const gravarPdf = async (alvo: Alvo, autorId: string, estado: "WIP" | "PUBLICADO") => {
  const dados = { projetoId: alvo.id, disciplinaId: alvo.disciplinaDaEquipe, chavePrancha: `EST-${estado}`, autorId };
  return (await gravarDocumento(unitOfWork, { ...dados, revisoes: [{ estado }] })).arquivos[0].id;
};

/** Com uma `R00` arquivada que nunca circulou, e a `R01` em `WIP`. */
async function comArquivada(alvo: Alvo, autorId: string): Promise<Alvo> {
  const { documento, revisoes } = await gravarDocumento(unitOfWork, {
    projetoId: alvo.id,
    disciplinaId: alvo.disciplinaDaEquipe,
    chavePrancha: "EST-ARQUIVADA",
    autorId,
    revisoes: [{ estado: "ARQUIVADO", compartilhadaEm: null }, { estado: "WIP" }],
  });
  return { ...alvo, documentoDaRevisaoId: documento.id, revisaoId: revisoes[0].id };
}

async function comPedido(alvo: Alvo, autorId: string): Promise<Alvo> {
  const { documento, revisoes } = await gravarDocumento(unitOfWork, {
    projetoId: alvo.id,
    disciplinaId: alvo.disciplinaDaEquipe,
    chavePrancha: "EST-PEDIDO",
    autorId,
    revisoes: [{ estado: "COMPARTILHADO" }, { estado: "WIP" }],
  });
  const por = { usuarioId: autorId, agora: AGORA };
  const submissao = pedirAprovacao(revisoes[1], [], { projetoId: alvo.id, versao: 1 }, por);
  await unitOfWork.run(({ documentos }) => documentos.salvarSubmissao(submissao));
  return { ...alvo, documentoComPedidoId: documento.id, compartilhadaId: revisoes[0].id, submissaoId: submissao.id };
}

/** Com duas subpastas vazias e um documento solto. `veemPlantas`: um publicado na primeira, que assim aparece a todos. */
async function comSubpastas(alvo: Alvo, autorId: string, veemPlantas = false): Promise<Alvo> {
  const par = { projetoId: alvo.id, disciplinaId: alvo.disciplinaDaEquipe, fase: "EXECUTIVO" as const };
  const [plantas, cortes] = ["Plantas", "Cortes"].map((nome) => novaPasta({ ...par, maeId: null, nome }, [], AGORA));
  await unitOfWork.run(async ({ documentos }) => {
    for (const pasta of [plantas, cortes]) await documentos.salvarPasta(pasta);
  });
  const gravar = (chavePrancha: string, pastaId: string | null) =>
    gravarDocumento(unitOfWork, { ...par, chavePrancha, pastaId, autorId, revisoes: [{ estado: "PUBLICADO" }] });
  if (veemPlantas) await gravar("EST-EM-PLANTAS", plantas.id);
  const { documento } = await gravar("EST-SOLTO", null);
  return { ...alvo, documentoId: documento.id, pastaId: plantas.id, outraPastaId: cortes.id };
}

/** Depois de `comSubpastas`. */
async function comLiberacao(alvo: Alvo, liberadaPor: string, para: DestinatarioDaLiberacao): Promise<Alvo> {
  const liberacao = novaLiberacao(
    {
      projetoId: alvo.id,
      disciplinaId: alvo.disciplinaDaEquipe,
      fase: "EXECUTIVO",
      pastaId: alvo.outraPastaId,
      para,
      estados: ["WIP"],
      ultimoDia: null,
      liberadaPor,
    },
    [],
    AGORA,
  );
  await unitOfWork.run(({ projetos }) => projetos.salvarLiberacao(liberacao));
  return { ...alvo, liberacaoId: liberacao.id };
}

/**
 * Com um arquivo publicado e um envio de outra pessoa a confirmar. O código do projeto precisa ser o de `ARQUIVO`.
 */
async function montarAlvoComEnvio(codigo: string) {
  const { alvo, projeto } = await montarAlvo(codigo);
  const autor = await cenario.membro(projeto, `autor-${codigo.toLowerCase()}`, "PROJETISTA", alvo.equipeId);
  const container = await criarContainer(abrirNavegador().requisicao);
  const dados = { projetoId: projeto.id, arquivo: ARQUIVO };
  const { envioId } = await iniciarEnvio({ ...container, ...autor.em() }, dados);
  const arquivoId = await gravarPdf(alvo, autor.usuario.id, "PUBLICADO");
  const comPastas = await comArquivada(await comSubpastas(alvo, autor.usuario.id), autor.usuario.id);
  const comFluxo = await comPedido(comPastas, autor.usuario.id);
  const completo = await comLiberacao(comFluxo, projeto.coordenador.usuario.id, { tipo: "EQUIPE", id: alvo.equipeId });
  return { alvo: { ...completo, envioId, arquivoId }, projeto };
}

/** Tudo o que as actions de configuração alteram. */
const fotografar = (projeto: MontagemDeProjeto) =>
  Promise.all([abrirProjeto(projeto.coordenador.em(), { projetoId: projeto.id }), listarPessoas(projeto.coordenador.em(), projeto.id)]);

async function entrarNoProjeto(papel: string, projeto: MontagemDeProjeto, equipeId: string | null = null) {
  const { token } = await cenario.convidar(projeto, provedor.emailNovo(), papel, equipeId);
  const navegador = usarNavegador();
  expect(await chamar("criarContaDoConvite", { token, nome: papel, senha: SENHA })).toMatchObject({ ok: true });
  return navegador;
}

describe("actions de projeto por papel (C40)", () => {
  it.each(["PROJETISTA", "OBRA", "LEITOR"])("%s recebe NEGADO em todas, e nada é gravado", async (papel) => {
    const { alvo, projeto } = await montarAlvo(papel.slice(0, 6));
    const navegador = await entrarNoProjeto(papel, projeto, papel === "PROJETISTA" ? alvo.equipeId : null);
    const antes = await fotografar(projeto);
    for (const [nome, entrada] of Object.entries(DE_PROJETO)) {
      usarNavegador(navegador);
      expect(codigoDe(await actions.get(nome)!(entrada(alvo))), nome).toBe("NEGADO");
    }
    expect(await fotografar(projeto)).toEqual(antes);
  });

  it("as mesmas entradas, enviadas pelo coordenador, são aceitas e não devolvem dados internos", async () => {
    const { alvo, projeto } = await montarAlvo("COORD");
    const navegador = await entrarNoProjeto("COORDENADOR", projeto);
    const links = [];
    for (const [nome, entrada] of Object.entries(DE_PROJETO)) {
      usarNavegador(navegador);
      const resultado = await actions.get(nome)!(entrada(alvo));
      expect(resultado.ok, nome).toBe(true);
      if (resultado.ok && resultado.dados !== undefined) links.push(resultado.dados);
    }
    const convite = {
      email: expect.any(String),
      link: expect.stringMatching(/^http:\/\/localhost:3000\/convite\/[\w-]{43}$/),
      validadeEmDias: 7,
      emailEnviado: true,
    };
    const nomeTestado = { camposEsperados: 6, camposEncontrados: 1, campos: [], documento: null, avisos: [] };
    const padraoSalvo = { versao: 2, definicao: { ...PADRAO_INICIAL, separador: "_" } };
    const versaoDasPastas = 2;
    expect(links).toEqual([
      { ...convite, email: "convite-por-action@exemplo.com" },
      convite,
      padraoSalvo,
      versaoDasPastas,
      nomeTestado,
    ]);
  });

  it("quem não é administrador recebe NEGADO ao criar projeto, e ele não é criado", async () => {
    const { projeto } = await montarAlvo("CRIAR");
    const navegador = await entrarNoProjeto("COORDENADOR", projeto);
    const criar = actions.get("app/(sessao)/projetos/actions.ts#criarProjeto")!;
    usarNavegador(navegador);
    const dados = { codigo: "NEGADO", nome: "Negado", emailDoCoordenador: "ana@exemplo.com" };
    expect(codigoDe(await criar(dados))).toBe("NEGADO");

    const { projetos } = await listarMeusProjetos((await cenario.administrador()).em());
    expect(projetos.map((item) => item.projeto.codigo)).not.toContain("NEGADO");
  });
});

describe("actions de envio (C52, C56)", () => {
  const chamarDeEnvio = (nome: string, entrada: unknown) => actions.get(`${ENVIAR}#${nome}`)!(entrada);

  it("fora do projetista da equipe, conferir e iniciar são NEGADO, e o envio alheio não existe", async () => {
    const { alvo, projeto } = await montarAlvo("ENVIO");
    const nome = "ENVIO-EST-EX-PL-F001-R00.pdf";
    const autor = await entrarNoProjeto("PROJETISTA", projeto, alvo.equipeId);
    usarNavegador(autor);
    const iniciado = await chamarDeEnvio("iniciarEnvio", { projetoId: alvo.id, arquivo: arquivoCom(nome) });
    expect(iniciado).toMatchObject({ ok: true, dados: { url: expect.stringContaining("/pendentes/") } });
    const { envioId } = (iniciado as { dados: { envioId: string } }).dados;

    for (const papel of ["COORDENADOR", "OBRA", "LEITOR"]) {
      usarNavegador(await entrarNoProjeto(papel, projeto));
      expect(codigoDe(await chamarDeEnvio("conferirLote", { projetoId: alvo.id, arquivos: [{ nome, tamanho: 1 }] })), papel).toBe("NEGADO");
      expect(codigoDe(await chamarDeEnvio("iniciarEnvio", { projetoId: alvo.id, arquivo: arquivoCom(nome) })), papel).toBe("NEGADO");
      expect(codigoDe(await chamarDeEnvio("confirmarEnvio", { envioId })), papel).toBe("NAO_ENCONTRADO");
    }

    // De quem o iniciou, ele existe: só falta o arquivo.
    usarNavegador(autor);
    expect(await chamarDeEnvio("confirmarEnvio", { envioId })).toMatchObject({
      ok: false,
      erro: { codigo: "CONFLITO", mensagem: expect.stringContaining("não chegou") },
    });
  });

  it("lote, textos e quantidade de campos acima do limite são recusados antes do caso de uso", async () => {
    await entrarComoAlguem();
    const lote = (arquivos: unknown) => chamarDeEnvio("conferirLote", { projetoId: randomUUID(), arquivos });
    const valido = { nome: "a.pdf", tamanho: 1 };
    const campos = (quantidade: number) => Object.fromEntries(Array.from({ length: quantidade }, (_, indice) => [`EXTRA:${indice}`, "A"]));
    expect(codigoDe(await lote([valido]))).toBe("NAO_ENCONTRADO");
    for (const arquivos of [
      Array(201).fill(valido),
      [{ ...valido, nome: "a".repeat(1_001) }],
      [{ ...valido, titulo: "a".repeat(1_001) }],
      [{ ...valido, tamanho: "1" }],
      [{ ...valido, correcoes: { FASE: "a".repeat(1_001) } }],
      [{ ...valido, correcoes: campos(31) }],
    ]) {
      expect(codigoDe(await lote(arquivos))).toBe("INVALIDO");
    }
  });
});

describe("actions de documentos (C52, C53, C55)", () => {
  const chamarTodas = async (navegador: ReturnType<typeof abrirNavegador>, alvo: Alvo) => {
    const respostas = [];
    for (const [nome, entrada] of Object.entries(DE_DOCUMENTOS)) {
      usarNavegador(navegador);
      respostas.push(await actions.get(nome)!(entrada(alvo)));
    }
    return respostas;
  };
  const NAO_ENCONTRADO = { ok: false, erro: { codigo: "NAO_ENCONTRADO", mensagem: "Não encontrado." } };

  it("cada papel recebe só a URL do que vê; o WIP oculto e o projeto de fora são inexistentes", async () => {
    const { alvo, projeto } = await montarAlvo("DOCS");
    const autorId = projeto.coordenador.usuario.id;
    const publicado = { ...alvo, arquivoId: await gravarPdf(alvo, autorId, "PUBLICADO") };
    const emWip = { ...alvo, arquivoId: await gravarPdf(alvo, autorId, "WIP") };
    const soAUrl = { ok: true, dados: { url: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/projetos\//) } };

    for (const [papel, veWip] of [["COORDENADOR", true], ["PROJETISTA", true], ["OBRA", false], ["LEITOR", false]] as const) {
      const navegador = await entrarNoProjeto(papel, projeto, papel === "PROJETISTA" ? alvo.equipeId : null);
      expect(await chamarTodas(navegador, publicado), papel).toEqual([soAUrl, soAUrl]);
      expect(await chamarTodas(navegador, emWip), papel).toEqual(Array(2).fill(veWip ? soAUrl : NAO_ENCONTRADO));
    }

    const { email, navegador } = await entrarComoAlguem();
    await concederAdministrador({ unitOfWork, agora: AGORA }, email);
    expect(await chamarTodas(navegador, publicado)).toEqual([NAO_ENCONTRADO, NAO_ENCONTRADO]);
  });
});

describe("action de retomar uma revisão (F02B, C17)", () => {
  const NAO_ENCONTRADO = { ok: false, erro: { codigo: "NAO_ENCONTRADO", mensagem: "Não encontrado." } };
  const NEGADO = {
    ok: false,
    erro: { codigo: "NEGADO", mensagem: "Só os projetistas da equipe da disciplina retomam uma revisão dela." },
  };
  const [[NOME_DA_ACTION, entrada]] = Object.entries(DE_REVISOES);
  const chamarComo = async (navegador: ReturnType<typeof abrirNavegador>, alvo: Alvo, outros: Record<string, unknown> = {}) => {
    usarNavegador(navegador);
    return actions.get(NOME_DA_ACTION)!({ ...(entrada(alvo) as object), ...outros });
  };
  const estadosDe = async ({ documentoDaRevisaoId }: Alvo) =>
    (await unitOfWork.run(({ documentos }) => documentos.semEscopo.revisoes(documentoDaRevisaoId))).map(
      ({ revisao: { numero, estado } }) => `R0${numero} ${estado}`,
    );

  it("só a equipe da disciplina retoma; a coordenação vê e recebe NEGADO; aos demais, a revisão não existe", async () => {
    const { alvo: base, projeto } = await montarAlvo("RETOMA");
    const alvo = await comArquivada(base, projeto.coordenador.usuario.id);
    const semNada = { ...alvo, revisaoId: randomUUID() };
    for (const [papel, equipeId, esperado] of [
      ["COORDENADOR", null, NEGADO],
      ["PROJETISTA", alvo.equipeVaziaId, NAO_ENCONTRADO],
      ["OBRA", null, NAO_ENCONTRADO],
      ["LEITOR", null, NAO_ENCONTRADO],
    ] as const) {
      const navegador = await entrarNoProjeto(papel, projeto, equipeId);
      expect(await chamarComo(navegador, alvo), papel).toEqual(esperado);
      expect(await chamarComo(navegador, semNada), papel).toEqual(NAO_ENCONTRADO);
    }
    const { email, navegador } = await entrarComoAlguem();
    await concederAdministrador({ unitOfWork, agora: AGORA }, email);
    expect(await chamarComo(navegador, alvo)).toEqual(NAO_ENCONTRADO);
    expect(await estadosDe(alvo)).toEqual(["R01 WIP", "R00 ARQUIVADO"]);

    const daEquipe = await entrarNoProjeto("PROJETISTA", projeto, alvo.equipeId);
    expect(await chamarComo(daEquipe, alvo, { motivo: "a".repeat(201) })).toMatchObject({ erro: { codigo: "INVALIDO", campo: "motivo" } });
    expect(await chamarComo(daEquipe, alvo, { motivo: "a".repeat(1_001) })).toMatchObject({ erro: { codigo: "INVALIDO" } });
    expect(await chamarComo(daEquipe, alvo, { motivo: undefined })).toEqual({ ok: true, dados: undefined });
    expect(await estadosDe(alvo)).toEqual(["R01 ARQUIVADO", "R00 WIP"]);
    expect(await chamarComo(daEquipe, alvo)).toMatchObject({ erro: { codigo: "CONFLITO" } });
  });
});

describe("actions do fluxo (F03, C24)", () => {
  const DO_FLUXO = { ...DE_PEDIDOS, ...DE_DECISOES };
  const chamarComo = async (
    navegador: ReturnType<typeof abrirNavegador>,
    nome: string,
    alvo: Alvo,
    outros: Record<string, unknown> = {},
  ) => {
    const [chave, entrada] = Object.entries(DO_FLUXO).find(([daLista]) => daLista.endsWith(`#${nome}`))!;
    usarNavegador(navegador);
    return actions.get(chave)!({ ...(entrada(alvo) as object), ...outros });
  };
  const situacaoDe = async ({ documentoComPedidoId }: Alvo) =>
    (await unitOfWork.run(({ documentos }) => documentos.semEscopo.revisoes(documentoComPedidoId))).map(
      ({ revisao: { numero, estado, ressalvas }, submissoes }) =>
        [`R0${numero} ${estado}`, ressalvas, ...submissoes.map(({ situacao }) => situacao)].filter(Boolean).join(" · "),
    );
  const ACEITA = { ok: true, dados: undefined };

  it("cada papel recebe NEGADO no que vê e não pode, e a revisão oculta não existe; nada é gravado", async () => {
    const { alvo: base, projeto } = await montarAlvo("FLUXO");
    const alvo = await comPedido(base, projeto.coordenador.usuario.id);
    const semNada = { ...alvoInexistente(randomUUID()), id: alvo.id };
    const NEGADO_NOS_LOTES = { aprovarEmLote: "NEGADO", devolverEmLote: "NEGADO", publicarEmLote: "NEGADO" };
    const semVer = {
      pedirAprovacao: "NAO_ENCONTRADO",
      cancelarPedido: "NAO_ENCONTRADO",
      aprovarPedido: "NAO_ENCONTRADO",
      devolverPedido: "NAO_ENCONTRADO",
      publicarRevisao: "NAO_ENCONTRADO",
      ...NEGADO_NOS_LOTES,
    };
    const antes = await situacaoDe(alvo);
    for (const [quem, papel, equipeId, esperado] of [
      ["obra", "OBRA", null, semVer],
      ["leitor", "LEITOR", null, semVer],
      ["outra equipe", "PROJETISTA", alvo.equipeVaziaId, { ...semVer, publicarRevisao: "NEGADO" }],
      [
        "equipe",
        "PROJETISTA",
        alvo.equipeId,
        { aprovarPedido: "NEGADO", devolverPedido: "NEGADO", publicarRevisao: "NEGADO", ...NEGADO_NOS_LOTES },
      ],
      ["coordenação", "COORDENADOR", null, { pedirAprovacao: "NEGADO", cancelarPedido: "NEGADO" }],
    ] as const) {
      const navegador = await entrarNoProjeto(papel, projeto, equipeId);
      for (const [nome, codigo] of Object.entries(esperado)) {
        expect(codigoDe(await chamarComo(navegador, nome, alvo)), `${quem}: ${nome}`).toBe(codigo);
        const sobreNada = nome.endsWith("EmLote") ? "NEGADO" : "NAO_ENCONTRADO";
        expect(codigoDe(await chamarComo(navegador, nome, semNada)), `${quem}: ${nome}, inexistente`).toBe(sobreNada);
      }
    }
    expect(await situacaoDe(alvo)).toEqual(antes);
  });

  it("do cancelamento à publicação, cada uma com a menor resposta possível", async () => {
    const { alvo: base, projeto } = await montarAlvo("CICLO");
    const alvo = await comPedido(base, projeto.coordenador.usuario.id);
    const daEquipe = await entrarNoProjeto("PROJETISTA", projeto, alvo.equipeId);
    const daCoordenacao = await entrarNoProjeto("COORDENADOR", projeto);

    expect(await chamarComo(daEquipe, "cancelarPedido", alvo)).toEqual(ACEITA);
    const pedirDeNovo = async () => {
      const pedido = await chamarComo(daEquipe, "pedirAprovacao", alvo);
      expect(pedido).toEqual({ ok: true, dados: { submissaoId: expect.any(String) } });
      return { ...alvo, ...(pedido as { dados: { submissaoId: string } }).dados };
    };
    const devolvido = await pedirDeNovo();
    expect(await chamarComo(daCoordenacao, "devolverPedido", devolvido)).toEqual(ACEITA);
    const emLote = await pedirDeNovo();
    const passou = (id: string) => ({ ok: true, dados: [{ id, motivo: null }] });
    expect(await chamarComo(daCoordenacao, "devolverEmLote", emLote)).toEqual(passou(emLote.submissaoId));

    const aprovado = await pedirDeNovo();
    expect(await chamarComo(daCoordenacao, "publicarRevisao", alvo)).toEqual(ACEITA);
    expect(await chamarComo(daCoordenacao, "aprovarPedido", aprovado)).toEqual(ACEITA);
    expect(await chamarComo(daCoordenacao, "aprovarEmLote", aprovado)).toEqual({
      ok: true,
      dados: [{ id: aprovado.submissaoId, motivo: expect.stringContaining("Já aprovada por COORDENADOR") }],
    });
    const [r01] = await unitOfWork.run(({ documentos }) => documentos.semEscopo.revisoes(alvo.documentoComPedidoId));
    const nova = { ...alvo, compartilhadaId: r01.revisao.id };
    expect(await chamarComo(daCoordenacao, "publicarEmLote", nova)).toEqual(passou(nova.compartilhadaId));
    expect(await situacaoDe(alvo)).toEqual([
      expect.stringMatching(/^R01 PUBLICADO · /),
      "R00 ARQUIVADO · Conferir o shaft",
    ]);
  });

  it("textos e lotes acima do limite são recusados com o motivo, e as ressalvas esquecidas também", async () => {
    const { alvo: base, projeto } = await montarAlvo("LIMITE");
    const alvo = await comPedido(base, projeto.coordenador.usuario.id);
    const daCoordenacao = await entrarNoProjeto("COORDENADOR", projeto);
    const antes = await situacaoDe(alvo);
    const recusada = async (nome: string, outros: Record<string, unknown>) => {
      const resposta = await chamarComo(daCoordenacao, nome, alvo, outros);
      return resposta.ok ? null : resposta.erro;
    };
    expect(await recusada("publicarRevisao", { ressalvas: undefined })).toMatchObject({ codigo: "INVALIDO", campo: "ressalvas" });
    for (const [nome, campo] of [["devolverPedido", "motivo"], ["devolverEmLote", "motivo"], ["publicarRevisao", "ressalvas"]]) {
      for (const texto of ["", "a".repeat(1_001), "a".repeat(5_001)]) {
        expect(await recusada(nome, { [campo]: texto }), nome).toMatchObject({ codigo: "INVALIDO", campo });
      }
    }
    const item = { documentoId: alvo.documentoComPedidoId, revisaoId: alvo.compartilhadaId };
    for (const [nome, campo, um] of [
      ["aprovarEmLote", "submissoes", alvo.submissaoId],
      ["devolverEmLote", "submissoes", alvo.submissaoId],
      ["publicarEmLote", "itens", item],
    ] as const) {
      expect(await recusada(nome, { [campo]: [] })).toMatchObject({ mensagem: "Selecione ao menos um item." });
      expect(await recusada(nome, { [campo]: Array(51).fill(um) })).toMatchObject({ mensagem: "Decida até 50 itens de cada vez." });
      expect(await recusada(nome, { [campo]: Array(201).fill(um) })).toMatchObject({ codigo: "INVALIDO", campo });
    }
    expect(await situacaoDe(alvo)).toEqual(antes);
  });
});

describe("actions de subpastas e de mover (C52, C53, C55, C58)", () => {
  const NAO_ENCONTRADO = { ok: false, erro: { codigo: "NAO_ENCONTRADO", mensagem: "Não encontrado." } };
  const chamarTodas = async (navegador: ReturnType<typeof abrirNavegador>, alvo: Alvo) => {
    const respostas: Record<string, ResultadoDaAction<unknown>> = {};
    for (const [nome, entrada] of Object.entries(DE_SUBPASTAS)) {
      usarNavegador(navegador);
      respostas[nome.split("#")[1]] = await actions.get(nome)!(entrada(alvo));
    }
    return respostas;
  };
  const pastasDe = async ({ id }: Alvo) =>
    (await unitOfWork.run(({ documentos }) => documentos.semEscopo.pastas(id))).map(({ nome, maeId }) => ({ nome, maeId }));

  it.each(["PROJETISTA", "COORDENADOR"])("%s da disciplina: aceitas, com a menor resposta possível", async (papel) => {
    const { alvo: base, projeto } = await montarAlvo(`ORG${papel.slice(0, 2)}`);
    const alvo = await comSubpastas(base, projeto.coordenador.usuario.id);
    const navegador = await entrarNoProjeto(papel, projeto, papel === "PROJETISTA" ? alvo.equipeId : null);
    const semMudanca = { ok: true, dados: { ganham: [], perdem: [] } };
    expect(await chamarTodas(navegador, alvo)).toEqual({
      criarSubpasta: { ok: true, dados: { pastaId: expect.any(String) } },
      renomearSubpasta: { ok: true, dados: undefined },
      moverSubpasta: semMudanca,
      moverDocumento: semMudanca,
      // A que foi criada dentro dela impede.
      excluirSubpasta: { ok: false, erro: { codigo: "CONFLITO", mensagem: expect.stringMatching(/subpastas/) } },
    });
    usarNavegador(navegador);
    const vazia = await actions.get(`${DOCUMENTOS}#criarSubpasta`)!({
      projetoId: alvo.id,
      disciplinaId: alvo.disciplinaDaEquipe,
      fase: "EXECUTIVO",
      maeId: null,
      nome: "Vazia",
    });
    const { pastaId } = (vazia as { dados: { pastaId: string } }).dados;
    expect(await actions.get(`${DOCUMENTOS}#excluirSubpasta`)!({ projetoId: alvo.id, pastaId })).toEqual({
      ok: true,
      dados: undefined,
    });
  });

  it("quem vê e não organiza recebe NEGADO; quem não vê, nem o administrador geral, encontra algo; nada muda", async () => {
    const { alvo: base, projeto } = await montarAlvo("ORGNEG");
    const alvo = await comSubpastas(base, projeto.coordenador.usuario.id, true);
    const antes = await pastasDe(alvo);
    for (const papel of ["OBRA", "LEITOR", "PROJETISTA"]) {
      const navegador = await entrarNoProjeto(papel, projeto, papel === "PROJETISTA" ? alvo.equipeVaziaId : null);
      const oVisivel = Object.values(await chamarTodas(navegador, alvo));
      expect(oVisivel.map(codigoDe), papel).toEqual(Array(5).fill("NEGADO"));
      // "Cortes" está vazia, e só quem organiza a vê.
      const oOculto = await chamarTodas(navegador, { ...alvo, pastaId: alvo.outraPastaId, documentoId: randomUUID() });
      expect(oOculto, papel).toMatchObject({
        renomearSubpasta: NAO_ENCONTRADO,
        moverSubpasta: NAO_ENCONTRADO,
        moverDocumento: NAO_ENCONTRADO,
        excluirSubpasta: NAO_ENCONTRADO,
      });
    }
    const { email, navegador } = await entrarComoAlguem();
    await concederAdministrador({ unitOfWork, agora: AGORA }, email);
    expect(Object.values(await chamarTodas(navegador, alvo))).toEqual(Array(5).fill(NAO_ENCONTRADO));
    expect(await pastasDe(alvo)).toEqual(antes);
  });

  it("sem dizer o destino, nada é movido: só um nulo explícito é a fase", async () => {
    const { navegador } = await entrarComoAlguem();
    const entradas = { moverSubpasta: { pastaId: "x" }, moverDocumento: { documentoId: "x" } };
    for (const [nome, entrada] of Object.entries(entradas)) {
      usarNavegador(navegador);
      const resposta = await actions.get(`${DOCUMENTOS}#${nome}`)!({ projetoId: randomUUID(), ...entrada });
      expect(resposta, nome).toMatchObject({ ok: false, erro: { codigo: "INVALIDO", campo: "destinoId" } });
    }
  });
});

describe("actions de acesso à pasta (C52, C53, C55, C60)", () => {
  const NAO_ENCONTRADO = { ok: false, erro: { codigo: "NAO_ENCONTRADO", mensagem: "Não encontrado." } };
  const NEGADO = { ok: false, erro: { codigo: "NEGADO", mensagem: "Só a coordenação libera o acesso a uma pasta." } };
  const chamarAsDe = async (lista: typeof DE_ACESSO, navegador: ReturnType<typeof abrirNavegador>, alvo: Alvo) => {
    const respostas = [];
    for (const [nome, entrada] of Object.entries(lista)) {
      usarNavegador(navegador);
      respostas.push(await actions.get(nome)!(entrada(alvo)));
    }
    return respostas;
  };
  const liberacoesDe = ({ id }: Alvo) => unitOfWork.run(({ projetos }) => projetos.liberacoes(id));
  const montar = async (codigo: string) => {
    const { alvo: base, projeto } = await montarAlvo(codigo);
    const autorId = projeto.coordenador.usuario.id;
    const comPastas = await comSubpastas(base, autorId, true);
    return { projeto, alvo: await comLiberacao(comPastas, autorId, { tipo: "MEMBRO", id: base.membroId }) };
  };

  it("da coordenação: aceitas, com a menor resposta possível", async () => {
    const { alvo, projeto } = await montar("ACES");
    const navegador = await entrarNoProjeto("COORDENADOR", projeto);
    expect(await chamarAsDe(DE_ACESSO, navegador, alvo)).toEqual([
      { ok: true, dados: { liberacaoId: expect.any(String) } },
      { ok: true, dados: undefined },
    ]);
    const abertas = await liberacoesDe(alvo);
    expect(abertas).toMatchObject([{ pastaId: alvo.pastaId, para: { tipo: "EQUIPE", id: alvo.equipeVaziaId } }]);
  });

  it("quem não coordena recebe o mesmo NEGADO, exista ou não o alvo; o administrador geral não encontra nada", async () => {
    const { alvo, projeto } = await montar("ACESN");
    const antes = await liberacoesDe(alvo);
    const semNada = { ...alvo, pastaId: randomUUID(), equipeVaziaId: randomUUID(), liberacaoId: randomUUID() };
    for (const papel of ["PROJETISTA", "OBRA", "LEITOR"]) {
      const navegador = await entrarNoProjeto(papel, projeto, papel === "PROJETISTA" ? alvo.equipeId : null);
      for (const pedido of [alvo, { ...alvo, pastaId: alvo.outraPastaId }, semNada]) {
        expect(await chamarAsDe(DE_ACESSO, navegador, pedido), papel).toEqual([NEGADO, NEGADO]);
      }
    }
    const { email, navegador } = await entrarComoAlguem();
    await concederAdministrador({ unitOfWork, agora: AGORA }, email);
    expect(await chamarAsDe(DE_ACESSO, navegador, alvo)).toEqual([NAO_ENCONTRADO, NAO_ENCONTRADO]);
    expect(await liberacoesDe(alvo)).toEqual(antes);
  });

  it("a liberação dá a URL do WIP, e enviar, organizar, mover e liberar continuam NEGADO", async () => {
    const { alvo, projeto } = await montar("ACESV");
    const wip = { ...alvo, arquivoId: await gravarPdf(alvo, projeto.coordenador.usuario.id, "WIP") };
    const coordenacao = await entrarNoProjeto("COORDENADOR", projeto);
    const iniciar = { [`${ENVIAR}#iniciarEnvio`]: () => ({ projetoId: alvo.id, arquivo: arquivoCom("ACESV-EST-EX-PL-F001-R00.pdf") }) };
    for (const [papel, equipeId] of [["LEITOR", null], ["OBRA", null], ["PROJETISTA", alvo.equipeVaziaId]] as const) {
      const navegador = await entrarNoProjeto(papel, projeto, equipeId);
      expect(await chamarAsDe(DE_DOCUMENTOS, navegador, wip), papel).toEqual([NAO_ENCONTRADO, NAO_ENCONTRADO]);

      const novos = await unitOfWork.run(({ projetos }) => projetos.membrosAtivos(alvo.id));
      const { membro } = novos.find(({ pessoa }) => pessoa.nome === papel)!;
      usarNavegador(coordenacao);
      const liberado = await actions.get(`${DOCUMENTOS}#liberarAcesso`)!({
        projetoId: alvo.id,
        disciplinaId: alvo.disciplinaDaEquipe,
        fase: null,
        pastaId: null,
        para: { tipo: "MEMBRO", id: membro.id },
        estados: ["WIP", "COMPARTILHADO"],
        ultimoDia: null,
      });
      expect(liberado, papel).toMatchObject({ ok: true });

      const entregues = await chamarAsDe(DE_DOCUMENTOS, navegador, wip);
      expect(entregues.map(({ ok }) => ok), papel).toEqual([true, true]);
      const mudancas = await chamarAsDe({ ...DE_SUBPASTAS, ...DE_ACESSO, ...iniciar }, navegador, wip);
      expect(mudancas.map(codigoDe), papel).toEqual(Array(8).fill("NEGADO"));
    }
  });

  it("fase, subpasta ou prazo esquecidos são recusados: só um nulo explícito vale", async () => {
    const { navegador } = await entrarComoAlguem();
    const completa = DE_ACESSO[`${DOCUMENTOS}#liberarAcesso`](alvoInexistente(randomUUID())) as Record<string, unknown>;
    for (const campo of ["fase", "pastaId", "ultimoDia", "para", "estados"]) {
      usarNavegador(navegador);
      const resposta = await actions.get(`${DOCUMENTOS}#liberarAcesso`)!({ ...completa, [campo]: undefined });
      expect(resposta, campo).toMatchObject({ ok: false, erro: { codigo: "INVALIDO", campo } });
    }
  });
});

/** Uma cópia da entrada para cada texto dela, com `sufixo` no fim desse texto. */
function comSufixo(entrada: unknown, sufixo: string): unknown[] {
  if (typeof entrada === "string") return [entrada + sufixo];
  if (typeof entrada !== "object" || entrada === null) return [];
  return Object.entries(entrada).flatMap(([chave, valor]) =>
    comSufixo(valor, sufixo).map((alterado) =>
      Array.isArray(entrada) ? entrada.with(Number(chave), alterado) : { ...entrada, [chave]: alterado },
    ),
  );
}

describe("caracteres que o banco não aceita", () => {
  it("em qualquer texto de qualquer action, não causam erro imprevisto", async () => {
    const { alvo: base, projeto } = await montarAlvo("NULO");
    const autorId = projeto.coordenador.usuario.id;
    const comPastas = await comArquivada(await comSubpastas(base, autorId), autorId);
    const comFluxo = await comPedido(comPastas, autorId);
    const alvo = await comLiberacao(comFluxo, autorId, { tipo: "EQUIPE", id: base.equipeId });
    const { email, navegador } = await entrarComoAlguem();
    await concederAdministrador({ unitOfWork, agora: AGORA }, email);
    const { token } = await cenario.convidar(await cenario.projeto("NULO2"), provedor.emailNovo());
    const conta: Record<string, unknown> = {
      cadastrar: { nome: "Ana", email: provedor.emailNovo() },
      criarContaDoConvite: { token, nome: "Ana", senha: SENHA },
      criarSenha: { codigo: "x", senha: SENHA },
      entrar: { email, senha: SENHA },
      entrarComoUsuarioDeTeste: { email },
      entrarPeloConvite: { token, senha: SENHA },
      pedirRecuperacao: { email },
      aceitarConviteAberto: { token },
    };
    const entradas: Record<string, unknown> = {
      ...Object.fromEntries(Object.entries(conta).map(([nome, entrada]) => [`app/(conta)/actions.ts#${nome}`, entrada])),
      ...Object.fromEntries(Object.entries(COM_PROJETO).map(([nome, entrada]) => [nome, entrada(alvo)])),
      "app/(sessao)/perfil/actions.ts#alterarPerfil": { nome: "Ana" },
      "app/(sessao)/perfil/actions.ts#alterarResumoPorEmail": { resumoPorEmail: true },
      "app/(sessao)/perfil/actions.ts#alterarSenha": { senhaAtual: SENHA, novaSenha: "curta" },
      "app/(sessao)/projetos/actions.ts#criarProjeto": { codigo: "NUL3", nome: "Obra", emailDoCoordenador: email },
      "app/(conta)/actions.ts#sair": {},
    };
    expect(Object.keys(entradas).sort()).toEqual([...actions.keys()].sort());

    for (const [nome, entrada] of Object.entries(entradas)) {
      for (const sufixo of ["\u0000", "\ud800"]) {
        for (const alterada of comSufixo(entrada, sufixo)) {
          usarNavegador(navegador.copiar());
          const descricao = `${nome} ${JSON.stringify(alterada)}`;
          await expect(actions.get(nome)!(alterada), descricao).resolves.toHaveProperty("ok");
          await terminarOQueFicouParaDepois();
        }
      }
    }
  });
});

describe("actions de perfil", () => {
  it("nome e senha: o erro indica o campo, e só a senha nova passa a valer", async () => {
    const { email } = await entrarComoAlguem();
    const perfil = (nome: string, dados: unknown) => actions.get(`app/(sessao)/perfil/actions.ts#${nome}`)!(dados);
    expect(await perfil("alterarPerfil", { nome: " " })).toMatchObject({ erro: { campo: "nome" } });
    expect(await perfil("alterarPerfil", { nome: "Ana Ribeiro" })).toEqual({ ok: true, dados: undefined });

    const novaSenha = "outra senha bem longa";
    const errada = await perfil("alterarSenha", { senhaAtual: "não é esta", novaSenha });
    expect(errada).toMatchObject({ erro: { campo: "senhaAtual" } });
    expect(await perfil("alterarSenha", { senhaAtual: SENHA, novaSenha: "curta" })).toMatchObject({
      erro: { campo: "novaSenha" },
    });
    expect(await perfil("alterarSenha", { senhaAtual: SENHA, novaSenha })).toEqual({ ok: true, dados: undefined });
    usarNavegador();
    expect(codigoDe(await chamar("entrar", { email, senha: SENHA }))).toBe("INVALIDO");
    expect((await chamar("entrar", { email, senha: novaSenha })).ok).toBe(true);
  });
});

describe("actions de conta", () => {
  it("o cadastro aberto ignora uma senha enviada por fora do formulário (C36)", async () => {
    usarNavegador();
    const email = provedor.emailNovo();
    expect(await chamar("cadastrar", { nome: "Ana", email, senha: SENHA })).toEqual({ ok: true, dados: undefined });
    for (const senha of [SENHA, ""]) expect(codigoDe(await chamar("entrar", { email, senha }))).toBe("INVALIDO");
  });

  it("cadastro e recuperação respondem antes do envio e o mesmo, exista ou não a conta (C41)", async () => {
    const { email } = await entrarComoAlguem();
    const semConta = provedor.emailNovo();
    let concluidos = 0;
    const enviar = vi.spyOn(ContasEmArquivo.prototype, "alterar").mockImplementation(async () => {
      await new Promise((pronto) => setTimeout(pronto, 50));
      concluidos += 1;
      return undefined as never;
    });
    try {
      for (const alvo of [email, semConta]) {
        for (const [nome, dados] of [["cadastrar", { nome: "Ana", email: alvo }], ["pedirRecuperacao", { email: alvo }]] as const) {
          concluidos = 0;
          expect(await actions.get(`app/(conta)/actions.ts#${nome}`)!(dados)).toEqual({ ok: true, dados: undefined });
          expect(concluidos).toBe(0);
          await terminarOQueFicouParaDepois();
        }
      }
    } finally {
      enviar.mockRestore();
    }
  });

  it("dados malformados e campos inválidos voltam com o campo", async () => {
    usarNavegador();
    expect(await chamar("entrar", undefined)).toMatchObject({ ok: false, erro: { codigo: "INVALIDO" } });
    expect(await chamar("cadastrar", { nome: " ", email: "ana@exemplo.com" })).toMatchObject({ erro: { campo: "nome" } });
    expect(await chamar("cadastrar", { nome: "Ana", email: ["x"] })).toMatchObject({ erro: { campo: "email" } });
    expect(await chamar("pedirRecuperacao", { email: "ana" })).toMatchObject({ erro: { campo: "email" } });
    expect(await chamar("criarSenha", { codigo: "x", senha: "curta" })).toMatchObject({ erro: { campo: "senha" } });
    expect(await chamar("criarSenha", { codigo: "x", senha: SENHA })).toMatchObject({ erro: { campo: "codigo" } });
  });

  it("pelo link, a conta criada é a do e-mail do convite, mesmo que outro seja enviado", async () => {
    const { token, convite } = await cenario.convidar(await cenario.projeto("SOL"), provedor.emailNovo());
    const navegador = usarNavegador();
    const dados = { token, nome: "Ana", senha: SENHA, email: "intruso@exemplo.com" };
    expect(await chamar("criarContaDoConvite", dados)).toEqual({ ok: true, dados: { destino: "/projetos" } });
    expect(await provedor.auth(navegador).getCurrentUser()).toMatchObject({ email: convite.email });
    expect(codigoDe(await chamar("entrar", { email: "intruso@exemplo.com", senha: SENHA }))).toBe("INVALIDO");
  });

  it("aceitar com a conta de outro e-mail é negado (C37)", async () => {
    const { token } = await cenario.convidar(await cenario.projeto("LUA"), provedor.emailNovo());
    await entrarComoAlguem();
    expect(codigoDe(await chamar("aceitarConviteAberto", { token }))).toBe("NEGADO");
  });

  it("o cookie e o arquivo de contas não trazem a senha", async () => {
    const { navegador } = await entrarComoAlguem();
    expect(JSON.stringify([...navegador.cookies])).not.toContain(SENHA);
    expect(await readFile(join(provedor.pasta, "contas.json"), "utf8")).not.toContain(SENHA);
  });
});

describe("usuários de teste", () => {
  const EMAIL = "coordenador@teste.local";
  const entrarPeloAtalho = async (email = EMAIL) => {
    const navegador = usarNavegador();
    const resultado = await chamar("entrarComoUsuarioDeTeste", { email });
    return { resultado, navegador };
  };

  it("no modo local, o atalho só alcança os e-mails da lista", async () => {
    const criada = await provedor.auth().criarConta({ nome: "R", email: EMAIL as never, senha: SENHA_DE_TESTE });
    const { resultado, navegador } = await entrarPeloAtalho();
    expect(resultado.ok).toBe(true);
    expect(await provedor.auth(navegador).getCurrentUser()).toEqual(criada);

    const outro = await provedor.auth().criarConta({ nome: "X", email: provedor.emailNovo(), senha: SENHA_DE_TESTE });
    expect(codigoDe((await entrarPeloAtalho(outro.email)).resultado)).toBe("NEGADO");
  });

  it("no modo de nuvem, a action é recusada sem consultar nada", async () => {
    vi.stubEnv("APP_RUNTIME", "cloud");
    vi.stubEnv("DATABASE_URL", "postgresql://usuario:senha@127.0.0.1:1/postgres");
    vi.stubEnv("SUPABASE_URL", "https://projeto.invalid");
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_de-teste");
    const rede = vi.spyOn(globalThis, "fetch");
    try {
      const { resultado, navegador } = await entrarPeloAtalho();
      expect(codigoDe(resultado)).toBe("NEGADO");
      expect([...navegador.cookies]).toEqual([]);
      expect(rede).not.toHaveBeenCalled();
      await encerrarContainer();
    } finally {
      rede.mockRestore();
      vi.stubEnv("APP_RUNTIME", "local");
    }
  });
});
