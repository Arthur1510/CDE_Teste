import { conflito, invalido, naoEncontrado } from "./erros";

export const PAPEIS = ["COORDENADOR", "PROJETISTA", "OBRA", "LEITOR"] as const;
export type Papel = (typeof PAPEIS)[number];

type PapelComEquipe = "PROJETISTA";

/** O que a pessoa é no projeto: papel e, só quando ele exige, equipe. */
export type Funcao =
  | { readonly papel: PapelComEquipe; readonly equipeId: string }
  | { readonly papel: Exclude<Papel, PapelComEquipe>; readonly equipeId: null };

export type Membro = Funcao & {
  readonly id: string;
  readonly projetoId: string;
  readonly usuarioId: string;
  readonly desde: Date;
  readonly encerradoEm: Date | null;
};

export interface DescricaoDoPapel {
  /** Chama-se `valor`, e não `papel`, para a interface poder comparar a opção escolhida em um seletor. */
  readonly valor: Papel;
  readonly nome: string;
  readonly exigeEquipe: boolean;
  readonly resumo: string;
}

const DESCRICOES: Readonly<Record<Papel, Omit<DescricaoDoPapel, "valor">>> = {
  COORDENADOR: {
    nome: "Coordenador",
    exigeEquipe: false,
    resumo: "Configurar o projeto, organizar equipes e aprovar documentos. Vê tudo, inclusive o WIP de todas as equipes.",
  },
  PROJETISTA: {
    nome: "Projetista",
    exigeEquipe: true,
    resumo:
      "Enviar os documentos da própria equipe, submeter à aprovação e ver o que as outras equipes compartilharam.",
  },
  OBRA: {
    nome: "Obra",
    exigeEquipe: false,
    resumo: "Consultar e baixar o que foi publicado para a obra, e abrir RFIs.",
  },
  LEITOR: {
    nome: "Leitor",
    exigeEquipe: false,
    resumo: "Consultar e baixar os documentos publicados.",
  },
};

export const descreverPapel = (papel: Papel): DescricaoDoPapel => ({ valor: papel, ...DESCRICOES[papel] });

export const OPCOES_DE_PAPEL: readonly DescricaoDoPapel[] = PAPEIS.map(descreverPapel);

/** Aceita os valores crus de um formulário, em que "sem equipe" chega como texto vazio. */
export function lerFuncao(dados: { papel: string; equipeId?: string | null }): Funcao {
  const papel = PAPEIS.find((p) => p === dados.papel);
  if (!papel) throw invalido("Escolha um papel da lista.", "papel");

  const equipeId = dados.equipeId || null;
  if (papel === "PROJETISTA") {
    if (!equipeId) throw invalido("Escolha a equipe do projetista.", "equipeId");
    return { papel, equipeId };
  }
  if (equipeId) throw invalido("Só o projetista pertence a uma equipe.", "equipeId");
  return { papel, equipeId: null };
}

export const novoMembro = (
  dados: { projetoId: string; usuarioId: string; funcao: Funcao },
  agora: Date,
): Membro => ({
  id: crypto.randomUUID(),
  projetoId: dados.projetoId,
  usuarioId: dados.usuarioId,
  ...lerFuncao(dados.funcao),
  desde: agora,
  encerradoEm: null,
});

export function motivoParaManterCoordenador(membro: Membro, membrosDoProjeto: readonly Membro[]): string | null {
  if (membro.papel !== "COORDENADOR") return null;
  const haOutro = membrosDoProjeto.some(
    (outro) =>
      outro.id !== membro.id &&
      outro.projetoId === membro.projetoId &&
      outro.papel === "COORDENADOR" &&
      outro.encerradoEm === null,
  );
  return haOutro ? null : "O projeto precisa de ao menos um coordenador. Promova outra pessoa antes.";
}

/** `membrosDoProjeto` precisa ter sido lido depois de `IProjetoRepository.bloquear`. */
export function alterarFuncao(membro: Membro, funcao: Funcao, membrosDoProjeto: readonly Membro[]): Membro {
  if (membro.encerradoEm) throw naoEncontrado();
  const nova = lerFuncao(funcao);
  const motivo = nova.papel === membro.papel ? null : motivoParaManterCoordenador(membro, membrosDoProjeto);
  if (motivo) throw conflito(motivo, "papel");
  return { ...membro, ...nova };
}

/** `membrosDoProjeto` precisa ter sido lido depois de `IProjetoRepository.bloquear`. */
export function encerrarMembro(membro: Membro, membrosDoProjeto: readonly Membro[], agora: Date): Membro {
  if (membro.encerradoEm) throw naoEncontrado();
  const motivo = motivoParaManterCoordenador(membro, membrosDoProjeto);
  if (motivo) throw conflito(motivo);
  return { ...membro, encerradoEm: agora };
}
