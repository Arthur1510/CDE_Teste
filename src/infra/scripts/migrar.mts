import { ConfiguracaoInvalida, lerConfig, lerUrlDeMigracao } from "../config";
import { abrirBancoLocal, fecharBancoLocal } from "../db/conexao-local";
import { migrarBancoNuvem } from "../db/conexao-nuvem";
import { PastaLocalEmUso } from "../local/trava-da-pasta";

try {
  const config = lerConfig(process.env);
  if (config.runtime === "local") {
    await abrirBancoLocal(config.pastaLocal);
    await fecharBancoLocal(config.pastaLocal);
  } else {
    await migrarBancoNuvem(lerUrlDeMigracao(process.env));
  }
  console.log("Migrações aplicadas.");
} catch (erro) {
  if (!(erro instanceof ConfiguracaoInvalida || erro instanceof PastaLocalEmUso)) throw erro;
  console.error(erro.message);
  process.exitCode = 1;
}
