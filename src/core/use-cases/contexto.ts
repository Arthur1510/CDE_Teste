import { naoAutenticado, naoEncontrado } from "@/core/domain/erros";
import {
  exigirConfigurarPadroes,
  exigirGerirPessoas,
  exigirVerDocumentos,
  type AcessoAoProjeto,
} from "@/core/domain/policies";
import type { Projeto } from "@/core/domain/projeto";
import type { Usuario } from "@/core/domain/usuario";
import type { IUnitOfWork, Repositorios } from "@/core/ports/unit-of-work";

/** De uma requisição. Papel, vínculo e marca de administrador são lidos do banco a cada caso de uso. */
export interface Contexto {
  readonly unitOfWork: IUnitOfWork;
  /** A de `IAuthProvider.getCurrentUser()`. */
  readonly identidade: string;
  readonly agora: Date;
}

export async function exigirUsuario({ usuarios }: Repositorios, { identidade }: Contexto): Promise<Usuario> {
  const usuario = await usuarios.porIdentidade(identidade);
  if (!usuario) throw naoAutenticado();
  return usuario;
}

export interface ProjetoAcessado {
  readonly projeto: Projeto;
  readonly usuario: Usuario;
  readonly acesso: AcessoAoProjeto;
}

async function resolverAcesso(
  repositorios: Repositorios,
  contexto: Contexto,
  projeto: Projeto | null,
): Promise<ProjetoAcessado> {
  const usuario = await exigirUsuario(repositorios, contexto);
  if (!projeto) throw naoEncontrado();
  const membro = await repositorios.projetos.membroAtivo(projeto.id, usuario.id);
  return { projeto, usuario, acesso: { usuario, projetoId: projeto.id, membro } };
}

/** Não confere a permissão: quem chama aplica a política da sua tela. */
export const acessarProjeto = async (repositorios: Repositorios, contexto: Contexto, projetoId: string) =>
  resolverAcesso(repositorios, contexto, await repositorios.projetos.porId(projetoId));

/** Como `acessarProjeto`, e segura até o fim da transação a configuração e os membros, sem parar os outros envios. */
export const acessarProjetoParaEnvio = async (repositorios: Repositorios, contexto: Contexto, projetoId: string) =>
  resolverAcesso(repositorios, contexto, await repositorios.projetos.bloquearParaEnvio(projetoId));

/** Trava antes de conferir a permissão: quem acabou de perder o papel não conclui a ação. */
const travarProjeto =
  (exigir: (acesso: AcessoAoProjeto) => void) =>
  async (repositorios: Repositorios, contexto: Contexto, projetoId: string): Promise<ProjetoAcessado> => {
    const acessado = await resolverAcesso(repositorios, contexto, await repositorios.projetos.bloquear(projetoId));
    exigir(acessado.acesso);
    return acessado;
  };

/** Para mudar o projeto, equipes, membros e convites. */
export const gerirProjeto = travarProjeto(exigirGerirPessoas);

/** Para mudar disciplinas, padrão de nomes e pastas. */
export const configurarProjeto = travarProjeto(exigirConfigurarPadroes);

/**
 * Para mudar subpastas, o lugar dos documentos e quem os vê. Só confere que a pessoa é do projeto: cada mudança
 * confere o resto, depois de saber se a pessoa vê o que quer mudar.
 */
export const travarProjetoDosDocumentos = travarProjeto(exigirVerDocumentos);
