import {
  descreverQuemVe,
  type ApontamentoDetalheNaUi,
  type ApontamentoResumoNaUi,
  type DisciplinaNaUi,
  type EquipeSimples,
  type OpcoesParaApontamentoNaUi,
  type ResponsavelNaUi,
} from "@/components/domain/apontamento-tipos";
import { formatarDataHora, formatarDia } from "@/components/lib/data-hora";
import { semInverterDirecao } from "@/components/lib/texto-exibido";
import { descreverPrioridadeDoApontamento } from "@/core/domain/apontamento";
import type { AcaoDosApontamentos, AllowedActions } from "@/core/domain/policies";
import type { ApontamentoAberto } from "@/core/use-cases/abrir-apontamento";
import type { ItemDaListaDeApontamentos, ListaDeApontamentos } from "@/core/use-cases/listar-apontamentos";
import type { NovoApontamentoPreparado } from "@/core/use-cases/preparar-novo-apontamento";
import { enderecoDoDocumento } from "../documentos/endereco";
import {
  enderecoDosApontamentos,
  temFiltrosAtivos,
  type EstadoLidoDosApontamentos,
} from "./endereco";

export type VazioDosApontamentos =
  | { readonly motivo: "NADA" }
  | { readonly motivo: "FILTRO"; readonly limpar: string }
  | { readonly motivo: "PAGINA"; readonly primeira: string };

export interface TelaDeApontamentos {
  readonly projetoId: string;
  readonly estado: EstadoLidoDosApontamentos;
  readonly temFiltros: boolean;
  readonly total: number;
  readonly itens: readonly ApontamentoResumoNaUi[];
  readonly disciplinas: readonly DisciplinaNaUi[];
  readonly equipes: readonly EquipeSimples[];
  readonly responsaveis: readonly ResponsavelNaUi[];
  readonly vazio: VazioDosApontamentos | null;
  readonly paginas: {
    readonly resumo: string;
    readonly anterior: string | null;
    readonly proxima: string | null;
  };
  readonly apontamentoId: string | null;
  /** Nulo se nenhum selecionado ou se o da URL não está no escopo / não existe. */
  readonly detalhe: ApontamentoDetalheNaUi | null;
  readonly semSelecao: string;
  readonly limparFiltros: string;
  readonly allowedActions: AllowedActions<AcaoDosApontamentos>;
}

function enderecoNaPrancha(projetoId: string, documentoId: string, rxx: string, apontamentoId: string): string {
  const base = enderecoDoDocumento(projetoId, documentoId, { rxx });
  const separador = base.includes("?") ? "&" : "?";
  return `${base}${separador}aba=apontamentos&apontamento=${encodeURIComponent(apontamentoId)}`;
}

export function montarItemDeApontamento(
  projetoId: string,
  item: ItemDaListaDeApontamentos,
  endereco: string,
): ApontamentoResumoNaUi {
  const disciplina: DisciplinaNaUi = {
    id: item.disciplina.id,
    codigo: item.disciplina.codigo,
    nome: semInverterDirecao(item.disciplina.nome),
    equipeId: item.disciplina.equipeId,
    equipeNome: item.disciplina.equipeNome ? semInverterDirecao(item.disciplina.equipeNome) : null,
  };
  const equipesVisiveis = item.equipesVisiveis.map(({ id, nome }) => ({ id, nome: semInverterDirecao(nome) }));
  return {
    id: item.id,
    disciplina,
    prancha: item.prancha
      ? {
          documentoId: item.prancha.documentoId,
          revisaoId: item.prancha.revisaoId,
          codigo: semInverterDirecao(item.prancha.codigo),
          titulo: semInverterDirecao(item.prancha.titulo),
          rxx: item.prancha.rxx,
          estadoDaRevisao: item.prancha.estadoDaRevisao,
          endereco: enderecoNaPrancha(projetoId, item.prancha.documentoId, item.prancha.rxx, item.id),
        }
      : null,
    visibilidade: item.visibilidade,
    equipesVisiveis,
    quemVeResumo: descreverQuemVe(item.visibilidade, disciplina.equipeNome, equipesVisiveis),
    titulo: semInverterDirecao(item.titulo),
    descricao: item.descricao ? semInverterDirecao(item.descricao) : null,
    pavimento: semInverterDirecao(item.pavimento),
    local: item.local ? semInverterDirecao(item.local) : null,
    prioridade: item.prioridade,
    prioridadeNome: descreverPrioridadeDoApontamento(item.prioridade).nome,
    status: item.status,
    prazo: item.prazo,
    prazoFormatado: formatarDia(item.prazo),
    estaEmAberto: item.estaEmAberto,
    estaVencido: item.estaVencido,
    responsavel: { id: item.responsavel.id, nome: semInverterDirecao(item.responsavel.nome) },
    autor: { id: item.autor.id, nome: semInverterDirecao(item.autor.nome) },
    documentoRelacionado: item.documentoRelacionado
      ? {
          documentoId: item.documentoRelacionado.documentoId,
          codigo: semInverterDirecao(item.documentoRelacionado.codigo),
          titulo: semInverterDirecao(item.documentoRelacionado.titulo),
          endereco: enderecoDoDocumento(projetoId, item.documentoRelacionado.documentoId),
        }
      : null,
    temPosicaoVisivel: item.temPosicaoVisivel,
    totalComentarios: item.totalComentarios,
    totalImagens: item.totalImagens,
    miniaturaUrl: item.miniaturaUrl ?? null,
    criadoEmTexto: formatarDataHora(item.criadoEm),
    endereco,
    allowedActions: item.allowedActions,
  };
}

export function montarDetalheDeApontamento(projetoId: string, aberto: ApontamentoAberto): ApontamentoDetalheNaUi {
  const disciplina: DisciplinaNaUi = {
    id: aberto.disciplina.id,
    codigo: aberto.disciplina.codigo,
    nome: semInverterDirecao(aberto.disciplina.nome),
    equipeId: aberto.disciplina.equipeId,
    equipeNome: aberto.disciplina.equipeNome ? semInverterDirecao(aberto.disciplina.equipeNome) : null,
  };
  const equipesVisiveis = aberto.equipesVisiveis.map(({ id, nome }) => ({ id, nome: semInverterDirecao(nome) }));
  return {
    id: aberto.id,
    projetoId: aberto.projetoId,
    disciplina,
    prancha: aberto.prancha
      ? {
          documentoId: aberto.prancha.documentoId,
          revisaoId: aberto.prancha.revisaoId,
          codigo: semInverterDirecao(aberto.prancha.codigo),
          titulo: semInverterDirecao(aberto.prancha.titulo),
          rxx: aberto.prancha.rxx,
          estadoDaRevisao: aberto.prancha.estadoDaRevisao,
          endereco: enderecoNaPrancha(projetoId, aberto.prancha.documentoId, aberto.prancha.rxx, aberto.id),
        }
      : null,
    visibilidade: aberto.visibilidade,
    equipesVisiveis,
    quemVeResumo: descreverQuemVe(aberto.visibilidade, disciplina.equipeNome, equipesVisiveis),
    titulo: semInverterDirecao(aberto.titulo),
    descricao: aberto.descricao ? semInverterDirecao(aberto.descricao) : null,
    pavimento: semInverterDirecao(aberto.pavimento),
    local: aberto.local ? semInverterDirecao(aberto.local) : null,
    prioridade: aberto.prioridade,
    prioridadeNome: descreverPrioridadeDoApontamento(aberto.prioridade).nome,
    status: aberto.status,
    prazo: aberto.prazo,
    prazoFormatado: formatarDia(aberto.prazo),
    estaEmAberto: aberto.estaEmAberto,
    estaVencido: aberto.estaVencido,
    responsavel: { id: aberto.responsavel.id, nome: semInverterDirecao(aberto.responsavel.nome) },
    autor: { id: aberto.autor.id, nome: semInverterDirecao(aberto.autor.nome) },
    posicao: aberto.posicao,
    documentoRelacionado: aberto.documentoRelacionado
      ? {
          documentoId: aberto.documentoRelacionado.documentoId,
          codigo: semInverterDirecao(aberto.documentoRelacionado.codigo),
          titulo: semInverterDirecao(aberto.documentoRelacionado.titulo),
          endereco: enderecoDoDocumento(projetoId, aberto.documentoRelacionado.documentoId),
        }
      : null,
    resolvidoNaRevisao: aberto.resolvidoNaRevisao
      ? {
          revisaoId: aberto.resolvidoNaRevisao.revisaoId,
          rxx: aberto.resolvidoNaRevisao.rxx,
          codigo: semInverterDirecao(aberto.resolvidoNaRevisao.codigo),
          endereco: aberto.documentoId
            ? enderecoDoDocumento(projetoId, aberto.documentoId, { rxx: aberto.resolvidoNaRevisao.rxx })
            : "",
        }
      : null,
    propagadoParaDocumentos: aberto.propagadoParaDocumentos.map((doc) => ({
      documentoId: doc.documentoId,
      faseNome: doc.fase.nome,
      codigo: semInverterDirecao(doc.codigo),
      titulo: semInverterDirecao(doc.titulo),
      endereco: enderecoDoDocumento(projetoId, doc.documentoId),
    })),
    comentarios: aberto.comentarios.map((comentario) => ({
      id: comentario.id,
      autorId: comentario.autorId,
      autorNome: semInverterDirecao(comentario.autorNome),
      texto: semInverterDirecao(comentario.texto),
      criadoEmTexto: formatarDataHora(comentario.criadoEm),
    })),
    imagens: aberto.imagens.map((imagem) => ({
      id: imagem.id,
      formato: imagem.formato,
      tamanho: imagem.tamanho,
      nomeOriginal: semInverterDirecao(imagem.nomeOriginal),
      autorId: imagem.autorId,
      autorNome: semInverterDirecao(imagem.autorNome),
      criadoEmTexto: formatarDataHora(imagem.criadoEm),
      url: imagem.url,
    })),
    criadoEmTexto: formatarDataHora(aberto.criadoEm),
    atualizadoEmTexto: formatarDataHora(aberto.atualizadoEm),
    allowedActions: aberto.allowedActions,
  };
}

export function montarOpcoesDeApontamento(preparado: NovoApontamentoPreparado): OpcoesParaApontamentoNaUi {
  return {
    disciplinas: preparado.disciplinas.map((disciplina) => ({
      id: disciplina.id,
      codigo: disciplina.codigo,
      nome: semInverterDirecao(disciplina.nome),
      equipeId: disciplina.equipeId,
      equipeNome: disciplina.equipeNome ? semInverterDirecao(disciplina.equipeNome) : null,
      podeCriarEmWip: disciplina.podeCriarEmWip,
    })),
    equipes: preparado.equipes.map(({ id, nome }) => ({ id, nome: semInverterDirecao(nome) })),
    responsaveisElegiveis: preparado.responsaveisElegiveis.map((responsavel) => ({
      usuarioId: responsavel.usuarioId,
      nome: semInverterDirecao(responsavel.nome),
      papelNome: responsavel.papel.nome,
      equipeId: responsavel.equipeId,
      equipeNome: responsavel.equipeNome ? semInverterDirecao(responsavel.equipeNome) : null,
    })),
    pavimentos: preparado.pavimentos.map(semInverterDirecao),
    documentos: preparado.documentos.map((doc) => ({
      documentoId: doc.documentoId,
      disciplinaId: doc.disciplinaId,
      faseNome: doc.fase.nome,
      codigo: semInverterDirecao(doc.codigo),
      titulo: semInverterDirecao(doc.titulo),
      revisoesParaPrancha: doc.revisoesParaPrancha,
      podeSerRelacionado: doc.podeSerRelacionado,
    })),
    equipeDoAtorId: preparado.equipeDoAtorId,
  };
}

export function montarTelaDeApontamentos({
  projetoId,
  estado,
  lista,
  aberto,
}: {
  readonly projetoId: string;
  readonly estado: EstadoLidoDosApontamentos;
  readonly lista: ListaDeApontamentos;
  readonly aberto: ApontamentoAberto | null;
}): TelaDeApontamentos {
  const temFiltros = temFiltrosAtivos(estado);
  const baseUrl = {
    visao: estado.visaoNaUrl,
    status: estado.status,
    disciplinaId: estado.disciplinaId,
    prioridade: estado.prioridade,
    responsavelId: estado.responsavelId,
    visibilidade: estado.visibilidade,
    vinculo: estado.vinculo,
    documentoId: estado.documentoId,
    busca: estado.busca,
    ordem: estado.ordem,
    sentido: estado.sentido,
    pagina: estado.pagina,
  };
  const enderecoCom = (mudancas: Parameters<typeof enderecoDosApontamentos>[1]) =>
    enderecoDosApontamentos(projetoId, { ...baseUrl, ...mudancas });

  const limparFiltros = enderecoDosApontamentos(projetoId, {
    visao: estado.visaoNaUrl,
    ordem: estado.ordem,
    sentido: estado.sentido,
  });

  const { total, pagina, porPagina } = lista;
  const antes = (pagina - 1) * porPagina;
  const paginaExiste = pagina === 1 || antes < total;

  const vazio: VazioDosApontamentos | null =
    lista.itens.length > 0
      ? null
      : !paginaExiste
        ? { motivo: "PAGINA", primeira: enderecoCom({ pagina: 1, apontamentoId: null }) }
        : temFiltros
          ? { motivo: "FILTRO", limpar: limparFiltros }
          : { motivo: "NADA" };

  const resumo =
    lista.itens.length > 0 && total > porPagina
      ? `${antes + 1} a ${antes + lista.itens.length} de ${total} apontamentos`
      : `${total} ${total === 1 ? "apontamento" : "apontamentos"}`;

  return {
    projetoId,
    estado,
    temFiltros,
    total,
    itens: lista.itens.map((item) => montarItemDeApontamento(projetoId, item, enderecoCom({ apontamentoId: item.id }))),
    disciplinas: lista.disciplinas.map((disciplina) => ({
      id: disciplina.id,
      codigo: disciplina.codigo,
      nome: semInverterDirecao(disciplina.nome),
      equipeId: disciplina.equipeId,
      equipeNome: disciplina.equipeNome ? semInverterDirecao(disciplina.equipeNome) : null,
    })),
    equipes: lista.equipes.map(({ id, nome }) => ({ id, nome: semInverterDirecao(nome) })),
    responsaveis: lista.responsaveis.map((responsavel) => ({
      usuarioId: responsavel.id,
      nome: semInverterDirecao(responsavel.nome),
      equipeId: responsavel.equipeId,
      equipeNome: null,
    })),
    vazio,
    paginas: {
      resumo,
      anterior: pagina > 1 && paginaExiste ? enderecoCom({ pagina: pagina - 1, apontamentoId: null }) : null,
      proxima: antes + porPagina < total ? enderecoCom({ pagina: pagina + 1, apontamentoId: null }) : null,
    },
    apontamentoId: estado.apontamentoId,
    detalhe: aberto ? montarDetalheDeApontamento(projetoId, aberto) : null,
    semSelecao: enderecoCom({ apontamentoId: null }),
    limparFiltros,
    allowedActions: lista.allowedActions,
  };
}
