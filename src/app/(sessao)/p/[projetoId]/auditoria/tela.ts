import { formatarDataHora } from "@/components/lib/data-hora";
import { semInverterDirecao } from "@/components/lib/texto-exibido";
import {
  descreverGrupo,
  descreverPeriodo,
  OPCOES_DE_GRUPO,
  OPCOES_DE_PERIODO,
  PERIODO_PADRAO_DA_AUDITORIA,
} from "@/core/domain/auditoria";
import type { AuditoriaConsultada, RegistroDeAuditoria } from "@/core/use-cases/consultar-auditoria";
import type { OpcaoDaLista } from "../documentos/tela";
import { enderecoDaAuditoria } from "./endereco";

export interface RegistroNaTela {
  readonly id: number;
  readonly quando: string;
  readonly quem: string;
  readonly acao: string;
  readonly alvo: string;
  readonly alvoEmCodigo?: boolean;
  readonly detalhe?: { readonly rotulo: string; readonly texto: string };
  readonly conteudoProprio?: boolean;
}

export interface FiltroDaAuditoria {
  readonly emVigor: string;
  readonly opcoes: readonly OpcaoDaLista[];
}

export type VazioDaAuditoria =
  | { readonly motivo: "NADA" }
  | { readonly motivo: "PERIODO"; readonly periodo: string; readonly verTudo: string }
  | { readonly motivo: "FILTRO"; readonly limpar: string }
  | { readonly motivo: "PAGINA"; readonly primeira: string };

export interface TelaDeAuditoria {
  readonly filtros: {
    readonly pessoa: FiltroDaAuditoria;
    readonly grupo: FiltroDaAuditoria;
    readonly periodo: FiltroDaAuditoria;
    /** Preenchido quando algum filtro difere do estado inicial. */
    readonly limpar: string | null;
  };
  readonly registros: readonly RegistroNaTela[];
  readonly vazio: VazioDaAuditoria | null;
  readonly paginas: { readonly resumo: string; readonly anterior: string | null; readonly proxima: string | null };
}

const TODAS_AS_PESSOAS = "Todas as pessoas";
const TODAS_AS_ACOES = "Todas as ações";

const mostrarRegistro = ({
  id,
  quando,
  quem,
  acao,
  alvo,
  alvoEmCodigo,
  detalhe,
  conteudoProprio,
}: RegistroDeAuditoria): RegistroNaTela => ({
  id,
  quando: formatarDataHora(quando),
  quem: semInverterDirecao(quem),
  acao,
  alvo: semInverterDirecao(alvo),
  ...(alvoEmCodigo && { alvoEmCodigo }),
  ...(detalhe && { detalhe: { rotulo: detalhe.rotulo, texto: semInverterDirecao(detalhe.texto) } }),
  ...(conteudoProprio && { conteudoProprio }),
});

export function montarTela({
  projetoId,
  auditoria: { pessoas, pessoaId, grupo, periodo, total, pagina, porPagina, registros },
}: {
  readonly projetoId: string;
  readonly auditoria: AuditoriaConsultada;
}): TelaDeAuditoria {
  const atual = { pessoaId, grupo, periodo };
  const enderecoDe = (mudancas: Parameters<typeof enderecoDaAuditoria>[1]) =>
    enderecoDaAuditoria(projetoId, { ...atual, pagina, ...mudancas });
  const limpar = enderecoDaAuditoria(projetoId);
  const pessoa = pessoas.find(({ id }) => id === pessoaId);
  const periodoDescrito = descreverPeriodo(periodo);
  const antes = (pagina - 1) * porPagina;
  const paginaExiste = pagina === 1 || antes < total;

  const temFiltroDeConteudo = pessoaId !== null || grupo !== null;
  const temAlgumFiltro = temFiltroDeConteudo || periodo !== PERIODO_PADRAO_DA_AUDITORIA;

  let vazio: VazioDaAuditoria | null = null;
  if (registros.length === 0) {
    if (!paginaExiste) vazio = { motivo: "PAGINA", primeira: enderecoDe({ pagina: 1 }) };
    else if (temFiltroDeConteudo) vazio = { motivo: "FILTRO", limpar };
    else if (periodo !== "TUDO") {
      vazio = { motivo: "PERIODO", periodo: periodoDescrito.nome, verTudo: enderecoDe({ periodo: "TUDO", pagina: 1 }) };
    } else vazio = { motivo: "NADA" };
  }

  return {
    filtros: {
      pessoa: {
        emVigor: pessoa ? semInverterDirecao(pessoa.nome) : TODAS_AS_PESSOAS,
        opcoes: [null, ...pessoas].map((opcao) => ({
          nome: opcao ? semInverterDirecao(opcao.nome) : TODAS_AS_PESSOAS,
          endereco: enderecoDe({ pessoaId: opcao?.id ?? null, pagina: 1 }),
          atual: (opcao?.id ?? null) === pessoaId,
        })),
      },
      grupo: {
        emVigor: grupo ? descreverGrupo(grupo).nome : TODAS_AS_ACOES,
        opcoes: [null, ...OPCOES_DE_GRUPO].map((opcao) => ({
          nome: opcao ? opcao.nome : TODAS_AS_ACOES,
          endereco: enderecoDe({ grupo: opcao?.valor ?? null, pagina: 1 }),
          atual: (opcao?.valor ?? null) === grupo,
        })),
      },
      periodo: {
        emVigor: periodoDescrito.nome,
        opcoes: OPCOES_DE_PERIODO.map((opcao) => ({
          nome: opcao.nome,
          endereco: enderecoDe({ periodo: opcao.valor, pagina: 1 }),
          atual: opcao.valor === periodo,
        })),
      },
      limpar: temAlgumFiltro ? limpar : null,
    },
    registros: registros.map(mostrarRegistro),
    vazio,
    paginas: {
      resumo:
        registros.length > 0 && total > porPagina
          ? `${antes + 1} a ${antes + registros.length} de ${total} registros`
          : `${total} ${total === 1 ? "registro" : "registros"}`,
      anterior: pagina > 1 && paginaExiste ? enderecoDe({ pagina: pagina - 1 }) : null,
      proxima: antes + porPagina < total ? enderecoDe({ pagina: pagina + 1 }) : null,
    },
  };
}
