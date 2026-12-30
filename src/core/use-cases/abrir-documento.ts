import type { Disciplina } from "@/core/domain/disciplina";
import {
  arquivosDaVersao,
  revisaoExibida,
  vigenciaDaRevisao,
  type Arquivo,
  type EstadoDaRevisao,
  type Revisao,
  type Vigencia,
} from "@/core/domain/documento";
import { naoEncontrado } from "@/core/domain/erros";
import { descreverFase, FASES, type DescricaoDaFase } from "@/core/domain/fase";
import { codigoDaRevisao } from "@/core/domain/padrao-nomenclatura";
import {
  allowedActionsDoDocumento,
  podeVerVersoesInternas,
  type AcaoDoDocumento,
  type AllowedActions,
} from "@/core/domain/policies";
import { estadosAlcancados } from "@/core/domain/visibilidade";
import type { DocumentoVisivel, RevisaoComVersoes } from "@/core/ports/documento-repository";
import { acessarDocumentos, type DocumentosAcessados } from "./acessar-documentos";
import type { Contexto } from "./contexto";

export type ArquivoExibido = Pick<Arquivo, "id" | "formato" | "tamanho" | "nomeOriginal" | "criadoEm">;

export interface VersaoInterna {
  readonly numero: number;
  readonly atual: boolean;
  /** Também os formatos herdados das anteriores. */
  readonly arquivos: readonly ArquivoExibido[];
}

export interface RevisaoAberta extends Pick<Revisao, "id" | "numero" | "estado" | "codigo" | "titulo" | "criadaEm"> {
  /** Como `R02`. */
  readonly rxx: string;
  readonly vigencia: Vigencia | null;
  /** Os da versão atual, na ordem do catálogo. */
  readonly arquivos: readonly ArquivoExibido[];
  /** Da mais nova à mais antiga. Nulas para quem não pode saber que existem. */
  readonly versoesInternas: readonly VersaoInterna[] | null;
}

export interface FaseDaPrancha {
  readonly fase: DescricaoDaFase;
  /** A do documento aberto. */
  readonly atual: boolean;
  readonly previstaNaDisciplina: boolean;
  readonly obraRecebe: boolean;
  /** Nulo tanto sem documento quanto com um que a pessoa não vê. */
  readonly documento: {
    readonly documentoId: string;
    /** Da mais nova à mais antiga. */
    readonly revisoes: readonly (Pick<Revisao, "numero" | "estado"> & { readonly rxx: string })[];
  } | null;
}

export interface DocumentoDaPessoa {
  readonly documentoId: string;
  readonly disciplina: Pick<Disciplina, "id" | "codigo" | "nome">;
  readonly fase: DescricaoDaFase;
  /** A da disciplina. Nula se ela está sem equipe. */
  readonly equipe: string | null;
  readonly pastaId: string | null;
  /** Os que a pessoa pode ver no projeto, estejam ou não neste documento. */
  readonly estados: readonly EstadoDaRevisao[];
  /** Só as que a pessoa vê, da mais nova à mais antiga. */
  readonly revisoes: readonly RevisaoAberta[];
  /** `numero` da que abre se a pessoa não escolheu outra. */
  readonly numeroExibido: number;
  /** Todas as do sistema, em ordem. */
  readonly fases: readonly FaseDaPrancha[];
  readonly allowedActions: AllowedActions<AcaoDoDocumento>;
}

const mostrarArquivo = ({ id, formato, tamanho, nomeOriginal, criadoEm }: ArquivoExibido): ArquivoExibido => ({
  id,
  formato,
  tamanho,
  nomeOriginal,
  criadoEm,
});

const mostrarVersoes = ({ revisao: { versaoAtual }, arquivos }: RevisaoComVersoes): VersaoInterna[] =>
  Array.from({ length: versaoAtual }, (_, indice) => versaoAtual - indice).map((numero) => ({
    numero,
    atual: numero === versaoAtual,
    arquivos: arquivosDaVersao(arquivos, numero).map(mostrarArquivo),
  }));

const mostrarFases = (
  { estrutura }: DocumentosAcessados,
  { fase: atual, disciplinaId }: DocumentoVisivel["documento"],
  visiveis: readonly DocumentoVisivel[],
): FaseDaPrancha[] =>
  FASES.map((fase) => {
    const visivel = visiveis.find(({ documento }) => documento.fase === fase);
    return {
      fase: descreverFase(fase),
      atual: fase === atual,
      previstaNaDisciplina: estrutura.fasesPorDisciplina[disciplinaId]?.includes(fase) ?? false,
      obraRecebe: estrutura.fasesDaObra.includes(fase),
      documento: visivel
        ? {
            documentoId: visivel.documento.id,
            revisoes: visivel.revisoes.map(({ numero, estado }) => ({ numero, estado, rxx: codigoDaRevisao(numero) })),
          }
        : null,
    };
  });

/** Serve à página do documento, ao inspetor e a Fases e estados. Só lê: abrir a prancha é de `abrirPrancha`. */
export const abrirDocumento = (
  contexto: Contexto,
  dados: { projetoId: string; documentoId: string },
): Promise<DocumentoDaPessoa> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { documentos, projetos } = repositorios;
    const acessado = await acessarDocumentos(repositorios, contexto, dados.projetoId);
    const { projeto, acesso, escopo, disciplinas } = acessado;
    const aberto = await documentos.abrir(escopo, dados.documentoId);
    if (!aberto) throw naoEncontrado();

    const { documento, revisoes } = aberto;
    const disciplina = disciplinas.find(({ id }) => id === documento.disciplinaId)!;
    const comVersoes = podeVerVersoesInternas(acesso, disciplina)
      ? await documentos.versoesInternas(escopo, documento.id)
      : null;
    const equipes = await projetos.equipes(projeto.id);
    return {
      documentoId: documento.id,
      disciplina: { id: disciplina.id, codigo: disciplina.codigo, nome: disciplina.nome },
      fase: descreverFase(documento.fase),
      equipe: equipes.find(({ id }) => id === disciplina.equipeId)?.nome ?? null,
      pastaId: documento.pastaId,
      estados: estadosAlcancados(escopo),
      revisoes: revisoes.map((revisao) => {
        const versoes = comVersoes?.find((lida) => lida.revisao.id === revisao.id);
        return {
          id: revisao.id,
          numero: revisao.numero,
          rxx: codigoDaRevisao(revisao.numero),
          estado: revisao.estado,
          codigo: revisao.codigo,
          titulo: revisao.titulo,
          criadaEm: revisao.criadaEm,
          vigencia: vigenciaDaRevisao(revisao, revisoes),
          arquivos: revisao.arquivos.map(mostrarArquivo),
          versoesInternas: versoes ? mostrarVersoes(versoes) : null,
        };
      }),
      // Só com arquivadas visíveis, nenhuma representa o documento na lista, mas ele ainda pode ser aberto.
      numeroExibido: (revisaoExibida(revisoes) ?? revisoes[0]).numero,
      fases: mostrarFases(acessado, documento, await documentos.fasesDaPrancha(escopo, documento.chavePrancha)),
      allowedActions: allowedActionsDoDocumento(acesso, disciplina),
    };
  });
