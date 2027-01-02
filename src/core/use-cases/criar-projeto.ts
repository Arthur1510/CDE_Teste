import { novoConvite } from "@/core/domain/convite";
import { disciplinasPadrao } from "@/core/domain/disciplina";
import { estruturaInicial } from "@/core/domain/estrutura-pastas";
import { projetoCriado } from "@/core/domain/eventos";
import { novoMembro } from "@/core/domain/membro";
import type { EntradaNoProjeto } from "@/core/domain/mensagem-do-convite";
import { padraoInicial } from "@/core/domain/padrao-nomenclatura";
import { exigirCriarProjeto } from "@/core/domain/policies";
import { novoProjeto, type Projeto } from "@/core/domain/projeto";
import { lerEmail } from "@/core/domain/usuario";
import { exigirUsuario, type Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

const COORDENADOR = { papel: "COORDENADOR", equipeId: null } as const;

export interface ProjetoCriado {
  readonly projeto: Projeto;
  /** Só quando o coordenador indicado ainda não tem o e-mail confirmado. Não volta a ser mostrado. */
  readonly tokenDoConvite: string | null;
  /** Do coordenador indicado. Para `enviarConvite`, depois desta transação. */
  readonly entrada: EntradaNoProjeto;
}

export const criarProjeto = (
  contexto: Contexto,
  dados: {
    codigo: string;
    nome: string;
    /** O do próprio administrador, se ele for coordenar. */
    emailDoCoordenador: string;
    validadeDoConviteEmDias: number;
  },
): Promise<ProjetoCriado> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { agora } = contexto;
    const { projetos, usuarios } = repositorios;
    const administrador = await exigirUsuario(repositorios, contexto);
    exigirCriarProjeto(administrador);

    const projeto = novoProjeto(dados, agora);
    const email = lerEmail(dados.emailDoCoordenador);
    const por = { usuarioId: administrador.id, agora };
    await projetos.salvar(projeto);
    const disciplinas = disciplinasPadrao(projeto.id);
    await projetos.salvarDisciplinas(disciplinas);
    await projetos.acrescentarPadrao(padraoInicial(projeto.id));
    await projetos.salvarEstrutura(estruturaInicial(projeto.id, disciplinas));

    const indicado = await usuarios.porEmail(email);
    const entrada = { para: email, projeto, papel: COORDENADOR.papel, porSiMesmo: indicado?.id === administrador.id };
    if (indicado && (indicado.id === administrador.id || indicado.emailConfirmadoEm)) {
      const membro = novoMembro({ projetoId: projeto.id, usuarioId: indicado.id, funcao: COORDENADOR }, agora);
      await projetos.salvarMembro(membro);
      await registrarEventos(repositorios, projetoCriado(projeto, { membro }, por));
      return { projeto, tokenDoConvite: null, entrada: { ...entrada, convite: null } };
    }

    const { convite, token } = await novoConvite(
      { projetoId: projeto.id, email, funcao: COORDENADOR, validadeEmDias: dados.validadeDoConviteEmDias },
      agora,
    );
    await projetos.salvarConvite(convite);
    await registrarEventos(repositorios, projetoCriado(projeto, { convite }, por));
    return {
      projeto,
      tokenDoConvite: token,
      entrada: { ...entrada, convite: { token, validoAte: convite.validoAte } },
    };
  });
