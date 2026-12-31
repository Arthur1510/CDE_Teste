import { and, asc, desc, eq, inArray, isNull, lt, or, sql, type InferSelectModel } from "drizzle-orm";
import type { Convite, HashDoToken } from "@/core/domain/convite";
import type { Disciplina } from "@/core/domain/disciplina";
import type { Equipe } from "@/core/domain/equipe";
import type { EstruturaPastas } from "@/core/domain/estrutura-pastas";
import { FASES, type Fase } from "@/core/domain/fase";
import type { DestinatarioDaLiberacao, LiberacaoPasta } from "@/core/domain/liberacao-pasta";
import type { Funcao, Membro } from "@/core/domain/membro";
import { identificarDefinicao, type PadraoNomenclatura } from "@/core/domain/padrao-nomenclatura";
import type { Projeto } from "@/core/domain/projeto";
import type { Email } from "@/core/domain/usuario";
import type { IProjetoRepository, MembroComPessoa, ProjetoComVinculo } from "@/core/ports/projeto-repository";
import type { Banco } from "../banco";
import { idValido } from "../id-valido";
import {
  convite as tabelaDeConvites,
  disciplina as tabelaDeDisciplinas,
  equipe as tabelaDeEquipes,
  membro as tabelaDeMembros,
  projeto as tabelaDeProjetos,
  usuario as tabelaDeUsuarios,
} from "../schema/f00-fundacao";
import {
  disciplinaFase as tabelaDeFases,
  estruturaPastas as tabelaDeEstruturas,
  padraoNomenclatura as tabelaDePadroes,
} from "../schema/f01-nomenclatura";
import { liberacaoPasta as tabelaDeLiberacoes } from "../schema/f02-documentos";

/** Papel e equipe coerentes são garantidos por `CHECK`; o tipo da linha não sabe disso. */
const lerMembro = (linha: InferSelectModel<typeof tabelaDeMembros>) =>
  linha as typeof linha & Funcao satisfies Membro;

const lerConvite = (linha: InferSelectModel<typeof tabelaDeConvites>) =>
  linha as typeof linha & Funcao & { email: Email; tokenHash: HashDoToken } satisfies Convite;

/** Um `CHECK` garante que só um dos dois está preenchido. */
const lerDestinatario = (equipeId: string | null, membroId: string | null): DestinatarioDaLiberacao =>
  equipeId === null ? { tipo: "MEMBRO", id: membroId! } : { tipo: "EQUIPE", id: equipeId };

const COLUNAS_DA_EQUIPE = {
  id: tabelaDeEquipes.id,
  projetoId: tabelaDeEquipes.projetoId,
  nome: tabelaDeEquipes.nome,
};

const lerPadrao = (linha: InferSelectModel<typeof tabelaDePadroes>): PadraoNomenclatura => ({
  ...linha,
  definicao: identificarDefinicao(linha.definicao),
});

/** O banco devolve as fases em qualquer ordem. */
const emOrdem = (fases: readonly Fase[]) => FASES.filter((fase) => fases.includes(fase));

export class ProjetoRepository implements IProjetoRepository {
  constructor(private readonly banco: Banco) {}

  async porId(projetoId: string): Promise<Projeto | null> {
    if (!idValido(projetoId)) return null;
    const [projeto] = await this.banco.select().from(tabelaDeProjetos).where(eq(tabelaDeProjetos.id, projetoId));
    return projeto ?? null;
  }

  bloquear(projetoId: string): Promise<Projeto | null> {
    return this.travar(projetoId, "update");
  }

  bloquearParaEnvio(projetoId: string): Promise<Projeto | null> {
    return this.travar(projetoId, "share");
  }

  async listar(usuarioId: string, alcance: "VINCULADOS" | "TODOS"): Promise<ProjetoComVinculo[]> {
    const linhas = await this.banco
      .select({ projeto: tabelaDeProjetos, membro: tabelaDeMembros, equipe: COLUNAS_DA_EQUIPE })
      .from(tabelaDeProjetos)
      .leftJoin(
        tabelaDeMembros,
        and(
          eq(tabelaDeMembros.projetoId, tabelaDeProjetos.id),
          eq(tabelaDeMembros.usuarioId, usuarioId),
          isNull(tabelaDeMembros.encerradoEm),
        ),
      )
      .leftJoin(tabelaDeEquipes, eq(tabelaDeEquipes.id, tabelaDeMembros.equipeId))
      .where(alcance === "VINCULADOS" ? sql`${tabelaDeMembros.id} is not null` : undefined)
      .orderBy(asc(tabelaDeProjetos.nome), asc(tabelaDeProjetos.codigo));
    return linhas.map(({ projeto, membro, equipe }) => ({ projeto, membro: membro && lerMembro(membro), equipe }));
  }

  async salvar(projeto: Projeto): Promise<void> {
    const { codigo, nome, formatosAceitos } = projeto;
    await this.banco
      .insert(tabelaDeProjetos)
      .values(projeto)
      .onConflictDoUpdate({ target: tabelaDeProjetos.id, set: { codigo, nome, formatosAceitos } });
  }

  disciplinas(projetoId: string): Promise<Disciplina[]> {
    return this.banco
      .select()
      .from(tabelaDeDisciplinas)
      .where(eq(tabelaDeDisciplinas.projetoId, projetoId))
      .orderBy(asc(tabelaDeDisciplinas.codigo));
  }

  async salvarDisciplinas(disciplinas: readonly Disciplina[]): Promise<void> {
    if (disciplinas.length === 0) return;
    await this.banco
      .insert(tabelaDeDisciplinas)
      .values([...disciplinas])
      .onConflictDoUpdate({
        target: tabelaDeDisciplinas.id,
        set: {
          codigo: sql`excluded.codigo`,
          nome: sql`excluded.nome`,
          equipeId: sql`excluded.equipe_id`,
        },
      });
  }

  async excluirDisciplina({ id }: Disciplina): Promise<void> {
    await this.banco.delete(tabelaDeDisciplinas).where(eq(tabelaDeDisciplinas.id, id));
  }

  async padrao(projetoId: string): Promise<PadraoNomenclatura> {
    const [padrao] = await this.banco
      .select()
      .from(tabelaDePadroes)
      .where(eq(tabelaDePadroes.projetoId, projetoId))
      .orderBy(desc(tabelaDePadroes.versao))
      .limit(1);
    if (!padrao) throw new Error(`O projeto ${projetoId} não tem padrão de nomes.`);
    return lerPadrao(padrao);
  }

  async padroesAnteriores({ projetoId, versao }: PadraoNomenclatura): Promise<PadraoNomenclatura[]> {
    const linhas = await this.banco
      .select()
      .from(tabelaDePadroes)
      .where(and(eq(tabelaDePadroes.projetoId, projetoId), lt(tabelaDePadroes.versao, versao)))
      .orderBy(asc(tabelaDePadroes.versao));
    return linhas.map(lerPadrao);
  }

  async acrescentarPadrao(padrao: PadraoNomenclatura): Promise<void> {
    await this.banco.insert(tabelaDePadroes).values(padrao);
  }

  async estrutura(projetoId: string): Promise<EstruturaPastas> {
    const [estrutura] = await this.banco
      .select()
      .from(tabelaDeEstruturas)
      .where(eq(tabelaDeEstruturas.projetoId, projetoId));
    if (!estrutura) throw new Error(`O projeto ${projetoId} não tem estrutura de pastas.`);

    const linhas = await this.banco.select().from(tabelaDeFases).where(eq(tabelaDeFases.projetoId, projetoId));
    const porDisciplina = Map.groupBy(linhas, ({ disciplinaId }) => disciplinaId);
    return {
      ...estrutura,
      fasesDaObra: emOrdem(estrutura.fasesDaObra),
      fasesPorDisciplina: Object.fromEntries(
        [...porDisciplina].map(([disciplinaId, doPar]) => [disciplinaId, emOrdem(doPar.map(({ fase }) => fase))]),
      ),
    };
  }

  async salvarEstrutura({ fasesPorDisciplina, ...estrutura }: EstruturaPastas): Promise<void> {
    const { projetoId, versao, ordem } = estrutura;
    const fasesDaObra = [...estrutura.fasesDaObra];
    await this.banco
      .insert(tabelaDeEstruturas)
      .values({ projetoId, versao, ordem, fasesDaObra })
      .onConflictDoUpdate({ target: tabelaDeEstruturas.projetoId, set: { versao, ordem, fasesDaObra } });

    // Só o que mudou: apagar a linha de uma fase leva junto as subpastas e as liberações dela.
    const gravadas = await this.banco.select().from(tabelaDeFases).where(eq(tabelaDeFases.projetoId, projetoId));
    const desmarcadas = gravadas.filter(({ disciplinaId, fase }) => !fasesPorDisciplina[disciplinaId]?.includes(fase));
    if (desmarcadas.length > 0) {
      const linha = ({ disciplinaId, fase }: (typeof desmarcadas)[number]) =>
        and(eq(tabelaDeFases.disciplinaId, disciplinaId), eq(tabelaDeFases.fase, fase));
      await this.banco.delete(tabelaDeFases).where(or(...desmarcadas.map(linha)));
    }
    const marcadas = Object.entries(fasesPorDisciplina).flatMap(([disciplinaId, fases]) =>
      fases.map((fase) => ({ projetoId, disciplinaId, fase })),
    );
    if (marcadas.length > 0) await this.banco.insert(tabelaDeFases).values(marcadas).onConflictDoNothing();
  }

  equipes(projetoId: string): Promise<Equipe[]> {
    return this.banco
      .select(COLUNAS_DA_EQUIPE)
      .from(tabelaDeEquipes)
      .where(and(eq(tabelaDeEquipes.projetoId, projetoId), isNull(tabelaDeEquipes.encerradaEm)))
      .orderBy(asc(tabelaDeEquipes.nome));
  }

  async salvarEquipe(equipe: Equipe): Promise<void> {
    await this.banco
      .insert(tabelaDeEquipes)
      .values(equipe)
      .onConflictDoUpdate({ target: tabelaDeEquipes.id, set: { nome: equipe.nome } });
  }

  async excluirEquipe(equipe: Equipe, agora: Date): Promise<void> {
    await this.banco
      .update(tabelaDeDisciplinas)
      .set({ equipeId: null })
      .where(eq(tabelaDeDisciplinas.equipeId, equipe.id));
    await this.banco.update(tabelaDeEquipes).set({ encerradaEm: agora }).where(eq(tabelaDeEquipes.id, equipe.id));
  }

  async membroAtivo(projetoId: string, usuarioId: string): Promise<Membro | null> {
    const [membro] = await this.banco
      .select()
      .from(tabelaDeMembros)
      .where(
        and(
          eq(tabelaDeMembros.projetoId, projetoId),
          eq(tabelaDeMembros.usuarioId, usuarioId),
          isNull(tabelaDeMembros.encerradoEm),
        ),
      );
    return membro ? lerMembro(membro) : null;
  }

  async membrosAtivos(projetoId: string): Promise<MembroComPessoa[]> {
    const linhas = await this.banco
      .select({
        membro: tabelaDeMembros,
        pessoa: { nome: tabelaDeUsuarios.nome, email: sql<Email>`${tabelaDeUsuarios.email}` },
      })
      .from(tabelaDeMembros)
      .innerJoin(tabelaDeUsuarios, eq(tabelaDeUsuarios.id, tabelaDeMembros.usuarioId))
      .where(and(eq(tabelaDeMembros.projetoId, projetoId), isNull(tabelaDeMembros.encerradoEm)))
      .orderBy(asc(tabelaDeUsuarios.nome), asc(tabelaDeUsuarios.email));
    return linhas.map(({ membro, pessoa }) => ({ membro: lerMembro(membro), pessoa }));
  }

  async salvarMembro(membro: Membro): Promise<void> {
    const { papel, equipeId, encerradoEm } = membro;
    await this.banco
      .insert(tabelaDeMembros)
      .values(membro)
      .onConflictDoUpdate({ target: tabelaDeMembros.id, set: { papel, equipeId, encerradoEm } });
  }

  async liberacoes(projetoId: string): Promise<LiberacaoPasta[]> {
    const linhas = await this.banco
      .select()
      .from(tabelaDeLiberacoes)
      .where(and(eq(tabelaDeLiberacoes.projetoId, projetoId), isNull(tabelaDeLiberacoes.encerradaEm)))
      .orderBy(asc(tabelaDeLiberacoes.criadaEm), asc(tabelaDeLiberacoes.id));
    return linhas.map(({ equipeId, membroId, ...liberacao }) => ({
      ...liberacao,
      para: lerDestinatario(equipeId, membroId),
    }));
  }

  async salvarLiberacao({ para, ...liberacao }: LiberacaoPasta): Promise<void> {
    await this.banco
      .insert(tabelaDeLiberacoes)
      .values({
        ...liberacao,
        equipeId: para.tipo === "EQUIPE" ? para.id : null,
        membroId: para.tipo === "MEMBRO" ? para.id : null,
      })
      .onConflictDoUpdate({ target: tabelaDeLiberacoes.id, set: { encerradaEm: liberacao.encerradaEm } });
  }

  async convitesPendentes(projetoId: string): Promise<Convite[]> {
    const linhas = await this.banco
      .select()
      .from(tabelaDeConvites)
      .where(and(eq(tabelaDeConvites.projetoId, projetoId), eq(tabelaDeConvites.situacao, "PENDENTE")))
      .orderBy(asc(tabelaDeConvites.email));
    return linhas.map(lerConvite);
  }

  async convitePorHash(hash: HashDoToken): Promise<Convite | null> {
    const [linha] = await this.banco.select().from(tabelaDeConvites).where(eq(tabelaDeConvites.tokenHash, hash));
    return linha ? lerConvite(linha) : null;
  }

  async bloquearConvitePorHash(hash: HashDoToken): Promise<Convite | null> {
    const [linha] = await this.banco
      .select()
      .from(tabelaDeConvites)
      .where(eq(tabelaDeConvites.tokenHash, hash))
      .for("update");
    return linha ? lerConvite(linha) : null;
  }

  async bloquearConvite(projetoId: string, conviteId: string): Promise<Convite | null> {
    if (!idValido(conviteId)) return null;
    const [linha] = await this.banco
      .select()
      .from(tabelaDeConvites)
      .where(and(eq(tabelaDeConvites.projetoId, projetoId), eq(tabelaDeConvites.id, conviteId)))
      .for("update");
    return linha ? lerConvite(linha) : null;
  }

  async bloquearConvitesPendentesDoEmail(email: Email): Promise<Convite[]> {
    const doEmail = and(eq(tabelaDeConvites.email, email), eq(tabelaDeConvites.situacao, "PENDENTE"));
    const projetos = await this.banco
      .select({ id: tabelaDeProjetos.id })
      .from(tabelaDeProjetos)
      .where(
        inArray(
          tabelaDeProjetos.id,
          this.banco.select({ id: tabelaDeConvites.projetoId }).from(tabelaDeConvites).where(doEmail),
        ),
      )
      .orderBy(asc(tabelaDeProjetos.id))
      .for("update");
    if (projetos.length === 0) return [];

    const linhas = await this.banco
      .select()
      .from(tabelaDeConvites)
      .where(
        and(
          doEmail,
          // Um convite criado depois da consulta acima é de um projeto que não está travado.
          inArray(
            tabelaDeConvites.projetoId,
            projetos.map(({ id }) => id),
          ),
        ),
      )
      .orderBy(asc(tabelaDeConvites.id))
      .for("update");
    return linhas.map(lerConvite);
  }

  async salvarConvite(convite: Convite): Promise<void> {
    const { tokenHash, situacao, validoAte } = convite;
    await this.banco
      .insert(tabelaDeConvites)
      .values(convite)
      .onConflictDoUpdate({ target: tabelaDeConvites.id, set: { tokenHash, situacao, validoAte } });
  }

  private async travar(projetoId: string, forca: "update" | "share"): Promise<Projeto | null> {
    if (!idValido(projetoId)) return null;
    const [projeto] = await this.banco
      .select()
      .from(tabelaDeProjetos)
      .where(eq(tabelaDeProjetos.id, projetoId))
      .for(forca);
    return projeto ?? null;
  }
}
