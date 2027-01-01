import type { Membro } from "@/core/domain/membro";
import { podeVerApontamentos, vinculoAtivo, type AcessoAoProjeto } from "@/core/domain/policies";
import { escopoDeApontamentos, type EscopoDeApontamentos } from "@/core/domain/visibilidade";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { acessarProjeto, type Contexto } from "./contexto";

/**
 * Contador do menu `Apontamentos` para a pessoa no projeto:
 * `ABERTO`/`EM_ANDAMENTO` sob sua responsabilidade + `RESOLVIDO` criados por ela, dentro do escopo.
 * Nulo quando não há pendências ou para quem não vê apontamentos (`OBRA`, `LEITOR`, `adminGeral` não membro).
 */
export async function contarApontamentosDoMenu(
  { projetos, apontamentos }: Repositorios,
  acesso: AcessoAoProjeto,
): Promise<number | null> {
  if (!podeVerApontamentos(acesso)) return null;
  const membro = vinculoAtivo(acesso)!;
  const disciplinas = membro.papel === "PROJETISTA" ? await projetos.disciplinas(acesso.projetoId) : [];
  const escopo = escopoDeApontamentos(membro, disciplinas);
  const total = await apontamentos.contarPendentes(escopo, acesso.usuario.id);
  return total > 0 ? total : null;
}

/**
 * Conta os apontamentos pendentes da pessoa no projeto; retorna `0` para quem não tem acesso
 * (ou se o projeto não existe).
 */
export const contarApontamentosPendentes = (
  contexto: Contexto,
  { projetoId }: { readonly projetoId: string },
): Promise<number> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos } = repositorios;
    const usuario = await repositorios.usuarios.porIdentidade(contexto.identidade);
    if (!usuario) {
      // Delega a `acessarProjeto` para manter o comportamento uniforme de `NAO_AUTENTICADO`.
      await acessarProjeto(repositorios, contexto, projetoId);
      return 0;
    }
    const projeto = await projetos.porId(projetoId);
    if (!projeto) return 0;
    const membro = await projetos.membroAtivo(projeto.id, usuario.id);
    const total = await contarApontamentosDoMenu(repositorios, { usuario, projetoId: projeto.id, membro });
    return total ?? 0;
  });

const membroAtivo = (membro: Membro | null): membro is Membro => membro !== null && membro.encerradoEm === null;

/**
 * Conta pendentes por `projetoId` para `Meus projetos`.
 * Só projetos onde a pessoa é `COORDENADOR` ou `PROJETISTA` ativo aparecem no mapa.
 */
export async function contarApontamentosPendentesPorProjeto(
  { projetos, apontamentos }: Repositorios,
  usuarioId: string,
  vinculos: readonly { readonly projetoId: string; readonly membro: Membro | null }[],
): Promise<ReadonlyMap<string, number>> {
  const elegiveis = vinculos.filter(
    ({ membro }) => membroAtivo(membro) && (membro.papel === "COORDENADOR" || membro.papel === "PROJETISTA"),
  );
  if (elegiveis.length === 0) return new Map();

  const escopos: EscopoDeApontamentos[] = await Promise.all(
    elegiveis.map(async ({ projetoId, membro }) => {
      const ativo = membro!;
      const disciplinas = ativo.papel === "PROJETISTA" ? await projetos.disciplinas(projetoId) : [];
      return escopoDeApontamentos(ativo, disciplinas);
    }),
  );

  const contagens = await apontamentos.contarPendentesPorProjeto(escopos, usuarioId);
  return new Map(elegiveis.map(({ projetoId }) => [projetoId, contagens.get(projetoId) ?? 0]));
}
