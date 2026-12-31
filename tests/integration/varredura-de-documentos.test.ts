import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { ESTADOS, type EstadoDaRevisao } from "@/core/domain/documento";
import { ErroDeDominio, naoEncontrado } from "@/core/domain/erros";
import {
  aprovacaoPedida,
  arquivoBaixado,
  arquivoEnviado,
  documentoMovido,
  pedidoCancelado,
  pedidoDevolvido,
  revisaoCompartilhada,
} from "@/core/domain/eventos";
import type { Fase } from "@/core/domain/fase";
import type { Formato } from "@/core/domain/formato";
import { codigoDaRevisao } from "@/core/domain/padrao-nomenclatura";
import { novaPasta, type Pasta } from "@/core/domain/pasta";
import type { SituacaoDaSubmissao, Submissao } from "@/core/domain/submissao";
import type { IStorageGateway } from "@/core/ports/storage-gateway";
import { abrirDocumento } from "@/core/use-cases/abrir-documento";
import { consultarAcesso, liberarAcesso, removerAcesso } from "@/core/use-cases/acesso-a-pasta";
import { acessarDocumentos } from "@/core/use-cases/acessar-documentos";
import { removerMembro } from "@/core/use-cases/alterar-membro";
import { aprovarEmLote, aprovarPedido, devolverEmLote, devolverPedido } from "@/core/use-cases/decidir-pedido";
import { abrirPrancha, emitirDownload } from "@/core/use-cases/emitir-download";
import { listarDocumentos, type PastaDeDocumentos } from "@/core/use-cases/listar-documentos";
import { listarFila } from "@/core/use-cases/listar-fila";
import { moverDocumento } from "@/core/use-cases/mover-documento";
import { obterHistorico } from "@/core/use-cases/obter-historico";
import { criarSubpasta, excluirSubpasta, moverSubpasta, renomearSubpasta } from "@/core/use-cases/organizar-subpastas";
import { cancelarPedido, pedirAprovacao } from "@/core/use-cases/pedir-aprovacao";
import { prepararDecisao } from "@/core/use-cases/preparar-decisao";
import { publicarEmLote, publicarRevisao } from "@/core/use-cases/publicar-revisao";
import { retomarRevisao } from "@/core/use-cases/retomar-revisao";
import { AGORA, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { LIMITES } from "../apoio/envio";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { gravarDocumento, type DocumentoGravado, type RevisaoAGravar } from "./apoio/documentos";

const { consultar, fotografar, unitOfWork, cenario } = usarBancoDeTeste();

const INEXISTENTE = naoEncontrado().dados;

/** Só a URL importa aqui: a entrega de verdade está em entrega-de-arquivos.test.ts. */
const armazenamento = {
  createDownloadUrl: async (chave: string, validade: number) => `https://arquivos.invalid/${chave}?validade=${validade}`,
} as IStorageGateway;
const contextoDe = (pessoa: Pessoa) => ({ ...pessoa.em(), armazenamento, limitesDeArquivos: LIMITES });

interface Prancha {
  readonly disciplina: "ARQ" | "EST" | "PAI";
  readonly fase: Fase;
  readonly folha: string;
  readonly emPlantas?: boolean;
  readonly revisoes: readonly { readonly estado: EstadoDaRevisao; readonly versoes?: readonly (readonly Formato[])[] }[];
}

/** ARQ é da equipe de Ana, EST é da de Edu e PAI não tem equipe. A obra recebe só o executivo. */
const PRANCHAS = {
  A: {
    disciplina: "ARQ",
    fase: "EXECUTIVO",
    folha: "F001",
    revisoes: [
      { estado: "ARQUIVADO" },
      { estado: "PUBLICADO", versoes: [["PDF"], ["PDF", "DWG"]] },
      { estado: "COMPARTILHADO" },
      { estado: "WIP", versoes: [["PDF"], ["PDF"]] },
    ],
  },
  B: { disciplina: "ARQ", fase: "LEGAL", folha: "F001", revisoes: [{ estado: "PUBLICADO" }, { estado: "WIP" }] },
  C: {
    disciplina: "ARQ",
    fase: "EXECUTIVO",
    folha: "F002",
    emPlantas: true,
    revisoes: [{ estado: "WIP", versoes: [["PDF"], ["PDF"]] }],
  },
  D: { disciplina: "EST", fase: "EXECUTIVO", folha: "F003", revisoes: [{ estado: "COMPARTILHADO" }] },
  E: { disciplina: "ARQ", fase: "ANTEPROJETO", folha: "F001", revisoes: [{ estado: "WIP" }] },
  F: { disciplina: "PAI", fase: "EXECUTIVO", folha: "F004", revisoes: [{ estado: "WIP" }] },
} as const satisfies Record<string, Prancha>;
type NomeDaPrancha = keyof typeof PRANCHAS;
const NOMES = Object.keys(PRANCHAS) as NomeDaPrancha[];

/** Nas quatro situações, com um pendente em um WIP que uma liberação mostra a quem é de fora (F03). */
const PEDIDOS = {
  A3: "PENDENTE",
  A2: "APROVADA",
  B1: "DEVOLVIDA",
  C0: "PENDENTE",
  D0: "APROVADA",
  E0: "CANCELADA",
} as const satisfies Record<string, SituacaoDaSubmissao>;
const PEDIDOS_FEITOS = Object.entries(PEDIDOS).map(([alvo, situacao]) => ({
  alvo,
  nome: alvo[0] as NomeDaPrancha,
  numero: Number(alvo[1]),
  situacao,
}));

interface Alcance {
  /** Escrito à mão, sem nenhuma função do domínio: os RXX que a pessoa vê em cada documento. */
  readonly ve: Partial<Record<NomeDaPrancha, readonly number[]>>;
  /** Os de "Todos os documentos". */
  readonly exibe: readonly string[];
  readonly versoesInternasDe: readonly NomeDaPrancha[];
  readonly estados: readonly EstadoDaRevisao[];
  readonly wipSoDaPropriaEquipe: boolean;
  readonly arvore: readonly string[];
}

const DO_LEITOR = { A: [1], B: [0] };
const TUDO = { A: [0, 1, 2, 3], B: [0, 1], C: [0], D: [0], E: [0], F: [0] };

const ALCANCES: Record<string, Alcance> = {
  coordenador: {
    ve: TUDO,
    exibe: ["A R02", "B R00", "C R00", "D R00", "E R00", "F R00"],
    versoesInternasDe: NOMES,
    estados: ESTADOS,
    wipSoDaPropriaEquipe: false,
    arvore: [
      "ARQ 4",
      "ARQ/ESTUDO_PRELIMINAR 0", "ARQ/ANTEPROJETO 1", "ARQ/LEGAL 1", "ARQ/PRE_EXECUTIVO 0", "ARQ/EXECUTIVO 2",
      "ARQ/EXECUTIVO/Plantas 1", "ARQ/EXECUTIVO/Vazia 0",
      "EST 1",
      "EST/ESTUDO_PRELIMINAR 0", "EST/ANTEPROJETO 0", "EST/PRE_EXECUTIVO 0", "EST/EXECUTIVO 1",
      "PAI 1",
      "PAI/ESTUDO_PRELIMINAR 0", "PAI/ANTEPROJETO 0", "PAI/PRE_EXECUTIVO 0", "PAI/EXECUTIVO 1",
    ],
  },
  "projetista da equipe": {
    ve: { ...TUDO, F: [] },
    exibe: ["A R02", "B R00", "C R00", "D R00", "E R00"],
    versoesInternasDe: ["A", "B", "C", "E"],
    estados: ESTADOS,
    wipSoDaPropriaEquipe: true,
    arvore: [
      "ARQ 4",
      "ARQ/ESTUDO_PRELIMINAR 0", "ARQ/ANTEPROJETO 1", "ARQ/LEGAL 1", "ARQ/PRE_EXECUTIVO 0", "ARQ/EXECUTIVO 2",
      "ARQ/EXECUTIVO/Plantas 1", "ARQ/EXECUTIVO/Vazia 0",
      "EST 1", "EST/EXECUTIVO 1",
    ],
  },
  "projetista de outra equipe": {
    // Sem a R00 de A: a arquivada é só da equipe da disciplina e da coordenação (F02B, C06).
    ve: { A: [1, 2], B: [0], D: [0] },
    exibe: ["A R02", "B R00", "D R00"],
    versoesInternasDe: ["D"],
    estados: ESTADOS,
    wipSoDaPropriaEquipe: true,
    arvore: [
      "ARQ 2", "ARQ/LEGAL 1", "ARQ/EXECUTIVO 1",
      "EST 1",
      "EST/ESTUDO_PRELIMINAR 0", "EST/ANTEPROJETO 0", "EST/PRE_EXECUTIVO 0", "EST/EXECUTIVO 1",
    ],
  },
  obra: {
    ve: { A: [1] },
    exibe: ["A R01"],
    versoesInternasDe: [],
    estados: ["PUBLICADO"],
    wipSoDaPropriaEquipe: false,
    arvore: ["ARQ 1", "ARQ/EXECUTIVO 1"],
  },
  leitor: {
    ve: DO_LEITOR,
    exibe: ["A R01", "B R00"],
    versoesInternasDe: [],
    estados: ["PUBLICADO"],
    wipSoDaPropriaEquipe: false,
    arvore: ["ARQ 2", "ARQ/LEGAL 1", "ARQ/EXECUTIVO 1"],
  },
  "leitor com uma liberação": {
    ve: { ...DO_LEITOR, C: [0] },
    exibe: ["A R01", "B R00", "C R00"],
    versoesInternasDe: [],
    estados: ["WIP", "PUBLICADO"],
    wipSoDaPropriaEquipe: false,
    arvore: ["ARQ 3", "ARQ/LEGAL 1", "ARQ/EXECUTIVO 2", "ARQ/EXECUTIVO/Plantas 1"],
  },
};
const PAPEIS = Object.keys(ALCANCES);
const DE_FORA = ["administrador geral", "membro removido", "estranho"];

let ria: MontagemDeProjeto;
let ipe: MontagemDeProjeto;
let ana: Pessoa;
let equipeDeEstrutura: string;
let pastas: Record<"plantas" | "vazia", Pasta>;
/** A do "leitor com uma liberação", em Plantas. */
let liberacaoId: string;
let gravadas: Record<NomeDaPrancha, DocumentoGravado>;
let doIpe: DocumentoGravado;
/** Pela chave de `PEDIDOS`. */
let pedidos: Record<string, Submissao>;
let pessoas: Record<string, Pessoa>;

const marca = (nome: string, numero: number) => `Título ${nome}${numero} reservado`;
const anotacao = (nome: string, numero: number) => `Anotação ${nome}${numero} de trabalho`;

const textoDoPedido = (alvo: string) => `Texto do pedido ${alvo}`;
const motivoDaDevolucao = (alvo: string) => `Motivo da devolução ${alvo}`;

/** O pedido de Ana, a decisão e os eventos que os dois deixam. */
async function gravarPedido({ alvo, nome, numero, situacao }: (typeof PEDIDOS_FEITOS)[number]): Promise<void> {
  const { documento, revisoes } = gravadas[nome];
  const revisao = revisoes[numero];
  const pendente = situacao === "PENDENTE";
  const quemDecide = situacao === "CANCELADA" ? ana.usuario.id : ria.coordenador.usuario.id;
  const submissao: Submissao = {
    id: randomUUID(),
    projetoId: ria.id,
    revisaoId: revisao.id,
    versao: revisao.versaoAtual,
    situacao,
    oQueMudou: textoDoPedido(alvo),
    pedidaPor: ana.usuario.id,
    pedidaEm: AGORA,
    decididaPor: pendente ? null : quemDecide,
    decididaEm: pendente ? null : AGORA,
    motivo: situacao === "DEVOLVIDA" ? motivoDaDevolucao(alvo) : null,
  };
  pedidos[alvo] = submissao;
  const pedido = { revisao, submissao, conteudoProprio: false };
  const por = { usuarioId: quemDecide, agora: AGORA };
  const decisao = {
    PENDENTE: () => [],
    APROVADA: () => [revisaoCompartilhada(documento, pedido, por)],
    DEVOLVIDA: () => [pedidoDevolvido(documento, pedido, por)],
    CANCELADA: () => [pedidoCancelado(documento, { revisao, submissao }, por)],
  }[situacao]();
  await unitOfWork.run(async ({ documentos, eventos }) => {
    await documentos.salvarSubmissao(submissao);
    await eventos.registrar([
      aprovacaoPedida(documento, { revisao, submissao }, { usuarioId: ana.usuario.id, agora: AGORA }),
      ...decisao,
    ]);
  });
}

const registrarEnvios = ({ documento, revisoes, arquivos }: DocumentoGravado, usuarioId: string) =>
  unitOfWork.run(({ eventos }) =>
    eventos.registrar(
      arquivos.map((arquivo) =>
        arquivoEnviado(
          { documento, revisao: revisoes.find(({ id }) => id === arquivo.revisaoId)!, arquivo },
          { usuarioId, agora: AGORA },
        ),
      ),
    ),
  );

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  ipe = await cenario.projeto("IPE");
  const arquitetura = await cenario.equipe(ria, "Arquitetura", ["ARQ"]);
  const estrutura = await cenario.equipe(ria, "Estrutura", ["EST"]);
  equipeDeEstrutura = estrutura.id;
  await unitOfWork.run(async ({ projetos }) => {
    const atual = await projetos.estrutura(ria.id);
    const { EST, PAI, ARQ } = ria.disciplinas;
    const previstas = atual.fasesPorDisciplina;
    await projetos.salvarEstrutura({
      ...atual,
      fasesPorDisciplina: {
        [EST]: previstas[EST],
        [PAI]: previstas[PAI],
        [ARQ]: ["ESTUDO_PRELIMINAR", "ANTEPROJETO", "LEGAL", "PRE_EXECUTIVO", "EXECUTIVO"],
      },
    });
  });
  ana = await cenario.membro(ria, "ana", "PROJETISTA", arquitetura.id);
  const removido = await cenario.membro(ria, "removido", "PROJETISTA", arquitetura.id);
  await removerMembro(ria.coordenador.em(), { projetoId: ria.id, membroId: removido.membroId });
  const liberado = await cenario.membro(ria, "liberado", "LEITOR");
  pessoas = {
    coordenador: ria.coordenador,
    "projetista da equipe": ana,
    "projetista de outra equipe": await cenario.membro(ria, "edu", "PROJETISTA", estrutura.id),
    obra: await cenario.membro(ria, "obra", "OBRA"),
    leitor: await cenario.membro(ria, "leitor", "LEITOR"),
    "leitor com uma liberação": liberado,
    "administrador geral": await cenario.administrador(),
    "membro removido": removido,
    estranho: await cenario.conta("estranho"),
  };

  const pasta = (nome: string) =>
    novaPasta({ projetoId: ria.id, disciplinaId: ria.disciplinas.ARQ, fase: "EXECUTIVO", maeId: null, nome }, [], AGORA);
  pastas = { plantas: pasta("Plantas"), vazia: pasta("Vazia") };
  liberacaoId = randomUUID();
  await unitOfWork.run(async ({ documentos, projetos }) => {
    for (const nova of Object.values(pastas)) await documentos.salvarPasta(nova);
    await projetos.salvarLiberacao({
      id: liberacaoId,
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      fase: "EXECUTIVO",
      pastaId: pastas.plantas.id,
      para: { tipo: "MEMBRO", id: liberado.membroId },
      estados: ["WIP"],
      validoAte: null,
      liberadaPor: ria.coordenador.usuario.id,
      criadaEm: AGORA,
      encerradaEm: null,
    });
  });

  const gravar = async (nome: NomeDaPrancha): Promise<[NomeDaPrancha, DocumentoGravado]> => {
    const { disciplina, fase, folha, revisoes, ...resto }: Prancha = PRANCHAS[nome];
    const gravado = await gravarDocumento(unitOfWork, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas[disciplina],
      fase,
      chavePrancha: `${disciplina}-${folha}`,
      pastaId: resto.emPlantas ? pastas.plantas.id : null,
      autorId: ana.usuario.id,
      revisoes: revisoes.map((revisao, numero): RevisaoAGravar => ({
        ...revisao,
        titulo: marca(nome, numero),
        codigo: `RIA-${nome}${numero}`,
        oQueMudou: anotacao(nome, numero),
      })),
    });
    await registrarEnvios(gravado, ana.usuario.id);
    return [nome, gravado];
  };
  gravadas = {} as typeof gravadas;
  for (const nome of NOMES) gravadas[nome] = (await gravar(nome))[1];
  pedidos = {};
  for (const pedido of PEDIDOS_FEITOS) await gravarPedido(pedido);
  // De outro projeto, publicado: o endereço de um projeto não serve para abrir o que é de outro.
  doIpe = await gravarDocumento(unitOfWork, {
    projetoId: ipe.id,
    disciplinaId: ipe.disciplinas.ARQ,
    chavePrancha: "ARQ-F001",
    autorId: ipe.coordenador.usuario.id,
    revisoes: [{ estado: "PUBLICADO" }],
  });
  await unitOfWork.run(({ eventos }) =>
    eventos.registrar([
      arquivoBaixado(
        { documento: gravadas.A.documento, revisao: gravadas.A.revisoes[1], arquivo: gravadas.A.arquivos[2] },
        { usuarioId: pessoas.obra.usuario.id, agora: AGORA },
      ),
      documentoMovido({ ...gravadas.C.documento, pastaId: pastas.vazia.id }, gravadas.C.documento, {
        usuarioId: ana.usuario.id,
        agora: AGORA,
      }),
    ]),
  );
});

const recusa = async (acao: Promise<unknown>) =>
  acao.then(
    () => "SEM ERRO",
    (erro: unknown) => (erro instanceof ErroDeDominio ? erro.dados : erro),
  );

const listar = (pessoa: Pessoa, parametros: Record<string, string> = {}) =>
  listarDocumentos(pessoa.em(), { projetoId: ria.id, parametros });
const abrir = (pessoa: Pessoa, documentoId: string) => abrirDocumento(pessoa.em(), { projetoId: ria.id, documentoId });
const historico = (pessoa: Pessoa, documentoId: string) =>
  obterHistorico(pessoa.em(), { projetoId: ria.id, documentoId });
/** As três sobre uma subpasta que existe. */
const mudancasDaPasta = (pessoa: Pessoa, pastaId: string, destinoId: string | null, projetoId = ria.id) => [
  renomearSubpasta(pessoa.em(), { projetoId, pastaId, nome: "Outro nome" }),
  moverSubpasta(pessoa.em(), { projetoId, pastaId, destinoId }),
  excluirSubpasta(pessoa.em(), { projetoId, pastaId }),
];
/** Consultar e liberar no lugar, e remover a liberação. Tudo o mais no pedido é válido. */
const acessoAPasta = (
  pessoa: Pessoa,
  lugar: { disciplinaId: string; fase: string | null; pastaId: string | null },
  aRemover: string,
  projetoId = ria.id,
) => [
  consultarAcesso(pessoa.em(), { projetoId, ...lugar }),
  liberarAcesso(pessoa.em(), {
    projetoId,
    ...lugar,
    para: { tipo: "EQUIPE", id: equipeDeEstrutura },
    estados: ["WIP"],
    ultimoDia: null,
  }),
  removerAcesso(pessoa.em(), { projetoId, liberacaoId: aRemover }),
];
const retomar = (pessoa: Pessoa, documentoId: string, revisaoId: string, projetoId = ria.id) =>
  retomarRevisao(pessoa.em(), { projetoId, documentoId, revisaoId, motivo: "A R01 foi enviada por engano" });
/** Pedir, cancelar, decidir e publicar. Com uma versão que nenhuma revisão tem, o pedido nunca é aceito. */
const doFluxo = (
  pessoa: Pessoa,
  { documentoId, revisaoId, numero, submissaoId }: Record<"documentoId" | "revisaoId" | "submissaoId", string> & { numero: number },
  projetoId = ria.id,
) => ({
  pedir: () => pedirAprovacao(pessoa.em(), { projetoId, documentoId, numero, versao: 99 }),
  cancelar: () => cancelarPedido(pessoa.em(), { projetoId, submissaoId }),
  aprovar: () => aprovarPedido(pessoa.em(), { projetoId, submissaoId }),
  devolver: () => devolverPedido(pessoa.em(), { projetoId, submissaoId, motivo: "Rever" }),
  publicar: () => publicarRevisao(pessoa.em(), { projetoId, documentoId, revisaoId, ressalvas: null }),
});
const semRelato = () => undefined;
const ENTREGAS = { baixar: emitirDownload, "abrir a prancha": abrirPrancha };

const nomeDe = (documentoId: string) => NOMES.find((nome) => gravadas[nome].documento.id === documentoId);
const numerosQueVe = ({ ve }: Alcance, nome: NomeDaPrancha): readonly number[] => ve[nome] ?? [];

const achatar = (arvore: readonly PastaDeDocumentos[], caminho = ""): string[] =>
  arvore.flatMap((pasta) => {
    const aqui = `${caminho}${pasta.codigo ?? (pasta.lugar.pastaId ? pasta.nome : pasta.chave)}`;
    return [`${aqui} ${pasta.contagem.todos}`, ...achatar(pasta.pastas, `${aqui}/`)];
  });

/** Tudo o que identifica cada revisão, para procurar em respostas inteiras. */
const sinaisDaRevisao = (nome: NomeDaPrancha, numero: number): string[] => {
  const { revisoes, arquivos } = gravadas[nome];
  const revisao = revisoes[numero];
  return [
    revisao.id,
    revisao.codigo,
    revisao.titulo,
    ...arquivos.filter(({ revisaoId }) => revisaoId === revisao.id).map(({ id }) => id),
  ];
};

describe("cada papel, em cada consulta (C53 a C57)", () => {
  it.each(PAPEIS)("%s: lista e árvore só trazem o que vê, em todas as pastas de estado", async (papel) => {
    const alcance = ALCANCES[papel];
    const pessoa = pessoas[papel];
    const todos = await listar(pessoa);
    expect(todos.linhas.map(({ documentoId, rxx }) => `${nomeDe(documentoId)} ${rxx}`).sort()).toEqual(alcance.exibe);
    expect([todos.total, todos.contagem.todos]).toEqual([alcance.exibe.length, alcance.exibe.length]);
    expect(todos.estados).toEqual(alcance.estados);
    expect(todos.wipSoDaPropriaEquipe).toBe(alcance.wipSoDaPropriaEquipe);
    expect(achatar(todos.arvore)).toEqual(alcance.arvore);

    for (const estado of ESTADOS) {
      const esperadas = NOMES.flatMap((nome) => {
        const doEstado = numerosQueVe(alcance, nome).filter((numero) => PRANCHAS[nome].revisoes[numero]!.estado === estado);
        return doEstado.length > 0 ? [`${nome} ${codigoDaRevisao(Math.max(...doEstado))}`] : [];
      });
      const { linhas, total, lugar } = await listar(pessoa, { estado });
      expect(linhas.map(({ documentoId, rxx }) => `${nomeDe(documentoId)} ${rxx}`).sort(), estado).toEqual(esperadas);
      expect([total, todos.contagem.porEstado[estado]], estado).toEqual([esperadas.length, esperadas.length]);
      expect(lugar, estado).toEqual(alcance.estados.includes(estado) ? { estado } : null);
    }
  });

  it.each(PAPEIS)("%s: a busca só encontra pela revisão exibida", async (papel) => {
    const encontrados: string[] = [];
    for (const nome of NOMES) {
      for (const numero of PRANCHAS[nome].revisoes.keys()) {
        for (const q of [marca(nome, numero), `ria-${nome}${numero}`]) {
          const { linhas, total } = await listar(pessoas[papel], { q });
          expect(linhas).toHaveLength(total);
          for (const { rxx } of linhas) encontrados.push(`${nome} ${rxx}`);
        }
      }
    }
    expect(encontrados).toEqual(ALCANCES[papel].exibe.flatMap((exibido) => [exibido, exibido]));
  });

  it.each(PAPEIS)("%s: abrir, versões internas e outras fases", async (papel) => {
    const alcance = ALCANCES[papel];
    for (const nome of NOMES) {
      const { documento, revisoes, arquivos } = gravadas[nome];
      const numeros = numerosQueVe(alcance, nome).toReversed();
      if (numeros.length === 0) {
        expect(await recusa(abrir(pessoas[papel], documento.id)), nome).toEqual(INEXISTENTE);
        continue;
      }
      const aberto = await abrir(pessoas[papel], documento.id);
      expect(aberto.revisoes.map(({ numero }) => numero), nome).toEqual(numeros);
      for (const { id, numero, versoesInternas, ...revisao } of aberto.revisoes) {
        const daRevisao = arquivos.filter(({ revisaoId }) => revisaoId === id);
        const { versaoAtual } = revisoes[numero];
        const atuais = daRevisao.filter(({ versaoInterna }) => versaoInterna === versaoAtual).map((arquivo) => arquivo.id);
        expect(revisao.arquivos.map((arquivo) => arquivo.id).sort(), nome).toEqual(atuais.sort());
        const esperadas = Array.from({ length: versaoAtual }, (_, indice) => versaoAtual - indice);
        expect(versoesInternas?.map((versao) => versao.numero) ?? null, `${papel}, ${nome}`).toEqual(
          alcance.versoesInternasDe.includes(nome) ? esperadas : null,
        );
      }
      const mesmaPrancha = NOMES.filter((outra) => gravadas[outra].documento.chavePrancha === documento.chavePrancha);
      expect(
        aberto.fases.flatMap(({ fase, documento: dela }) =>
          dela ? [[fase.valor, nomeDe(dela.documentoId), dela.revisoes.map(({ numero }) => numero)]] : [],
        ),
        nome,
      ).toEqual(
        (["ANTEPROJETO", "LEGAL", "EXECUTIVO"] as const).flatMap((fase) =>
          mesmaPrancha
            .filter((outra) => PRANCHAS[outra].fase === fase && numerosQueVe(alcance, outra).length > 0)
            .map((outra) => [fase, outra, numerosQueVe(alcance, outra).toReversed()]),
        ),
      );
    }
  });

  it.each(PAPEIS)("%s: histórico só com o que vê, e acessos só para a coordenação", async (papel) => {
    const alcance = ALCANCES[papel];
    for (const nome of NOMES) {
      const { documento, revisoes, arquivos } = gravadas[nome];
      const numeros = numerosQueVe(alcance, nome);
      if (numeros.length === 0) {
        expect(await recusa(historico(pessoas[papel], documento.id)), nome).toEqual(INEXISTENTE);
        continue;
      }
      const internas = alcance.versoesInternasDe.includes(nome);
      const { eventos, acessos } = await historico(pessoas[papel], documento.id);
      const enviados = eventos.flatMap((evento) =>
        evento.tipo === "ARQUIVO_ENVIADO" ? [`${evento.rxx} ${evento.formato} v${evento.versaoInterna}`] : [],
      );
      const esperados = arquivos.flatMap(({ revisaoId, versaoInterna, formato }) => {
        const revisao = revisoes.find(({ id }) => id === revisaoId)!;
        const aparece = numeros.includes(revisao.numero) && (internas || versaoInterna === revisao.versaoAtual);
        return aparece ? [`${codigoDaRevisao(revisao.numero)} ${formato} v${internas ? versaoInterna : null}`] : [];
      });
      expect(enviados.sort(), nome).toEqual(esperados.sort());
      const organiza = papel === "coordenador" || papel === "projetista da equipe";
      expect(eventos.filter(({ tipo }) => tipo === "DOCUMENTO_MOVIDO"), nome).toEqual(
        nome === "C"
          ? [{ tipo: "DOCUMENTO_MOVIDO", quem: "ana", quando: AGORA, de: organiza ? "Vazia" : null, para: "Plantas" }]
          : [],
      );
      expect(acessos?.recentes.map(({ quem, rxx }) => `${quem} ${rxx}`) ?? null, nome).toEqual(
        papel === "coordenador" ? (nome === "A" ? ["obra R01"] : []) : null,
      );
    }
  });

  it.each(PAPEIS)("%s: baixa e abre só os arquivos que vê; os demais não existem e nada é registrado", async (papel) => {
    const alcance = ALCANCES[papel];
    const totalDeEventos = async () => (await consultar("SELECT id FROM cde.evento")).length;
    for (const nome of NOMES) {
      const { revisoes, arquivos } = gravadas[nome];
      for (const { id: arquivoId, revisaoId, versaoInterna, formato, chaveStorage } of arquivos) {
        const { numero, versaoAtual } = revisoes.find(({ id }) => id === revisaoId)!;
        const alcanca =
          numerosQueVe(alcance, nome).includes(numero) &&
          (versaoInterna === versaoAtual || alcance.versoesInternasDe.includes(nome));
        for (const [entrega, entregar] of Object.entries(ENTREGAS)) {
          const antes = await totalDeEventos();
          const resposta = await entregar(contextoDe(pessoas[papel]), { projetoId: ria.id, arquivoId }).catch(
            (erro: unknown) => (erro as ErroDeDominio).dados,
          );
          const onde = `${entrega}: ${nome} R0${numero} v${versaoInterna} ${formato}`;
          const depois = (await totalDeEventos()) - antes;
          if (!alcanca) expect([resposta, depois], onde).toEqual([INEXISTENTE, 0]);
          else if (entrega !== "baixar" && formato !== "PDF") {
            expect([resposta, depois], onde).toEqual([expect.objectContaining({ codigo: "INVALIDO" }), 0]);
          } else {
            expect([resposta, depois], onde).toEqual([{ url: `https://arquivos.invalid/${chaveStorage}?validade=300` }, 1]);
          }
        }
      }
    }
  });

  it.each(PAPEIS)("%s: nenhuma resposta, inteira, traz dado interno ou sinal do que está oculto", async (papel) => {
    const alcance = ALCANCES[papel];
    const pessoa = pessoas[papel];
    const respostas: unknown[] = [await listar(pessoa)];
    for (const estado of ESTADOS) respostas.push(await listar(pessoa, { estado }));
    for (const nome of NOMES.filter((outra) => numerosQueVe(alcance, outra).length > 0)) {
      respostas.push(await abrir(pessoa, gravadas[nome].documento.id), await historico(pessoa, gravadas[nome].documento.id));
    }
    const texto = JSON.stringify(respostas);

    const ocultos = NOMES.flatMap((nome) => {
      const numeros = numerosQueVe(alcance, nome);
      const { documento, arquivos, revisoes } = gravadas[nome];
      const antigos = arquivos.filter(
        ({ revisaoId, versaoInterna }) => versaoInterna < revisoes.find(({ id }) => id === revisaoId)!.versaoAtual,
      );
      return [
        ...(numeros.length === 0 ? [documento.id] : []),
        ...revisoes.filter(({ numero }) => !numeros.includes(numero)).flatMap(({ numero }) => sinaisDaRevisao(nome, numero)),
        ...(alcance.versoesInternasDe.includes(nome) ? [] : antigos.map(({ id }) => id)),
        // “O que mudou” não chega nem com a revisão visível (F02B, C29).
        ...(alcance.versoesInternasDe.includes(nome) ? [] : revisoes.map(({ numero }) => anotacao(nome, numero))),
      ];
    });
    // O texto aprovado é de todos os que veem a revisão; o resto do pedido, só da equipe e da coordenação (F03, C30, C31).
    const doPedido = PEDIDOS_FEITOS.flatMap(({ alvo, nome, numero, situacao }) => {
      const interno = alcance.versoesInternasDe.includes(nome);
      const leOTexto = interno || (situacao === "APROVADA" && numerosQueVe(alcance, nome).includes(numero));
      const internos = [pedidos[alvo].id, ...(situacao === "DEVOLVIDA" ? [motivoDaDevolucao(alvo)] : [])];
      return [
        { sinal: textoDoPedido(alvo), le: leOTexto },
        ...internos.map((sinal) => ({ sinal, le: interno })),
      ];
    });
    for (const { sinal, le } of doPedido) expect(texto.includes(sinal), sinal).toBe(le);
    const deNinguem = [
      ...NOMES.flatMap((nome) => gravadas[nome].arquivos.flatMap(({ chaveStorage, sha256 }) => [chaveStorage, sha256])),
      ...Object.values(pessoas).map(({ usuario }) => usuario.id),
      "chaveStorage",
      "chavePrancha",
      "autorId",
      doIpe.documento.id,
    ];
    // A subpasta vazia, e o motivo de não excluir a outra, só para quem as organiza.
    const organiza = alcance.arvore.some((lugar) => lugar.includes("/Vazia "));
    const daOrganizacao = organiza ? [] : [pastas.vazia.id, `"${pastas.vazia.nome}"`, "antes de excluir"];
    expect([...ocultos, ...deNinguem, ...daOrganizacao].filter((sinal) => texto.includes(sinal))).toEqual([]);
    // Sem isto, a busca acima passaria com respostas vazias.
    const visiveis = NOMES.flatMap((nome) => numerosQueVe(alcance, nome).map((numero) => gravadas[nome].revisoes[numero].id));
    expect(visiveis.filter((id) => !texto.includes(id))).toEqual([]);
    const lidas = NOMES.flatMap((nome) =>
      alcance.versoesInternasDe.includes(nome) ? numerosQueVe(alcance, nome).map((numero) => anotacao(nome, numero)) : [],
    );
    expect(lidas.filter((lida) => !texto.includes(lida))).toEqual([]);
  });

  it.each(DE_FORA)("%s: tudo é igual a um projeto que não existe, e nada é gravado", async (quem) => {
    const pessoa = pessoas[quem];
    const antes = await fotografar();
    const [documentoId, arquivoId] = [gravadas.A.documento.id, gravadas.A.arquivos[0].id];
    const [{ id: arquivadaId }] = gravadas.A.revisoes;
    for (const projetoId of [ria.id, randomUUID(), "x"]) {
      for (const acao of [
        listarDocumentos(pessoa.em(), { projetoId }),
        listarDocumentos(pessoa.em(), { projetoId, parametros: { q: "planta", estado: "PUBLICADO" } }),
        abrirDocumento(pessoa.em(), { projetoId, documentoId }),
        obterHistorico(pessoa.em(), { projetoId, documentoId }),
        emitirDownload(contextoDe(pessoa), { projetoId, arquivoId }),
        abrirPrancha(contextoDe(pessoa), { projetoId, arquivoId }),
        moverDocumento(pessoa.em(), { projetoId, documentoId, destinoId: pastas.plantas.id }),
        retomar(pessoa, documentoId, arquivadaId, projetoId),
        ...Object.values(
          doFluxo(pessoa, { documentoId, revisaoId: gravadas.A.revisoes[2].id, numero: 3, submissaoId: pedidos.A3.id }, projetoId),
        ).map((acao) => acao()),
        aprovarEmLote(pessoa.em(), { projetoId, submissoes: [pedidos.A3.id] }, semRelato),
        devolverEmLote(pessoa.em(), { projetoId, submissoes: [pedidos.A3.id], motivo: "Rever" }, semRelato),
        publicarEmLote(pessoa.em(), { projetoId, itens: [{ documentoId, revisaoId: gravadas.A.revisoes[2].id }] }, semRelato),
        listarFila(pessoa.em(), { projetoId }),
        prepararDecisao(pessoa.em(), { projetoId, revisaoId: gravadas.A.revisoes[3].id }),
        ...mudancasDaPasta(pessoa, pastas.vazia.id, pastas.plantas.id, projetoId),
        criarSubpasta(pessoa.em(), { projetoId, disciplinaId: ria.disciplinas.ARQ, fase: "EXECUTIVO", maeId: null, nome: "Nova" }),
        ...acessoAPasta(pessoa, { disciplinaId: ria.disciplinas.ARQ, fase: "EXECUTIVO", pastaId: pastas.plantas.id }, liberacaoId, projetoId),
      ]) {
        expect(await recusa(acao)).toEqual(INEXISTENTE);
      }
    }
    expect(await fotografar()).toEqual(antes);
  });

  it("id inexistente, malformado ou de outro projeto responde o mesmo que o oculto, até para a coordenação", async () => {
    const antes = await fotografar();
    for (const [documentoId, arquivoId] of [
      [randomUUID(), randomUUID()],
      ["x", "x"],
      ["", ""],
      [`${gravadas.A.documento.id}\u0000`, `${gravadas.A.arquivos[0].id}\u0000`],
      [doIpe.documento.id, doIpe.arquivos[0].id],
      [gravadas.A.arquivos[0].id, gravadas.A.documento.id],
    ]) {
      const dados = { projetoId: ria.id, arquivoId };
      const { coordenador } = pessoas;
      for (const acao of [
        abrir(coordenador, documentoId),
        historico(coordenador, documentoId),
        emitirDownload(contextoDe(coordenador), dados),
        abrirPrancha(contextoDe(coordenador), dados),
        moverDocumento(coordenador.em(), { projetoId: ria.id, documentoId, destinoId: null }),
        retomar(coordenador, documentoId, gravadas.A.revisoes[0].id),
        ...Object.values(
          doFluxo(coordenador, { documentoId, revisaoId: gravadas.A.revisoes[2].id, numero: 0, submissaoId: arquivoId }),
        ).map((acao) => acao()),
        ...mudancasDaPasta(coordenador, documentoId, null),
        ...acessoAPasta(coordenador, { disciplinaId: ria.disciplinas.ARQ, fase: "EXECUTIVO", pastaId: documentoId }, documentoId),
      ]) {
        expect(await recusa(acao), documentoId).toEqual(INEXISTENTE);
      }
    }
    expect(await fotografar()).toEqual(antes);
  });
});

describe("o que uma consulta recebe", () => {
  it("o escopo já montado, sem as liberações e as subpastas que a pessoa não vê", async () => {
    const acessado = await unitOfWork.run((repositorios) =>
      acessarDocumentos(repositorios, pessoas.leitor.em(), ria.id),
    );
    expect(Object.keys(acessado).sort()).toEqual(["acesso", "disciplinas", "escopo", "estrutura", "projeto", "usuario"]);
  });
});

describe("mover e organizar, por papel (C53)", () => {
  /** Escritos à mão: as subpastas de Arquitetura que cada um vê e quem pode mudá-las. */
  const VE_PLANTAS = ["coordenador", "projetista da equipe", "leitor com uma liberação"];
  const ORGANIZA = ["coordenador", "projetista da equipe"];
  const NEGADO = {
    codigo: "NEGADO",
    mensagem: "Só a equipe da disciplina e a coordenação organizam as subpastas.",
  };

  it.each(PAPEIS)("%s: o documento oculto é inexistente; o que vê e não organiza é negado; nada é gravado", async (papel) => {
    const { ve, versoesInternasDe } = ALCANCES[papel];
    const antes = await fotografar();
    let recusadas = 0;
    for (const nome of NOMES) {
      // A equipe da disciplina e a coordenação, as mesmas que veem as versões internas.
      if (versoesInternasDe.includes(nome)) continue;
      const esperado = (ve[nome] ?? []).length > 0 ? NEGADO : INEXISTENTE;
      // Quem não organiza recebe a mesma resposta para qualquer destino, exista ele ou não.
      for (const destinoId of [null, pastas.plantas.id, pastas.vazia.id, randomUUID(), "x"]) {
        const dados = { projetoId: ria.id, documentoId: gravadas[nome].documento.id, destinoId };
        expect(await recusa(moverDocumento(pessoas[papel].em(), dados)), nome).toEqual(esperado);
        recusadas += 1;
      }
    }
    expect(recusadas).toBe((NOMES.length - versoesInternasDe.length) * 5);
    expect(await fotografar()).toEqual(antes);
  });

  it.each(PAPEIS.filter((papel) => !ORGANIZA.includes(papel)))(
    "%s: subpasta oculta ou vazia é inexistente, e a que vê é negada; nada é gravado",
    async (papel) => {
      const antes = await fotografar();
      const { plantas, vazia } = pastas;
      for (const destinoId of [null, vazia.id, randomUUID()]) {
        for (const acao of mudancasDaPasta(pessoas[papel], plantas.id, destinoId)) {
          expect(await recusa(acao)).toEqual(VE_PLANTAS.includes(papel) ? NEGADO : INEXISTENTE);
        }
        for (const acao of mudancasDaPasta(pessoas[papel], vazia.id, destinoId)) {
          expect(await recusa(acao)).toEqual(INEXISTENTE);
        }
      }
      expect(await fotografar()).toEqual(antes);
    },
  );

  it.each(PAPEIS.filter((papel) => papel !== "coordenador"))(
    "%s: criar em um lugar que não vê é inexistente, e onde vê sem organizar é negado",
    async (papel) => {
      const antes = await fotografar();
      const { arvore } = ALCANCES[papel];
      const dasOrganizadas = papel === "projetista da equipe" ? "ARQ" : papel === "projetista de outra equipe" ? "EST" : null;
      const oDeFora = { disciplinaId: ipe.disciplinas.ARQ, fase: "EXECUTIVO" };
      const inexistentes = [oDeFora, { disciplinaId: randomUUID(), fase: "EXECUTIVO" }, { disciplinaId: "x", fase: "x" }];
      const lugares = (["ARQ", "EST", "PAI"] as const)
        .filter((codigo) => codigo !== dasOrganizadas)
        .flatMap((codigo) => ["ANTEPROJETO", "LEGAL", "EXECUTIVO", "OUTRA"].map((fase) => ({ codigo, fase })));
      for (const maeId of [null, pastas.plantas.id, pastas.vazia.id, randomUUID()]) {
        const criar = (lugar: { disciplinaId: string; fase: string }) =>
          recusa(criarSubpasta(pessoas[papel].em(), { projetoId: ria.id, ...lugar, maeId, nome: "Nova" }));
        for (const lugar of inexistentes) expect(await criar(lugar)).toEqual(INEXISTENTE);
        for (const { codigo, fase } of lugares) {
          const ve = arvore.some((linha) => linha.startsWith(`${codigo}/${fase} `));
          const obtido = await criar({ disciplinaId: ria.disciplinas[codigo], fase });
          expect(obtido, `${codigo}/${fase}`).toEqual(ve ? NEGADO : INEXISTENTE);
        }
      }
      expect(await fotografar()).toEqual(antes);
    },
  );

  it.each(ORGANIZA)("%s: organiza e move o que é da disciplina", async (papel) => {
    const pessoa = pessoas[papel];
    const { plantas, vazia } = pastas;
    const mover = (documentoId: string, destinoId: string | null) =>
      moverDocumento(pessoa.em(), { projetoId: ria.id, documentoId, destinoId });
    const ganhou = [{ nome: "liberado", equipe: null, estados: ["WIP"] }];
    expect(await mover(gravadas.A.documento.id, plantas.id)).toEqual({ ganham: ganhou, perdem: [] });
    expect(await mover(gravadas.C.documento.id, null)).toEqual({ ganham: [], perdem: ganhou });
    await criarSubpasta(pessoa.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      fase: "EXECUTIVO",
      maeId: vazia.id,
      nome: "Dentro",
    });
    await renomearSubpasta(pessoa.em(), { projetoId: ria.id, pastaId: vazia.id, nome: "Outra" });
    await moverSubpasta(pessoa.em(), { projetoId: ria.id, pastaId: vazia.id, destinoId: plantas.id });
    expect(achatar((await listar(pessoa)).arvore).filter((linha) => linha.includes("Plantas"))).toEqual([
      "ARQ/EXECUTIVO/Plantas 1",
      "ARQ/EXECUTIVO/Plantas/Outra 0",
      "ARQ/EXECUTIVO/Plantas/Outra/Dentro 0",
    ]);
  });
});

describe("retomar uma revisão, por papel (F02B, C17, C20)", () => {
  const NEGADO = { codigo: "NEGADO", mensagem: "Só os projetistas da equipe da disciplina retomam uma revisão dela." };

  it.each(PAPEIS)("%s: a oculta é inexistente, a que vê sem ser da equipe é negada, e nada é gravado", async (papel) => {
    const pessoa = pessoas[papel];
    const antes = await fotografar();
    for (const nome of NOMES) {
      const { documento, revisoes } = gravadas[nome];
      const daEquipe = papel === "projetista da equipe" && PRANCHAS[nome].disciplina === "ARQ";
      const daOutra = papel === "projetista de outra equipe" && PRANCHAS[nome].disciplina === "EST";
      for (const { id, numero } of revisoes) {
        const ve = numerosQueVe(ALCANCES[papel], nome).includes(numero);
        // Nenhuma destas pode voltar: as arquivadas já circularam, e as demais não estão em Arquivado.
        const daAutora = expect.objectContaining({ codigo: "CONFLITO" });
        const esperado = !ve ? INEXISTENTE : daEquipe || daOutra ? daAutora : NEGADO;
        expect(await recusa(retomar(pessoa, documento.id, id)), `${nome} R0${numero}`).toEqual(esperado);
      }
      for (const id of [randomUUID(), "x", gravadas[nome === "A" ? "B" : "A"].revisoes[0].id]) {
        expect(await recusa(retomar(pessoa, documento.id, id)), `${nome}: ${id}`).toEqual(INEXISTENTE);
      }
    }
    expect(await fotografar()).toEqual(antes);
  });
});

describe("o fluxo, por papel (F03, C20, C22)", () => {
  const negado = (mensagem: string) => ({ codigo: "NEGADO", mensagem });
  const DA_EQUIPE = negado("Só os projetistas da equipe da disciplina pedem aprovação ou cancelam o pedido.");
  const DECIDIR = negado("Só a coordenação aprova ou devolve um pedido.");
  const NEGADOS = {
    pedir: DA_EQUIPE,
    cancelar: DA_EQUIPE,
    aprovar: DECIDIR,
    devolver: DECIDIR,
    publicar: negado("Só a coordenação publica uma revisão."),
  };
  const EQUIPES: Record<string, string> = { "projetista da equipe": "ARQ", "projetista de outra equipe": "EST" };

  it.each(PAPEIS)("%s: a oculta é inexistente, a que vê sem poder é negada, e nada é gravado", async (papel) => {
    const pessoa = pessoas[papel];
    const antes = await fotografar();
    for (const nome of NOMES) {
      const { documento, revisoes } = gravadas[nome];
      for (const { id: revisaoId, numero, estado } of revisoes) {
        const alvo = `${nome}${numero}`;
        const pedido = pedidos[alvo];
        const ve = numerosQueVe(ALCANCES[papel], nome).includes(numero);
        const acoes = doFluxo(pessoa, { documentoId: documento.id, revisaoId, numero, submissaoId: pedido?.id ?? randomUUID() });
        for (const acao of Object.keys(acoes) as (keyof typeof acoes)[]) {
          const semPedido = !pedido && ["cancelar", "aprovar", "devolver"].includes(acao);
          const daEquipe = EQUIPES[papel] === PRANCHAS[nome].disciplina;
          const pode = NEGADOS[acao] === DA_EQUIPE ? daEquipe : papel === "coordenador";
          // Estas seriam aceitas. As que a pessoa pode concluir estão em sigilo-do-pedido.test.ts.
          const aceita = acao === "publicar" ? estado === "COMPARTILHADO" : acao !== "pedir" && pedido?.situacao === "PENDENTE";
          if (ve && pode && aceita) continue;
          const esperado = !ve || semPedido ? INEXISTENTE : pode ? expect.objectContaining({ codigo: "CONFLITO" }) : NEGADOS[acao];
          expect(await recusa(acoes[acao]()), `${acao} ${alvo}`).toEqual(esperado);
        }
      }
    }
    expect(await fotografar()).toEqual(antes);
  });

  it.each(PAPEIS.filter((papel) => papel !== "coordenador"))(
    "%s: a fila e a mesa são inexistentes, e o lote é negado do mesmo jeito para o que existe e o que não existe",
    async (papel) => {
      const contexto = pessoas[papel].em();
      const projetoId = ria.id;
      const antes = await fotografar();
      expect(await recusa(listarFila(contexto, { projetoId }))).toEqual(INEXISTENTE);
      const { revisoes, documento } = gravadas.A;
      for (const revisaoId of [revisoes[3].id, revisoes[2].id, randomUUID(), "x"]) {
        expect(await recusa(prepararDecisao(contexto, { projetoId, revisaoId }))).toEqual(INEXISTENTE);
        const itens = [{ documentoId: documento.id, revisaoId }];
        expect(await recusa(publicarEmLote(contexto, { projetoId, itens }, semRelato))).toEqual(NEGADOS.publicar);
      }
      for (const submissoes of [[pedidos.A3.id], [randomUUID()], ["x"], []]) {
        expect(await recusa(aprovarEmLote(contexto, { projetoId, submissoes }, semRelato))).toEqual(DECIDIR);
        expect(await recusa(devolverEmLote(contexto, { projetoId, submissoes, motivo: "" }, semRelato))).toEqual(DECIDIR);
      }
      expect(await fotografar()).toEqual(antes);
    },
  );
});

describe("acesso à pasta, por papel (C53, C60)", () => {
  it.each(PAPEIS.filter((papel) => papel !== "coordenador"))(
    "%s: a recusa é a mesma para o que vê, o que não vê e o que não existe; nada é gravado",
    async (papel) => {
      const antes = await fotografar();
      const { ARQ, EST } = ria.disciplinas;
      const lugares = [
        { disciplinaId: ARQ, fase: "EXECUTIVO", pastaId: pastas.plantas.id },
        { disciplinaId: ARQ, fase: "EXECUTIVO", pastaId: pastas.vazia.id },
        { disciplinaId: ARQ, fase: "EXECUTIVO", pastaId: randomUUID() },
        { disciplinaId: ARQ, fase: "EXECUTIVO", pastaId: "x" },
        { disciplinaId: ARQ, fase: "ANTEPROJETO", pastaId: null },
        { disciplinaId: ARQ, fase: "OUTRA", pastaId: null },
        { disciplinaId: EST, fase: null, pastaId: null },
        { disciplinaId: ipe.disciplinas.ARQ, fase: null, pastaId: null },
        { disciplinaId: randomUUID(), fase: null, pastaId: null },
      ];
      for (const lugar of lugares) {
        for (const aRemover of [liberacaoId, randomUUID(), "x"]) {
          for (const acao of acessoAPasta(pessoas[papel], lugar, aRemover)) {
            expect(await recusa(acao)).toEqual({ codigo: "NEGADO", mensagem: "Só a coordenação libera o acesso a uma pasta." });
          }
        }
      }
      expect(await fotografar()).toEqual(antes);
    },
  );

  it("a coordenação consulta, libera e remove", async () => {
    const lugar = { disciplinaId: ria.disciplinas.ARQ, fase: "EXECUTIVO", pastaId: pastas.plantas.id };
    const [consultado, liberado, removido] = await Promise.all(acessoAPasta(pessoas.coordenador, lugar, liberacaoId));
    expect(consultado).toMatchObject({ liberacoes: [{ id: liberacaoId, para: { nome: "liberado" } }] });
    expect([liberado, removido]).toEqual([{ liberacaoId: expect.any(String) }, undefined]);
  });
});

describe("quem baixou e quem abriu (C57)", () => {
  it("a coordenação vê os acessos gravados; para os demais, nenhuma resposta muda por causa deles", async () => {
    const { coordenador, ...demais } = Object.fromEntries(PAPEIS.map((papel) => [papel, pessoas[papel]]));
    const { A, C } = gravadas;
    /** A publicada, que todos veem, e o WIP de Plantas. */
    const abertos = [A.arquivos.find(({ revisaoId }) => revisaoId === A.revisoes[1].id)!, C.arquivos.at(-1)!];

    const respostasDe = async (pessoa: Pessoa) => {
      const respostas: unknown[] = [await listar(pessoa)];
      for (const documentoId of [A.documento.id, C.documento.id]) {
        respostas.push(await abrir(pessoa, documentoId).catch(() => null), await historico(pessoa, documentoId).catch(() => null));
      }
      return respostas;
    };
    const antes: Record<string, unknown> = {};
    for (const [papel, pessoa] of Object.entries(demais)) antes[papel] = await respostasDe(pessoa);

    // Pela entrega de verdade, e por quem não aparece em nenhum outro evento.
    const visitante = await cenario.membro(ria, "visitante", "COORDENADOR");
    const depois = new Date(AGORA.getTime() + 60_000);
    for (const { id: arquivoId } of abertos) {
      for (const entregar of [emitirDownload, abrirPrancha]) {
        await entregar({ ...contextoDe(visitante), agora: depois }, { projetoId: ria.id, arquivoId });
      }
    }
    const gravados = await consultar(
      "SELECT tipo, count(*)::int AS total FROM cde.evento WHERE tipo IN ('ARQUIVO_BAIXADO', 'PRANCHA_ABERTA') AND ator_usuario_id = $1 GROUP BY tipo ORDER BY tipo",
      [visitante.usuario.id],
    );
    expect(gravados).toEqual([
      { tipo: "ARQUIVO_BAIXADO", total: 2 },
      { tipo: "PRANCHA_ABERTA", total: 2 },
    ]);

    const acesso = (tipo: string) => ({ tipo, quem: "visitante", quando: depois, rxx: "R00", formato: "PDF", versaoInterna: 2 });
    const daCoordenacao = await historico(coordenador, C.documento.id);
    expect(daCoordenacao.acessos).toEqual({
      total: 2,
      recentes: [acesso("PRANCHA_ABERTA"), acesso("ARQUIVO_BAIXADO")],
    });
    expect((await historico(coordenador, A.documento.id)).acessos).toMatchObject({
      total: 3,
      recentes: [{ tipo: "PRANCHA_ABERTA", quem: "visitante" }, { tipo: "ARQUIVO_BAIXADO", quem: "visitante" }, { quem: "obra" }],
    });
    // Nem para a coordenação eles se misturam aos envios e às mudanças de lugar.
    expect(new Set(daCoordenacao.eventos.map(({ tipo }) => tipo))).toEqual(
      new Set(["ARQUIVO_ENVIADO", "DOCUMENTO_MOVIDO", "APROVACAO_PEDIDA"]),
    );

    for (const [papel, pessoa] of Object.entries(demais)) {
      const agora = await respostasDe(pessoa);
      expect(agora, papel).toEqual(antes[papel]);
      expect(JSON.stringify(agora), papel).not.toMatch(/ARQUIVO_BAIXADO|PRANCHA_ABERTA|visitante|recentes/);
      const { eventos, ...resto } = await historico(pessoa, A.documento.id);
      expect(resto, papel).toEqual({ acessos: null });
      expect(eventos.length, papel).toBeGreaterThan(0);
    }
  });
});

describe("o oculto não muda nenhuma resposta (C51, C57)", () => {
  const SEM_WIP_DE_ARQUITETURA = ["projetista de outra equipe", "obra", "leitor", "leitor com uma liberação"];

  const tudoDe = async (pessoa: Pessoa) => {
    const buscas: Record<string, string>[] = [{}, ...ESTADOS.map((estado) => ({ estado })), { q: "título" }, { fase: "EXECUTIVO" }, { disciplina: ria.disciplinas.ARQ }];
    const listas = [];
    for (const parametros of buscas) listas.push(await listar(pessoa, parametros));
    const abertos = [];
    for (const nome of NOMES) {
      const { id } = gravadas[nome].documento;
      abertos.push(await recusa(abrir(pessoa, id)), await recusa(historico(pessoa, id)));
      abertos.push(await abrir(pessoa, id).catch(() => null), await historico(pessoa, id).catch(() => null));
    }
    return { listas, abertos };
  };

  it("WIP, documento, fase, subpasta e acessos novos, todos fora do alcance, deixam tudo exatamente igual", async () => {
    const antes: Record<string, unknown> = {};
    for (const papel of SEM_WIP_DE_ARQUITETURA) antes[papel] = await tudoDe(pessoas[papel]);
    const daCoordenacao = await tudoDe(pessoas.coordenador);

    const secreta = novaPasta(
      { projetoId: ria.id, disciplinaId: ria.disciplinas.ARQ, fase: "EXECUTIVO", maeId: null, nome: "Secreta" },
      Object.values(pastas),
      AGORA,
    );
    await unitOfWork.run(({ documentos }) => documentos.salvarPasta(secreta));
    const comum = { projetoId: ria.id, disciplinaId: ria.disciplinas.ARQ, autorId: ana.usuario.id };
    const wip = [{ estado: "WIP" as const, titulo: "Título novo", versoes: [["PDF"], ["PDF"]] as Formato[][] }];
    for (const novo of [
      { ...comum, chavePrancha: "ARQ-F001", fase: "PRE_EXECUTIVO" as const, revisoes: wip },
      { ...comum, chavePrancha: "ARQ-F009", pastaId: secreta.id, revisoes: wip },
    ]) {
      await registrarEnvios(await gravarDocumento(unitOfWork, novo), ana.usuario.id);
    }
    // Outra versão do WIP que já existia, com outro título e outro código.
    const { documento, revisoes } = gravadas.B;
    const mudada = { ...revisoes[1], versaoAtual: 2, titulo: "Título mudado", codigo: "RIA-MUDADO" };
    const arquivo = {
      ...gravadas.B.arquivos[1],
      id: randomUUID(),
      versaoInterna: 2,
      chaveStorage: "projetos/novo",
    };
    await unitOfWork.run(async ({ documentos, eventos }) => {
      await documentos.salvarRevisao(documento, mudada);
      await documentos.acrescentarArquivo(documento, arquivo);
      const por = { usuarioId: ana.usuario.id, agora: AGORA };
      await eventos.registrar([
        arquivoEnviado({ documento, revisao: mudada, arquivo }, por),
        arquivoBaixado({ documento, revisao: revisoes[0], arquivo: gravadas.B.arquivos[0] }, por),
      ]);
    });

    for (const papel of SEM_WIP_DE_ARQUITETURA) expect(await tudoDe(pessoas[papel]), papel).toEqual(antes[papel]);
    expect(await tudoDe(pessoas.coordenador)).not.toEqual(daCoordenacao);
  });

  it("uma fase com documento oculto é igual a uma sem documento", async () => {
    const faseDe = async (papel: string, valor: Fase) =>
      (await abrir(pessoas[papel], gravadas.A.documento.id)).fases.find(({ fase }) => fase.valor === valor)!;
    for (const papel of SEM_WIP_DE_ARQUITETURA) {
      const [comOculto, semNada] = [await faseDe(papel, "ANTEPROJETO"), await faseDe(papel, "PRE_EXECUTIVO")];
      expect({ ...comOculto, fase: null }, papel).toEqual({ ...semNada, fase: null });
      expect(comOculto.documento, papel).toBeNull();
    }
    expect((await faseDe("coordenador", "ANTEPROJETO")).documento).not.toBeNull();
  });
});
