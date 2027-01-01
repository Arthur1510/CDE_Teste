import type { PGlite } from "@electric-sql/pglite";

/**
 * O cenário cria as contas com o repositório de hoje, que cita `usuario.resumo_por_email` (F05). Em um banco parado
 * antes dela, a coluna existe só durante a montagem, e a migração em teste a encontra ausente, como na vida real.
 */
export async function montarEmBancoAntigo(pglite: PGlite, montar: () => Promise<void>): Promise<void> {
  await pglite.exec("ALTER TABLE cde.usuario ADD COLUMN resumo_por_email boolean NOT NULL DEFAULT true");
  await montar();
  await pglite.exec("ALTER TABLE cde.usuario DROP COLUMN resumo_por_email");
}
