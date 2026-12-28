import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres, { type Sql } from "postgres";
import { MIGRACOES } from "./banco";

const SEGUNDOS_ATE_LIBERAR_CONEXAO_OCIOSA = 20;

/** Uma por processo. `url` é a do pooler em modo transação, que não aceita *prepared statements*. */
export function abrirBancoNuvem(url: string): Sql {
  // Sem isto, a senha e os dados iriam em texto aberto: o endereço que o Supabase fornece não pede TLS.
  const tls = new URL(url).searchParams.has("sslmode") ? {} : { ssl: "require" as const };
  return postgres(url, { prepare: false, idle_timeout: SEGUNDOS_ATE_LIBERAR_CONEXAO_OCIOSA, ...tls });
}

/** `url` é a da conexão direta, e não a do pooler em modo transação. */
export async function migrarBancoNuvem(url: string): Promise<void> {
  const conexao = abrirBancoNuvem(url);
  try {
    await migrate(drizzle(conexao), MIGRACOES);
  } finally {
    await conexao.end();
  }
}
