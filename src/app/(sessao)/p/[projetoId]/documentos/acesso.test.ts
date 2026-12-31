import { describe, expect, it } from "vitest";
import type { AcessoDaPasta, DestinatarioPossivel, LiberacaoVisivel } from "@/core/use-cases/acesso-a-pasta";
import { mostrarAcesso } from "./acesso";

const PODE = { remover: { permitida: true, motivoDoBloqueio: null } };
const equipe: DestinatarioPossivel = { tipo: "EQUIPE", id: "e1", nome: "Estrutura", papel: null, equipe: null, email: null };
const pessoa: DestinatarioPossivel = {
  tipo: "MEMBRO",
  id: "m1",
  nome: "Ana",
  papel: "Projetista",
  equipe: "Arquitetura",
  email: "ana@exemplo.com",
};
const liberacao = (mudancas: Partial<LiberacaoVisivel> = {}): LiberacaoVisivel => ({
  id: "l1",
  para: equipe,
  estados: ["WIP"],
  ultimoDia: null,
  situacao: "VALIDA",
  herdadaDe: null,
  allowedActions: PODE,
  ...mudancas,
});
const mostrar = (mudancas: Partial<AcessoDaPasta> = {}) =>
  mostrarAcesso({ peloPapel: [], liberacoes: [], destinatarios: [], ...mudancas });

describe("o painel de acesso à pasta (C72)", () => {
  it("diz tudo o que cada papel vê, também o Arquivado, em quais fases e quem não vê nada", () => {
    const { peloPapel } = mostrar({
      peloPapel: [
        { quem: "COORDENACAO", equipe: null, estados: ["WIP", "COMPARTILHADO", "PUBLICADO", "ARQUIVADO"], soNasFases: null },
        { quem: "EQUIPE", equipe: "Arquitetura", estados: ["WIP"], soNasFases: null },
        { quem: "OUTRAS_EQUIPES", equipe: null, estados: ["COMPARTILHADO", "PUBLICADO"], soNasFases: null },
        { quem: "LEITORES", equipe: null, estados: [], soNasFases: null },
        { quem: "OBRA", equipe: null, estados: ["PUBLICADO"], soNasFases: ["Executivo", "Liberado para obra"] },
      ],
    });
    expect(peloPapel).toEqual([
      { quem: "Coordenação", oQueVe: "WIP, Compartilhado, Publicado e Arquivado" },
      { quem: "Equipe Arquitetura", oQueVe: "WIP" },
      { quem: "Outras equipes", oQueVe: "Compartilhado e Publicado" },
      { quem: "Leitores", oQueVe: "Nada" },
      { quem: "Obra", oQueVe: "Publicado, só em Executivo e Liberado para obra" },
    ]);
  });

  it("sem equipe na disciplina, não há “outras”", () => {
    const outras = { quem: "OUTRAS_EQUIPES", equipe: null, estados: ["PUBLICADO"], soNasFases: null } as const;
    expect(mostrar({ peloPapel: [outras] }).peloPapel[0].quem).toBe("Todas as equipes");
  });

  it("cada liberação diz até quando, se venceu e de onde veio; o dia não muda com o fuso", () => {
    const { liberacoes } = mostrar({
      liberacoes: [
        liberacao(),
        liberacao({ id: "l2", para: pessoa, estados: ["WIP", "COMPARTILHADO"], ultimoDia: "2027-01-01", situacao: "VENCIDA" }),
        liberacao({ id: "l3", herdadaDe: { nivel: "FASE", nome: "Executivo" } }),
      ],
    });
    expect(liberacoes).toMatchObject([
      { quem: "Equipe Estrutura", detalhe: "", estados: "WIP", prazo: "sem prazo", vencida: false, herdadaDe: null },
      {
        quem: "Ana",
        detalhe: "Projetista · Equipe Arquitetura · ana@exemplo.com",
        estados: "WIP e Compartilhado",
        prazo: "até 01/01/2027",
        vencida: true,
      },
      { herdadaDe: "a fase Executivo" },
    ]);
  });

  it("nomes de pessoas, equipes e subpastas não invertem a direção do texto (C70)", () => {
    const nome = "x\u202Ey";
    const tela = mostrar({
      peloPapel: [{ quem: "EQUIPE", equipe: nome, estados: ["WIP"], soNasFases: null }],
      liberacoes: [liberacao({ para: { ...pessoa, nome, equipe: nome, email: nome }, herdadaDe: { nivel: "SUBPASTA", nome } })],
      destinatarios: [{ ...pessoa, nome, equipe: nome, email: nome }],
    });
    expect(JSON.stringify(tela)).not.toContain("\u202E");
  });
});
