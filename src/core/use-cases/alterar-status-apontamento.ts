import {
  encerrarApontamento as encerrarNoDominio,
  iniciarApontamento as iniciarNoDominio,
  reabrirApontamento as reabrirNoDominio,
  resolverApontamento as resolverNoDominio,
  type StatusDoApontamento,
} from "@/core/domain/apontamento";
import { naoEncontrado } from "@/core/domain/erros";
import { apontamentoReaberto, apontamentoStatusAlterado } from "@/core/domain/eventos";
import {
  exigirEncerrarApontamento,
  exigirReabrirApontamento,
  exigirTratarApontamento,
} from "@/core/domain/policies";
import { resolverRevisaoDeResolucao, travarParaApontamento } from "./acessar-apontamentos";
import type { Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

export interface DadosAcaoDeStatus {
  readonly projetoId: string;
  readonly apontamentoId: string;
}

export interface DadosResolverApontamento extends DadosAcaoDeStatus {
  readonly resolvidoNaRevisaoId?: string | null;
}

export interface StatusAlteradoResultado {
  readonly apontamentoId: string;
  readonly status: StatusDoApontamento;
  readonly resolvidoNaRevisaoId: string | null;
}

export const iniciarApontamento = (
  contexto: Contexto,
  dados: DadosAcaoDeStatus,
): Promise<StatusAlteradoResultado> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { apontamentos } = repositorios;
    const { usuario, acesso, escopo, disciplinas } = await travarParaApontamento(
      repositorios,
      contexto,
      dados.projetoId,
    );
    const detalhe = await apontamentos.abrir(escopo, dados.apontamentoId);
    if (!detalhe) throw naoEncontrado();
    const { apontamento } = detalhe;
    const disciplina = disciplinas.find(({ id }) => id === apontamento.disciplinaId)!;
    exigirTratarApontamento(acesso, apontamento, disciplina);

    const atualizado = iniciarNoDominio(apontamento, contexto.agora);
    await apontamentos.salvar(atualizado);
    const por = { usuarioId: usuario.id, agora: contexto.agora };
    await registrarEventos(repositorios, apontamentoStatusAlterado(apontamento, atualizado, por));
    return {
      apontamentoId: atualizado.id,
      status: atualizado.status,
      resolvidoNaRevisaoId: atualizado.resolvidoNaRevisaoId,
    };
  });

export const resolverApontamento = (
  contexto: Contexto,
  dados: DadosResolverApontamento,
): Promise<StatusAlteradoResultado> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { apontamentos } = repositorios;
    const { usuario, acesso, escopo, disciplinas } = await travarParaApontamento(
      repositorios,
      contexto,
      dados.projetoId,
    );
    const detalhe = await apontamentos.abrir(escopo, dados.apontamentoId);
    if (!detalhe) throw naoEncontrado();
    const { apontamento } = detalhe;
    const disciplina = disciplinas.find(({ id }) => id === apontamento.disciplinaId)!;
    exigirTratarApontamento(acesso, apontamento, disciplina);

    const resolvidoNaRevisao = await resolverRevisaoDeResolucao(
      repositorios,
      contexto,
      acesso,
      disciplinas,
      apontamento,
      dados.resolvidoNaRevisaoId,
    );

    const atualizado = resolverNoDominio(apontamento, contexto.agora, resolvidoNaRevisao);
    await apontamentos.salvar(atualizado);
    const por = { usuarioId: usuario.id, agora: contexto.agora };
    await registrarEventos(repositorios, apontamentoStatusAlterado(apontamento, atualizado, por));
    return {
      apontamentoId: atualizado.id,
      status: atualizado.status,
      resolvidoNaRevisaoId: atualizado.resolvidoNaRevisaoId,
    };
  });

export const encerrarApontamento = (
  contexto: Contexto,
  dados: DadosAcaoDeStatus,
): Promise<StatusAlteradoResultado> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { apontamentos } = repositorios;
    const { usuario, acesso, escopo } = await travarParaApontamento(repositorios, contexto, dados.projetoId);
    const detalhe = await apontamentos.abrir(escopo, dados.apontamentoId);
    if (!detalhe) throw naoEncontrado();
    const { apontamento } = detalhe;
    exigirEncerrarApontamento(acesso, apontamento);

    const atualizado = encerrarNoDominio(apontamento, contexto.agora);
    await apontamentos.salvar(atualizado);
    const por = { usuarioId: usuario.id, agora: contexto.agora };
    await registrarEventos(repositorios, apontamentoStatusAlterado(apontamento, atualizado, por));
    return {
      apontamentoId: atualizado.id,
      status: atualizado.status,
      resolvidoNaRevisaoId: atualizado.resolvidoNaRevisaoId,
    };
  });

export const reabrirApontamento = (
  contexto: Contexto,
  dados: DadosAcaoDeStatus,
): Promise<StatusAlteradoResultado> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { apontamentos } = repositorios;
    const { usuario, acesso, escopo, disciplinas } = await travarParaApontamento(
      repositorios,
      contexto,
      dados.projetoId,
    );
    const detalhe = await apontamentos.abrir(escopo, dados.apontamentoId);
    if (!detalhe) throw naoEncontrado();
    const { apontamento } = detalhe;
    const disciplina = disciplinas.find(({ id }) => id === apontamento.disciplinaId)!;
    exigirReabrirApontamento(acesso, apontamento, disciplina);

    const atualizado = reabrirNoDominio(apontamento, contexto.agora);
    await apontamentos.salvar(atualizado);
    const por = { usuarioId: usuario.id, agora: contexto.agora };
    await registrarEventos(repositorios, apontamentoReaberto(apontamento, atualizado, por));
    return {
      apontamentoId: atualizado.id,
      status: atualizado.status,
      resolvidoNaRevisaoId: atualizado.resolvidoNaRevisaoId,
    };
  });

export type AcaoDeMudancaDeStatus =
  | { readonly acao: "INICIAR" }
  | { readonly acao: "RESOLVER"; readonly resolvidoNaRevisaoId?: string | null }
  | { readonly acao: "ENCERRAR" }
  | { readonly acao: "REABRIR" };

/** Fachada única para alternar o status por ação (útil para Kanban e ações de botão). */
export const alterarStatusApontamento = (
  contexto: Contexto,
  dados: DadosAcaoDeStatus & AcaoDeMudancaDeStatus,
): Promise<StatusAlteradoResultado> => {
  switch (dados.acao) {
    case "INICIAR":
      return iniciarApontamento(contexto, dados);
    case "RESOLVER":
      return resolverApontamento(contexto, dados);
    case "ENCERRAR":
      return encerrarApontamento(contexto, dados);
    case "REABRIR":
      return reabrirApontamento(contexto, dados);
  }
};
