import {
  descreverEventoDeAuditoria,
  desdeDoPeriodo,
  idsParaAuditoria,
  lerGrupoDaUrl,
  lerPeriodoDaUrl,
  tiposDoGrupo,
  type EventoDescritoNaAuditoria,
  type GrupoDaAuditoria,
  type PeriodoDaAuditoria,
} from "@/core/domain/auditoria";
import { exigirVerAuditoria } from "@/core/domain/policies";
import type { PessoaDaAuditoria } from "@/core/ports/evento-repository";
import { acessarProjeto, type Contexto } from "./contexto";
import { leitorDe, lerNumeroDaPagina, type ParametrosDaUrl } from "./parametros-da-url";

export const REGISTROS_POR_PAGINA = 50;

export interface RegistroDeAuditoria extends EventoDescritoNaAuditoria {
  readonly id: number;
  readonly quando: Date;
  readonly quem: string;
}

export interface AuditoriaConsultada {
  /** Todas as pessoas que já participaram ou agiram no projeto, inclusive quem saiu. */
  readonly pessoas: readonly PessoaDaAuditoria[];
  /** A do filtro. Nula: todas. */
  readonly pessoaId: string | null;
  /** O do filtro. Nulo: todos os grupos. */
  readonly grupo: GrupoDaAuditoria | null;
  readonly periodo: PeriodoDaAuditoria;
  readonly total: number;
  readonly pagina: number;
  readonly porPagina: number;
  /** Do mais novo ao mais antigo, desempatado por `id` decrescente. */
  readonly registros: readonly RegistroDeAuditoria[];
}

/**
 * A tela Auditoria. Só a coordenação do projeto acessa; para os demais, inclusive administrador geral não membro,
 * responde `NAO_ENCONTRADO`. Lê da URL `pessoa`, `grupo`, `periodo` (`7`, `30`, `90` ou `tudo`, começando em `30`) e
 * `pagina`.
 */
export const consultarAuditoria = (
  contexto: Contexto,
  dados: { readonly projetoId: string; readonly parametros?: ParametrosDaUrl },
): Promise<AuditoriaConsultada> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { eventos } = repositorios;
    const { projeto, acesso } = await acessarProjeto(repositorios, contexto, dados.projetoId);
    exigirVerAuditoria(acesso);

    const ler = leitorDe(dados.parametros ?? {});
    const pessoas = await eventos.pessoasDoProjeto(projeto.id);
    const pessoaId = pessoas.find(({ id }) => id === ler("pessoa"))?.id ?? null;
    const grupo = lerGrupoDaUrl(ler("grupo"));
    const periodo = lerPeriodoDaUrl(ler("periodo"));
    const pagina = lerNumeroDaPagina(ler);
    const desde = desdeDoPeriodo(contexto.agora, periodo);

    const { total, eventos: lidos } = await eventos.consultarAuditoria({
      projetoId: projeto.id,
      ...(pessoaId && { atorUsuarioId: pessoaId }),
      ...(grupo && { tipos: tiposDoGrupo(grupo) }),
      ...(desde && { desde }),
      pagina,
      porPagina: REGISTROS_POR_PAGINA,
    });
    const nomes = await eventos.nomesDaAuditoria(projeto.id, idsParaAuditoria(lidos));
    return {
      pessoas,
      pessoaId,
      grupo,
      periodo,
      total,
      pagina,
      porPagina: REGISTROS_POR_PAGINA,
      registros: lidos.map((evento) => ({
        id: evento.id,
        quando: evento.ocorridoEm,
        quem: evento.autor,
        ...descreverEventoDeAuditoria(evento, nomes),
      })),
    };
  });
