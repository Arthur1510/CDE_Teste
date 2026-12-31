import { createHash, randomUUID } from "node:crypto";
import type { Arquivo, Documento, EstadoDaRevisao, Revisao } from "@/core/domain/documento";
import type { Fase } from "@/core/domain/fase";
import type { Formato } from "@/core/domain/formato";
import { codigoDaRevisao } from "@/core/domain/padrao-nomenclatura";
import { escopoDeVisibilidade, type EscopoDeVisibilidade } from "@/core/domain/visibilidade";
import type { IUnitOfWork } from "@/core/ports/unit-of-work";
import { AGORA, type Pessoa } from "../../apoio/cenario";

/** O escopo que os casos de uso montarão, com tudo lido do banco. */
export const lerEscopo = (
  unitOfWork: IUnitOfWork,
  projetoId: string,
  { usuario }: Pessoa,
  { agora = AGORA, comLiberacoes = true } = {},
): Promise<EscopoDeVisibilidade> =>
  unitOfWork.run(async ({ projetos, documentos }) => {
    const membro = await projetos.membroAtivo(projetoId, usuario.id);
    if (!membro) throw new Error(`${usuario.nome} não é membro do projeto.`);
    const dados = {
      disciplinasDoProjeto: await projetos.disciplinas(projetoId),
      fasesDaObra: (await projetos.estrutura(projetoId)).fasesDaObra,
      liberacoes: comLiberacoes ? await projetos.liberacoes(projetoId) : [],
      pastas: await documentos.semEscopo.pastas(projetoId),
    };
    return escopoDeVisibilidade(membro, dados, agora);
  });

const SO_PDF: readonly (readonly Formato[])[] = [["PDF"]];

export interface RevisaoAGravar {
  readonly estado: EstadoDaRevisao;
  readonly titulo?: string;
  readonly codigo?: string;
  readonly criadaEm?: Date;
  /** Sem informar, só a que está em `WIP` nunca saiu dele. */
  readonly compartilhadaEm?: Date | null;
  /** O mesmo em todos os arquivos. */
  readonly oQueMudou?: string;
  /** Os formatos que cada versão interna recebeu. */
  readonly versoes?: readonly (readonly Formato[])[];
}

export interface DocumentoAGravar {
  readonly projetoId: string;
  readonly disciplinaId: string;
  readonly fase?: Fase;
  readonly chavePrancha: string;
  readonly pastaId?: string | null;
  readonly autorId: string;
  /** A posição é o número: a primeira é a R00. */
  readonly revisoes: readonly RevisaoAGravar[];
}

export interface DocumentoGravado {
  readonly documento: Documento;
  readonly revisoes: readonly Revisao[];
  readonly arquivos: readonly Arquivo[];
}

export const gravarDocumento = (unitOfWork: IUnitOfWork, dados: DocumentoAGravar): Promise<DocumentoGravado> =>
  unitOfWork.run(async ({ documentos }) => {
    const { projetoId, disciplinaId, fase = "EXECUTIVO", chavePrancha, pastaId = null, autorId } = dados;
    const documento = await documentos.criarOuBloquear({
      id: randomUUID(),
      projetoId,
      disciplinaId,
      fase,
      chavePrancha,
      pastaId,
      criadoEm: AGORA,
    });
    const revisoes: Revisao[] = [];
    const arquivos: Arquivo[] = [];
    for (const [numero, { versoes = SO_PDF, ...dada }] of dados.revisoes.entries()) {
      const informada = { compartilhadaEm: dada.estado === "WIP" ? null : AGORA, ...dada };
      const revisao: Revisao = {
        id: randomUUID(),
        documentoId: documento.id,
        numero,
        estado: informada.estado,
        versaoAtual: versoes.length,
        versaoDoPadrao: 1,
        codigo: informada.codigo ?? chavePrancha,
        descricao: null,
        titulo: informada.titulo ?? `Planta ${chavePrancha}`,
        criadaEm: informada.criadaEm ?? AGORA,
        compartilhadaEm: informada.compartilhadaEm,
        publicadaEm: informada.estado === "PUBLICADO" ? AGORA : null,
        publicadaPor: informada.estado === "PUBLICADO" ? autorId : null,
        ressalvas: null,
      };
      await documentos.salvarRevisao(documento, revisao);
      revisoes.push(revisao);
      for (const [indice, formatos] of versoes.entries()) {
        for (const formato of formatos) {
          const id = randomUUID();
          const arquivo: Arquivo = {
            id,
            revisaoId: revisao.id,
            versaoInterna: indice + 1,
            formato,
            tamanho: 1024,
            sha256: createHash("sha256").update(id).digest("hex"),
            nomeOriginal: `${revisao.codigo}-${codigoDaRevisao(numero)}.${formato.toLowerCase()}`,
            chaveStorage: `projetos/${projetoId}/${id}`,
            autorId,
            criadoEm: AGORA,
            oQueMudou: informada.oQueMudou ?? null,
          };
          await documentos.acrescentarArquivo(documento, arquivo);
          arquivos.push(arquivo);
        }
      }
    }
    return { documento, revisoes, arquivos };
  });
