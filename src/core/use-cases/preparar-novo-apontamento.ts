import { pavimentosSugeridos } from "@/core/domain/apontamento";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import { descreverFase, type DescricaoDaFase } from "@/core/domain/fase";
import { descreverPapel, type DescricaoDoPapel } from "@/core/domain/membro";
import { codigoDaRevisao } from "@/core/domain/padrao-nomenclatura";
import {
  allowedActionsDosApontamentos,
  podeCriarApontamento,
  vinculoAtivo,
  type AcaoDosApontamentos,
  type AllowedActions,
} from "@/core/domain/policies";
import { acessarApontamentos, montarEscopoDeDocumentos } from "./acessar-apontamentos";
import type { Contexto } from "./contexto";

export interface DisciplinaParaApontamento {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
  readonly equipeId: string | null;
  readonly equipeNome: string | null;
  /** Verdadeiro se o ator pode criar apontamento em revisão `WIP` desta disciplina (equipe da disciplina ou coordenação). */
  readonly podeCriarEmWip: boolean;
}

export interface ResponsavelElegivel {
  readonly usuarioId: string;
  readonly nome: string;
  readonly papel: DescricaoDoPapel;
  readonly equipeId: string | null;
  readonly equipeNome: string | null;
}

export interface DocumentoParaApontamento {
  readonly documentoId: string;
  readonly disciplinaId: string;
  readonly fase: DescricaoDaFase;
  readonly codigo: string;
  readonly titulo: string;
  /** Revisões elegíveis para vínculo como prancha principal (não `ARQUIVADO` e respeitando regra de `WIP`). */
  readonly revisoesParaPrancha: readonly {
    readonly revisaoId: string;
    readonly numero: number;
    readonly rxx: string;
    readonly estado: EstadoDaRevisao;
  }[];
  /** Verdadeiro se possui ao menos uma revisão `COMPARTILHADO` ou `PUBLICADO` visível ao ator. */
  readonly podeSerRelacionado: boolean;
}

export interface NovoApontamentoPreparado {
  readonly disciplinas: readonly DisciplinaParaApontamento[];
  readonly equipes: readonly { readonly id: string; readonly nome: string }[];
  readonly responsaveisElegiveis: readonly ResponsavelElegivel[];
  /** Lista padrão somada aos pavimentos já usados dentro do escopo do leitor. */
  readonly pavimentos: readonly string[];
  readonly documentos: readonly DocumentoParaApontamento[];
  /** Equipe do ator quando projetista; nula para coordenação. */
  readonly equipeDoAtorId: string | null;
  readonly allowedActions: AllowedActions<AcaoDosApontamentos>;
}

const LIMITE_DOCUMENTOS_SELETOR = 500;

/** Carrega opções de disciplinas, equipes, responsáveis, pavimentos (no escopo) e documentos elegíveis. */
export const prepararNovoApontamento = (
  contexto: Contexto,
  dados: { readonly projetoId: string },
): Promise<NovoApontamentoPreparado> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos, documentos, apontamentos } = repositorios;
    const { projeto, acesso, escopo, disciplinas } = await acessarApontamentos(
      repositorios,
      contexto,
      dados.projetoId,
    );

    const [equipes, membros, usados, escopoDoc] = await Promise.all([
      projetos.equipes(projeto.id),
      projetos.membrosAtivos(projeto.id),
      apontamentos.pavimentosUsados(escopo),
      montarEscopoDeDocumentos(repositorios, contexto, acesso, disciplinas),
    ]);

    const equipePorId = new Map(equipes.map((equipe) => [equipe.id, equipe]));
    const disciplinaPorId = new Map(disciplinas.map((disciplina) => [disciplina.id, disciplina]));

    const listaDocumentos = await documentos.listar(
      escopoDoc,
      {},
      { ordem: "CODIGO", sentido: "CRESCENTE", pagina: 1, porPagina: LIMITE_DOCUMENTOS_SELETOR },
    );

    const documentosElegiveis: DocumentoParaApontamento[] = [];
    for (const linha of listaDocumentos.linhas) {
      const aberto = await documentos.abrir(escopoDoc, linha.documento.id);
      if (!aberto) continue;
      const disciplina = disciplinaPorId.get(aberto.documento.disciplinaId);
      if (!disciplina) continue;
      const revisoesParaPrancha = aberto.revisoes
        .filter((revisao) => revisao.estado !== "ARQUIVADO" && podeCriarApontamento(acesso, disciplina, revisao.estado))
        .map((revisao) => ({
          revisaoId: revisao.id,
          numero: revisao.numero,
          rxx: codigoDaRevisao(revisao.numero),
          estado: revisao.estado,
        }));
      const podeSerRelacionado = aberto.revisoes.some(
        ({ estado }) => estado === "COMPARTILHADO" || estado === "PUBLICADO",
      );
      if (revisoesParaPrancha.length === 0 && !podeSerRelacionado) continue;
      documentosElegiveis.push({
        documentoId: aberto.documento.id,
        disciplinaId: aberto.documento.disciplinaId,
        fase: descreverFase(aberto.documento.fase),
        codigo: linha.exibida.codigo,
        titulo: linha.exibida.titulo,
        revisoesParaPrancha,
        podeSerRelacionado,
      });
    }

    const membroAtor = vinculoAtivo(acesso)!;

    return {
      disciplinas: disciplinas.map((disciplina) => ({
        id: disciplina.id,
        codigo: disciplina.codigo,
        nome: disciplina.nome,
        equipeId: disciplina.equipeId,
        equipeNome: disciplina.equipeId ? (equipePorId.get(disciplina.equipeId)?.nome ?? null) : null,
        podeCriarEmWip: podeCriarApontamento(acesso, disciplina, "WIP"),
      })),
      equipes: equipes.map(({ id, nome }) => ({ id, nome })),
      responsaveisElegiveis: membros
        .filter(({ membro }) => membro.papel === "COORDENADOR" || membro.papel === "PROJETISTA")
        .map(({ membro, pessoa }) => ({
          usuarioId: membro.usuarioId,
          nome: pessoa.nome,
          papel: descreverPapel(membro.papel),
          equipeId: membro.papel === "PROJETISTA" ? membro.equipeId : null,
          equipeNome: membro.papel === "PROJETISTA" ? (equipePorId.get(membro.equipeId)?.nome ?? null) : null,
        })),
      pavimentos: pavimentosSugeridos(usados),
      documentos: documentosElegiveis,
      equipeDoAtorId: membroAtor.papel === "PROJETISTA" ? membroAtor.equipeId : null,
      allowedActions: allowedActionsDosApontamentos(acesso),
    };
  });
