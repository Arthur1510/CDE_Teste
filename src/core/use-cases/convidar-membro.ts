import * as convites from "@/core/domain/convite";
import { conflito, naoEncontrado } from "@/core/domain/erros";
import { conviteCancelado, conviteCriado, conviteRenovado } from "@/core/domain/eventos";
import { lerFuncao, type Funcao } from "@/core/domain/membro";
import type { EntradaNoProjeto } from "@/core/domain/mensagem-do-convite";
import { lerEmail, type Email } from "@/core/domain/usuario";
import { vincularPorConvite } from "./aceitar-convite";
import { gerirProjeto, type Contexto } from "./contexto";
import { exigirEquipe } from "./gerenciar-equipes";
import { registrarEventos } from "./registrar-eventos";

/** Sem o hash do token, que não sai dos casos de uso. */
export type ConviteVisivel = Funcao & {
  readonly id: string;
  readonly email: Email;
  readonly situacao: convites.SituacaoDoConvite;
  readonly validoAte: Date;
};

export function mostrarConvite(convite: convites.Convite, agora: Date): ConviteVisivel {
  const { id, email, validoAte } = convite;
  return { id, email, validoAte, ...lerFuncao(convite), situacao: convites.situacaoDoConvite(convite, agora) };
}

export interface ConviteCriado {
  readonly convite: ConviteVisivel;
  /** Nulo se a pessoa já entrou no projeto, por ter conta com e-mail confirmado. Não volta a ser mostrado. */
  readonly token: string | null;
  /** Para `enviarConvite`, depois desta transação. */
  readonly entrada: EntradaNoProjeto;
}

export const convidarMembro = (
  contexto: Contexto,
  dados: {
    projetoId: string;
    email: string;
    papel: string;
    equipeId?: string | null;
    validadeEmDias: number;
  },
): Promise<ConviteCriado> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos, usuarios } = repositorios;
    const { agora } = contexto;
    const { projeto, usuario: autor } = await gerirProjeto(repositorios, contexto, dados.projetoId);
    const email = lerEmail(dados.email);
    const funcao = lerFuncao(dados);
    if (funcao.equipeId) await exigirEquipe(repositorios, projeto.id, funcao.equipeId);

    const convidado = await usuarios.porEmail(email);
    if (convidado && (await projetos.membroAtivo(projeto.id, convidado.id))) {
      throw conflito("Esta pessoa já é membro do projeto.", "email");
    }

    const { convite, token } = await convites.novoConvite(
      { projetoId: projeto.id, email, funcao, validadeEmDias: dados.validadeEmDias },
      agora,
    );
    const por = { usuarioId: autor.id, agora };
    // Gravado como pendente mesmo que seja aceito em seguida: é o índice único que recusa o repetido.
    await projetos.salvarConvite(convite);
    await registrarEventos(repositorios, conviteCriado(convite, por));
    const entrada = { para: email, projeto, papel: funcao.papel, porSiMesmo: convidado?.id === autor.id };
    if (!convidado?.emailConfirmadoEm) {
      return {
        convite: mostrarConvite(convite, agora),
        token,
        entrada: { ...entrada, convite: { token, validoAte: convite.validoAte } },
      };
    }

    await vincularPorConvite(repositorios, convite, convidado, por);
    return {
      convite: mostrarConvite({ ...convite, situacao: "ACEITO" }, agora),
      token: null,
      entrada: { ...entrada, convite: null },
    };
  });

interface ConviteEscolhido {
  readonly projetoId: string;
  readonly conviteId: string;
}

/** O link anterior deixa de valer. */
export const renovarConvite = (
  contexto: Contexto,
  dados: ConviteEscolhido & { validadeEmDias: number },
): Promise<ConviteCriado & { readonly token: string }> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos } = repositorios;
    const { projeto, usuario } = await gerirProjeto(repositorios, contexto, dados.projetoId);
    const antes = await projetos.bloquearConvite(projeto.id, dados.conviteId);
    if (!antes) throw naoEncontrado();

    const { convite, token } = await convites.renovarConvite(antes, dados.validadeEmDias, contexto.agora);
    await projetos.salvarConvite(convite);
    await registrarEventos(
      repositorios,
      conviteRenovado(antes, convite, { usuarioId: usuario.id, agora: contexto.agora }),
    );
    return {
      convite: mostrarConvite(convite, contexto.agora),
      token,
      entrada: {
        para: convite.email,
        projeto,
        papel: convite.papel,
        convite: { token, validoAte: convite.validoAte },
        porSiMesmo: convite.email === usuario.email,
      },
    };
  });

export const cancelarConvite = (contexto: Contexto, dados: ConviteEscolhido): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos } = repositorios;
    const { projeto, usuario } = await gerirProjeto(repositorios, contexto, dados.projetoId);
    const antes = await projetos.bloquearConvite(projeto.id, dados.conviteId);
    if (!antes) throw naoEncontrado();

    const cancelado = convites.cancelarConvite(antes);
    await projetos.salvarConvite(cancelado);
    await registrarEventos(
      repositorios,
      conviteCancelado(antes, cancelado, { usuarioId: usuario.id, agora: contexto.agora }),
    );
  });
