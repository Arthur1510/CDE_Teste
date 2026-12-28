import type { Papel } from "@/core/domain/membro";

export interface UsuarioDeTeste {
  readonly nome: string;
  readonly email: string;
  /** Texto do atalho em `/entrar`. */
  readonly descricao: string;
}

type Participante = UsuarioDeTeste & { readonly papel: Papel; readonly equipe?: string };

/** Só existem em pastas locais semeadas por `npm run db:semear`; o modo de nuvem nunca as consulta. */
export const SENHA_DE_TESTE = "senha-de-teste";

export const ADMINISTRADOR_DE_TESTE: UsuarioDeTeste = {
  nome: "Alice Administradora",
  email: "admin@teste.local",
  descricao: "Administrador geral",
};

export const PROJETO_DE_TESTE = { codigo: "RIA", nome: "Residencial Ipê Amarelo" };

export const EQUIPES_DE_TESTE: readonly { nome: string; disciplinas: readonly string[] }[] = [
  { nome: "Arquitetura", disciplinas: ["ARQ"] },
  { nome: "Estrutura", disciplinas: ["EST", "FUN"] },
  { nome: "Hidrossanitário", disciplinas: ["HID", "INC"] },
  { nome: "Elétrica", disciplinas: ["ELE"] },
  { nome: "Paisagismo", disciplinas: ["PAI"] },
];

export const PARTICIPANTES_DE_TESTE: readonly Participante[] = [
  { nome: "Rafael Coordenador", email: "coordenador@teste.local", descricao: "Coordenador", papel: "COORDENADOR" },
  ...EQUIPES_DE_TESTE.map(({ nome, disciplinas }) => ({
    nome: `Projetista de ${nome}`,
    email: `projetista.${disciplinas[0].toLowerCase()}@teste.local`,
    descricao: `Projetista · ${nome}`,
    papel: "PROJETISTA" as const,
    equipe: nome,
  })),
  { nome: "Otávio da Obra", email: "obra@teste.local", descricao: "Obra", papel: "OBRA" },
  { nome: "Lia Leitora", email: "leitor@teste.local", descricao: "Leitor", papel: "LEITOR" },
];

export const USUARIOS_DE_TESTE: readonly UsuarioDeTeste[] = [ADMINISTRADOR_DE_TESTE, ...PARTICIPANTES_DE_TESTE];
