import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Email } from "@/core/domain/usuario";

const pastaDeMensagens = (pastaLocal: string) => join(pastaLocal, "emails");

/** O texto é o mesmo para conta nova e existente. */
export async function enviarLinkDeSenha(
  pastaLocal: string,
  { para, origem, codigo }: { para: Email; origem: string; codigo: string },
): Promise<void> {
  const pasta = pastaDeMensagens(pastaLocal);
  await mkdir(pasta, { recursive: true });
  // O relógio do processo desempata mensagens do mesmo milissegundo, para a ordem dos nomes ser a de envio.
  const nome = `${Date.now()}-${String(process.hrtime.bigint()).padStart(20, "0")}.txt`;
  await writeFile(
    join(pasta, nome),
    [
      `Para: ${para}`,
      "Assunto: CDE: crie a sua senha",
      "",
      "Alguém pediu acesso ao CDE com este e-mail. Se foi você, abra o link e crie a sua senha.",
      "Se não foi, ignore esta mensagem.",
      "",
      `${origem}/confirmar?codigo=${codigo}`,
      "",
    ].join("\n"),
    { mode: 0o600 },
  );
}

export async function codigosEnviados(pastaLocal: string, para: string): Promise<string[]> {
  const pasta = pastaDeMensagens(pastaLocal);
  const nomes = await readdir(pasta).catch(() => []);
  const textos = await Promise.all(nomes.sort().map((nome) => readFile(join(pasta, nome), "utf8")));
  return textos
    .filter((texto) => texto.startsWith(`Para: ${para}\n`))
    .flatMap((texto) => /codigo=([\w-]+)/.exec(texto)?.[1] ?? []);
}
