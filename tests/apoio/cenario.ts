import type { CodigoDeErro } from "@/core/domain/erros";
import { ErroDeDominio } from "@/core/domain/erros";
import { lerEmail, type Usuario } from "@/core/domain/usuario";
import type { IUnitOfWork } from "@/core/ports/unit-of-work";
import { listarPessoas } from "@/core/use-cases/abrir-projeto";
import { concederAdministrador } from "@/core/use-cases/conceder-administrador";
import type { Contexto } from "@/core/use-cases/contexto";
import { convidarMembro } from "@/core/use-cases/convidar-membro";
import { criarProjeto } from "@/core/use-cases/criar-projeto";
import { criarEquipe } from "@/core/use-cases/gerenciar-equipes";
import { sincronizarConta } from "@/core/use-cases/sincronizar-conta";

export const AGORA = new Date("2027-01-10T12:00:00Z");
export const VALIDADE_EM_DIAS = 7;
export const diasDepois = (dias: number) => new Date(AGORA.getTime() + dias * 24 * 60 * 60 * 1000);

export interface Pessoa {
  readonly usuario: Usuario;
  readonly email: string;
  /** Uma requisição dela. */
  readonly em: (agora?: Date) => Contexto;
}

export interface MontagemDeProjeto {
  readonly id: string;
  readonly coordenador: Pessoa;
  /** `id` da disciplina pelo código. */
  readonly disciplinas: Readonly<Record<string, string>>;
}

/** Monta as situações pelos próprios casos de uso, para partir sempre de um estado que a aplicação produz. */
export function criarCenario(unitOfWork: IUnitOfWork) {
  async function conta(nome: string, provouSerDonoDoEmail = true, agora = AGORA): Promise<Pessoa> {
    const email = lerEmail(`${nome}@exemplo.com`);
    const identidade = `identidade-${nome}`;
    const usuario = await sincronizarConta({ unitOfWork, agora }, { identidade, email, nome, provouSerDonoDoEmail });
    return { usuario, email, em: (momento = AGORA) => ({ unitOfWork, identidade, agora: momento }) };
  }

  async function administrador(nome = "admin"): Promise<Pessoa> {
    const pessoa = await conta(nome);
    return { ...pessoa, usuario: await concederAdministrador({ unitOfWork, agora: AGORA }, pessoa.email) };
  }

  /** Com um coordenador que não é o administrador, de nome `coord-<código>`. */
  async function projeto(codigo: string): Promise<MontagemDeProjeto> {
    const admin = await administrador();
    const coordenador = await conta(`coord-${codigo.toLowerCase()}`);
    const criado = await criarProjeto(admin.em(), {
      codigo,
      nome: `Projeto ${codigo}`,
      emailDoCoordenador: coordenador.email,
      validadeDoConviteEmDias: VALIDADE_EM_DIAS,
    });
    const { disciplinas } = await listarPessoas(coordenador.em(), criado.projeto.id);
    return {
      id: criado.projeto.id,
      coordenador,
      disciplinas: Object.fromEntries(disciplinas.map(({ codigo: chave, id }) => [chave, id])),
    };
  }

  const equipe = ({ id, coordenador, disciplinas }: MontagemDeProjeto, nome: string, codigos: string[]) =>
    criarEquipe(coordenador.em(), {
      projetoId: id,
      nome,
      disciplinas: codigos.map((codigo) => disciplinas[codigo]),
    });

  const convidar = (
    { id, coordenador }: MontagemDeProjeto,
    email: string,
    papel = "LEITOR",
    equipeId: string | null = null,
    agora = AGORA,
  ) =>
    convidarMembro(coordenador.em(agora), {
      projetoId: id,
      email,
      papel,
      equipeId,
      validadeEmDias: VALIDADE_EM_DIAS,
    });

  /** Cria a conta confirmada e a vincula ao projeto. */
  async function membro(
    projetoAlvo: MontagemDeProjeto,
    nome: string,
    papel = "LEITOR",
    equipeId: string | null = null,
  ): Promise<Pessoa & { membroId: string }> {
    const pessoa = await conta(nome);
    await convidar(projetoAlvo, pessoa.email, papel, equipeId);
    return { ...pessoa, membroId: await membroId(projetoAlvo, pessoa) };
  }

  async function membroId({ id }: Pick<MontagemDeProjeto, "id">, { usuario }: Pessoa): Promise<string> {
    const vinculo = await unitOfWork.run(({ projetos }) => projetos.membroAtivo(id, usuario.id));
    if (!vinculo) throw new Error(`${usuario.nome} não é membro do projeto.`);
    return vinculo.id;
  }

  return { conta, administrador, projeto, equipe, convidar, membro, membroId };
}

export type Cenario = ReturnType<typeof criarCenario>;

/** O código do erro de domínio, ou nulo se a ação deu certo. Outro erro é relançado. */
export async function codigoDoErro(acao: Promise<unknown>): Promise<CodigoDeErro | null> {
  try {
    await acao;
    return null;
  } catch (erro) {
    if (erro instanceof ErroDeDominio) return erro.codigo;
    throw erro;
  }
}
