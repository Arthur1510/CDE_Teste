import {
  alterarVisibilidadeDoApontamento,
  type VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";
import { naoEncontrado } from "@/core/domain/erros";
import { apontamentoVisibilidadeAlterada } from "@/core/domain/eventos";
import { exigirGerirVisibilidade } from "@/core/domain/policies";
import { estadoDaRevisaoDeOrigem, travarParaApontamento } from "./acessar-apontamentos";
import type { Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

export interface DadosAlterarVisibilidadeInput {
  readonly projetoId: string;
  readonly apontamentoId: string;
  readonly visibilidade: VisibilidadeDoApontamento;
  readonly equipesVisiveisIds?: readonly string[];
  /** Informado apenas quando se troca o responsável junto com a visibilidade. */
  readonly novoResponsavelId?: string;
}

export interface VisibilidadeAlteradaResultado {
  readonly apontamentoId: string;
  readonly visibilidade: VisibilidadeDoApontamento;
  readonly equipesVisiveisIds: readonly string[];
  readonly responsavelId: string;
}

/** Altera quem vê o apontamento (equipe da disciplina ou coordenação; bloqueado se `ENCERRADO` ou em revisão `WIP`). */
export const alterarVisibilidadeApontamento = (
  contexto: Contexto,
  dados: DadosAlterarVisibilidadeInput,
): Promise<VisibilidadeAlteradaResultado> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos, apontamentos } = repositorios;
    const { projeto, usuario, acesso, escopo, disciplinas } = await travarParaApontamento(
      repositorios,
      contexto,
      dados.projetoId,
    );

    const detalhe = await apontamentos.abrir(escopo, dados.apontamentoId);
    if (!detalhe) throw naoEncontrado();
    const { apontamento } = detalhe;
    const disciplina = disciplinas.find(({ id }) => id === apontamento.disciplinaId)!;
    exigirGerirVisibilidade(acesso, apontamento, disciplina);

    const [estadoOrigem, equipes, membros] = await Promise.all([
      estadoDaRevisaoDeOrigem(repositorios, apontamento),
      projetos.equipes(projeto.id),
      projetos.membrosAtivos(projeto.id),
    ]);

    const responsavelAtual =
      membros.find(({ membro }) => membro.usuarioId === apontamento.responsavelId)?.membro ?? null;
    const novoResponsavel =
      dados.novoResponsavelId !== undefined
        ? (membros.find(({ membro }) => membro.usuarioId === dados.novoResponsavelId)?.membro ?? null)
        : undefined;

    const atualizado = alterarVisibilidadeDoApontamento(
      apontamento,
      disciplina,
      {
        visibilidade: dados.visibilidade,
        equipesVisiveisIds: dados.equipesVisiveisIds,
        equipesDoProjetoIds: new Set(equipes.map(({ id }) => id)),
        estadoDaRevisaoDeOrigem: estadoOrigem,
        responsavelAtual,
        novoResponsavel,
      },
      contexto.agora,
    );

    await apontamentos.salvar(atualizado);
    const por = { usuarioId: usuario.id, agora: contexto.agora };
    await registrarEventos(repositorios, apontamentoVisibilidadeAlterada(apontamento, atualizado, por));
    return {
      apontamentoId: atualizado.id,
      visibilidade: atualizado.visibilidade,
      equipesVisiveisIds: atualizado.equipesVisiveisIds,
      responsavelId: atualizado.responsavelId,
    };
  });
