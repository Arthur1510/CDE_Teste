/**
 * Falsos, mas no formato dos verdadeiros. O servidor do E2E os recebe como se fossem as chaves do R2, e nenhum pode
 * aparecer no que chega ao navegador. O modo local não os usa: nada sai deste computador.
 */
export const CHAVES_FALSAS_DO_R2 = {
  R2_ACCOUNT_ID: "5e471e1a5e471e1a5e471e1a5e471e1a",
  R2_ACCESS_KEY_ID: "sentinela-id-da-chave-7c1f",
  R2_SECRET_ACCESS_KEY: "sentinela-chave-secreta-9d2e",
  R2_BUCKET: "sentinela-bucket-4b8a",
} as const;

/** O que a Vercel mandaria em `Authorization`, ao chamar a rotina diária. */
export const SEGREDO_FALSO_DA_ROTINA = "sentinela-segredo-da-rotina-3e6b";
