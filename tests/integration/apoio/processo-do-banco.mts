import { abrirBancoLocal } from "../../../src/infra/db/conexao-local";

/** Faz as vezes de uma execução da aplicação: abre o banco, grava ou lê, avisa e continua viva até ser encerrada. */
const [pasta, texto] = process.argv.slice(2);

const banco = await abrirBancoLocal(pasta);
await banco.exec("CREATE TABLE IF NOT EXISTS anotacao (texto text NOT NULL)");
if (texto) await banco.query("INSERT INTO anotacao (texto) VALUES ($1)", [texto]);

const { rows } = await banco.query<{ texto: string }>("SELECT texto FROM anotacao");
process.send?.(rows.map((linha) => linha.texto));

setInterval(() => undefined, 1_000);
