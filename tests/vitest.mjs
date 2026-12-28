import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

const NUVEM_DE_TESTE = ["TEST_SUPABASE_URL", "TEST_SUPABASE_SECRET_KEY", "TEST_SUPABASE_EMAIL"];
// Aqui, e não no teste: o Vitest omite o que um arquivo aprovado escreve quando quem o executa é um agente.
if (process.argv.includes("integration") && !NUVEM_DE_TESTE.every((nome) => process.env[nome])) {
  console.warn(`AVISO: a bateria de login NÃO roda contra um Supabase real (C52) sem ${NUVEM_DE_TESTE.join(", ")}.`);
}

// Terminais do Windows podem abrir a pasta como `c:\`, e o Vitest usa `C:\`: sem igualar a letra,
// ele é carregado duas vezes e todos os testes falham com "reading 'config'".
process.chdir(realpathSync.native("."));
await import(pathToFileURL(realpathSync.native("node_modules/vitest/vitest.mjs")).href);
