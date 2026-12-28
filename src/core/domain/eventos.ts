import type { Convite, SituacaoGravada } from "./convite";
import type { Disciplina } from "./disciplina";
import type { Equipe } from "./equipe";
import type { EstruturaPastas } from "./estrutura-pastas";
import type { Fase } from "./fase";
import type { Funcao, Membro } from "./membro";
import type { PadraoNomenclatura } from "./padrao-nomenclatura";
import type { Projeto } from "./projeto";
import type { Usuario } from "./usuario";

type AtorUsuario = { readonly tipo: "USUARIO"; readonly usuarioId: string };
/** Quem opera o sistema, por script. */
type AtorOperador = { readonly tipo: "OPERADOR" };

type Fato<Tipo extends string, Alvo extends string, Antes, Depois> = {
  readonly tipo: Tipo;
  readonly projetoId: string;
  readonly ator: AtorUsuario;
  readonly alvo: { readonly tipo: Alvo; readonly id: string };
  readonly antes: Antes;
  readonly depois: Depois;
  readonly ocorridoEm: Date;
};

type FatoDeConta<Tipo extends string, Antes, Depois> = Omit<
  Fato<Tipo, "USUARIO", Antes, Depois>,
  "projetoId" | "ator"
> & { readonly projetoId: null; readonly ator: AtorOperador };

type PrimeiroCoordenador =
  | { readonly forma: "MEMBRO"; readonly membroId: string; readonly usuarioId: string }
  | { readonly forma: "CONVITE"; readonly conviteId: string; readonly email: string };

type DadosDaEquipe = { readonly nome: string; readonly disciplinas: readonly string[] };
type DadosDoMembro = Funcao & { readonly usuarioId: string };
type DadosDoConvite = Funcao & {
  readonly email: string;
  readonly situacao: SituacaoGravada;
  readonly validoAte: Date;
};

export type EventoDeDominio =
  | Fato<
      "PROJETO_CRIADO",
      "PROJETO",
      null,
      { readonly codigo: string; readonly nome: string; readonly coordenador: PrimeiroCoordenador }
    >
  | Fato<"PROJETO_RENOMEADO", "PROJETO", { readonly nome: string }, { readonly nome: string }>
  | Fato<"EQUIPE_CRIADA", "EQUIPE", null, DadosDaEquipe>
  | Fato<"EQUIPE_ALTERADA", "EQUIPE", DadosDaEquipe, DadosDaEquipe>
  | Fato<"EQUIPE_EXCLUIDA", "EQUIPE", DadosDaEquipe, null>
  | Fato<"CONVITE_CRIADO", "CONVITE", null, DadosDoConvite>
  | Fato<"CONVITE_RENOVADO", "CONVITE", DadosDoConvite, DadosDoConvite>
  | Fato<"CONVITE_CANCELADO", "CONVITE", DadosDoConvite, DadosDoConvite>
  | Fato<"CONVITE_ACEITO", "CONVITE", DadosDoConvite, DadosDoConvite & { readonly membroId: string }>
  | Fato<"MEMBRO_ALTERADO", "MEMBRO", DadosDoMembro, DadosDoMembro>
  | Fato<"MEMBRO_REMOVIDO", "MEMBRO", DadosDoMembro, null>
  | FatoDeConta<"ADMINISTRADOR_CONCEDIDO", { readonly adminGeral: false }, { readonly adminGeral: true }>;

type DadosDaDisciplina = Pick<Disciplina, "codigo" | "nome" | "equipeId">;
type DadosDoPadrao = Pick<PadraoNomenclatura, "versao" | "definicao">;
type DadosDaEstrutura = Pick<EstruturaPastas, "versao" | "ordem" | "fasesDaObra"> & {
  /** Pelo código da disciplina, para a auditoria continuar legível depois que ela for excluída. */
  readonly fasesPorDisciplina: Readonly<Record<string, readonly Fase[]>>;
};

/** Os da F01. Separados porque a lista de `EventoDeDominio` é fechada pelo contrato da F00 (C30). */
export type EventoDeConfiguracao =
  | Fato<"DISCIPLINA_CRIADA", "DISCIPLINA", null, DadosDaDisciplina>
  | Fato<"DISCIPLINA_ALTERADA", "DISCIPLINA", DadosDaDisciplina, DadosDaDisciplina>
  | Fato<"DISCIPLINA_EXCLUIDA", "DISCIPLINA", DadosDaDisciplina, null>
  | Fato<"PADRAO_DEFINIDO", "PADRAO_NOMENCLATURA", DadosDoPadrao, DadosDoPadrao>
  | Fato<"ESTRUTURA_DEFINIDA", "ESTRUTURA_PASTAS", DadosDaEstrutura, DadosDaEstrutura>;

/** Tudo o que a auditoria recebe. */
export type EventoAuditavel = EventoDeDominio | EventoDeConfiguracao;

export interface Autoria {
  readonly usuarioId: string;
  readonly agora: Date;
}

const autoria = ({ usuarioId, agora }: Autoria) => ({
  ator: { tipo: "USUARIO" as const, usuarioId },
  ocorridoEm: agora,
});

// Copiam campo a campo: o TypeScript aceitaria a entidade inteira, e o hash do token iria junto.
const funcaoDe = (origem: Funcao): Funcao =>
  origem.papel === "PROJETISTA"
    ? { papel: origem.papel, equipeId: origem.equipeId }
    : { papel: origem.papel, equipeId: null };

const dadosDoMembro = (membro: Membro): DadosDoMembro => ({ usuarioId: membro.usuarioId, ...funcaoDe(membro) });

const dadosDoConvite = (convite: Convite): DadosDoConvite => ({
  email: convite.email,
  ...funcaoDe(convite),
  situacao: convite.situacao,
  validoAte: convite.validoAte,
});

export interface EquipeComDisciplinas {
  readonly equipe: Equipe;
  readonly disciplinasDoProjeto: readonly Disciplina[];
}

const dadosDaEquipe = ({ equipe, disciplinasDoProjeto }: EquipeComDisciplinas): DadosDaEquipe => ({
  nome: equipe.nome,
  disciplinas: disciplinasDoProjeto.filter((d) => d.equipeId === equipe.id).map((d) => d.codigo),
});

const doProjeto = (projeto: Projeto, por: Autoria) => ({
  projetoId: projeto.id,
  alvo: { tipo: "PROJETO" as const, id: projeto.id },
  ...autoria(por),
});

const noProjeto = <Alvo extends string>(
  tipo: Alvo,
  alvo: { readonly id: string; readonly projetoId: string },
  por: Autoria,
) => ({
  projetoId: alvo.projetoId,
  alvo: { tipo, id: alvo.id },
  ...autoria(por),
});

export const projetoCriado = (
  projeto: Projeto,
  coordenador: { readonly membro: Membro } | { readonly convite: Convite },
  por: Autoria,
): EventoDeDominio => ({
  tipo: "PROJETO_CRIADO",
  ...doProjeto(projeto, por),
  antes: null,
  depois: {
    codigo: projeto.codigo,
    nome: projeto.nome,
    coordenador:
      "membro" in coordenador
        ? { forma: "MEMBRO", membroId: coordenador.membro.id, usuarioId: coordenador.membro.usuarioId }
        : { forma: "CONVITE", conviteId: coordenador.convite.id, email: coordenador.convite.email },
  },
});

export const projetoRenomeado = (antes: Projeto, depois: Projeto, por: Autoria): EventoDeDominio => ({
  tipo: "PROJETO_RENOMEADO",
  ...doProjeto(depois, por),
  antes: { nome: antes.nome },
  depois: { nome: depois.nome },
});

export const equipeCriada = (depois: EquipeComDisciplinas, por: Autoria): EventoDeDominio => ({
  tipo: "EQUIPE_CRIADA",
  ...noProjeto("EQUIPE", depois.equipe, por),
  antes: null,
  depois: dadosDaEquipe(depois),
});

export const equipeAlterada = (
  antes: EquipeComDisciplinas,
  depois: EquipeComDisciplinas,
  por: Autoria,
): EventoDeDominio => ({
  tipo: "EQUIPE_ALTERADA",
  ...noProjeto("EQUIPE", depois.equipe, por),
  antes: dadosDaEquipe(antes),
  depois: dadosDaEquipe(depois),
});

export const equipeExcluida = (antes: EquipeComDisciplinas, por: Autoria): EventoDeDominio => ({
  tipo: "EQUIPE_EXCLUIDA",
  ...noProjeto("EQUIPE", antes.equipe, por),
  antes: dadosDaEquipe(antes),
  depois: null,
});

export const conviteCriado = (convite: Convite, por: Autoria): EventoDeDominio => ({
  tipo: "CONVITE_CRIADO",
  ...noProjeto("CONVITE", convite, por),
  antes: null,
  depois: dadosDoConvite(convite),
});

export const conviteRenovado = (antes: Convite, depois: Convite, por: Autoria): EventoDeDominio => ({
  tipo: "CONVITE_RENOVADO",
  ...noProjeto("CONVITE", depois, por),
  antes: dadosDoConvite(antes),
  depois: dadosDoConvite(depois),
});

export const conviteCancelado = (antes: Convite, depois: Convite, por: Autoria): EventoDeDominio => ({
  tipo: "CONVITE_CANCELADO",
  ...noProjeto("CONVITE", depois, por),
  antes: dadosDoConvite(antes),
  depois: dadosDoConvite(depois),
});

export const conviteAceito = (
  antes: Convite,
  depois: { readonly convite: Convite; readonly membro: Membro },
  por: Autoria,
): EventoDeDominio => ({
  tipo: "CONVITE_ACEITO",
  ...noProjeto("CONVITE", depois.convite, por),
  antes: dadosDoConvite(antes),
  depois: { ...dadosDoConvite(depois.convite), membroId: depois.membro.id },
});

export const membroAlterado = (antes: Membro, depois: Membro, por: Autoria): EventoDeDominio => ({
  tipo: "MEMBRO_ALTERADO",
  ...noProjeto("MEMBRO", depois, por),
  antes: dadosDoMembro(antes),
  depois: dadosDoMembro(depois),
});

export const membroRemovido = (antes: Membro, por: Autoria): EventoDeDominio => ({
  tipo: "MEMBRO_REMOVIDO",
  ...noProjeto("MEMBRO", antes, por),
  antes: dadosDoMembro(antes),
  depois: null,
});

const dadosDaDisciplina = ({ codigo, nome, equipeId }: Disciplina): DadosDaDisciplina => ({ codigo, nome, equipeId });

export const disciplinaCriada = (depois: Disciplina, por: Autoria): EventoDeConfiguracao => ({
  tipo: "DISCIPLINA_CRIADA",
  ...noProjeto("DISCIPLINA", depois, por),
  antes: null,
  depois: dadosDaDisciplina(depois),
});

export const disciplinaAlterada = (antes: Disciplina, depois: Disciplina, por: Autoria): EventoDeConfiguracao => ({
  tipo: "DISCIPLINA_ALTERADA",
  ...noProjeto("DISCIPLINA", depois, por),
  antes: dadosDaDisciplina(antes),
  depois: dadosDaDisciplina(depois),
});

export const disciplinaExcluida = (antes: Disciplina, por: Autoria): EventoDeConfiguracao => ({
  tipo: "DISCIPLINA_EXCLUIDA",
  ...noProjeto("DISCIPLINA", antes, por),
  antes: dadosDaDisciplina(antes),
  depois: null,
});

/** Há um padrão e uma estrutura por projeto: o `id` do alvo é o dele. */
const unicoDoProjeto = <Alvo extends string>(tipo: Alvo, { projetoId }: { readonly projetoId: string }, por: Autoria) =>
  noProjeto(tipo, { id: projetoId, projetoId }, por);

const dadosDoPadrao = ({ versao, definicao }: PadraoNomenclatura): DadosDoPadrao => ({ versao, definicao });

export const padraoDefinido = (
  antes: PadraoNomenclatura,
  depois: PadraoNomenclatura,
  por: Autoria,
): EventoDeConfiguracao => ({
  tipo: "PADRAO_DEFINIDO",
  ...unicoDoProjeto("PADRAO_NOMENCLATURA", depois, por),
  antes: dadosDoPadrao(antes),
  depois: dadosDoPadrao(depois),
});

export const estruturaDefinida = (
  antes: EstruturaPastas,
  depois: EstruturaPastas,
  disciplinasDoProjeto: readonly Disciplina[],
  por: Autoria,
): EventoDeConfiguracao => {
  const dados = ({ versao, ordem, fasesDaObra, fasesPorDisciplina }: EstruturaPastas): DadosDaEstrutura => ({
    versao,
    ordem,
    fasesDaObra,
    fasesPorDisciplina: Object.fromEntries(
      disciplinasDoProjeto.map(({ id, codigo }) => [codigo, fasesPorDisciplina[id] ?? []]),
    ),
  });
  return {
    tipo: "ESTRUTURA_DEFINIDA",
    ...unicoDoProjeto("ESTRUTURA_PASTAS", depois, por),
    antes: dados(antes),
    depois: dados(depois),
  };
};

/** O ator é o operador, porque a marca só é concedida por script (ADR-011). */
export const administradorConcedido = (usuario: Usuario, agora: Date): EventoDeDominio => ({
  tipo: "ADMINISTRADOR_CONCEDIDO",
  projetoId: null,
  ator: { tipo: "OPERADOR" },
  alvo: { tipo: "USUARIO", id: usuario.id },
  antes: { adminGeral: false },
  depois: { adminGeral: true },
  ocorridoEm: agora,
});
