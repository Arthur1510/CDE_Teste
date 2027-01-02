import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Email } from "@/core/domain/usuario";

const pastaDeMensagens = (pastaLocal: string) => join(pastaLocal, "emails");

export async function gravarMensagem(
  pastaLocal: string,
  { para, assunto, texto }: { para: Email; assunto: string; texto: string },
): Promise<void> {
  const pasta = pastaDeMensagens(pastaLocal);
  await mkdir(pasta, { recursive: true });
  // O relógio do processo desempata mensagens do mesmo milissegundo, para a ordem dos nomes ser a de envio.
  const nome = `${Date.now()}-${String(process.hrtime.bigint()).padStart(20, "0")}.txt`;
  // Uma quebra de linha no assunto criaria outro cabeçalho; no SMTP, o nodemailer já a troca por espaço.
  const assuntoEmUmaLinha = assunto.replace(/\s+/g, " ");
  await writeFile(join(pasta, nome), `Para: ${para}\nAssunto: ${assuntoEmUmaLinha}\n\n${texto}\n`, { mode: 0o600 });
}

/** O texto é o mesmo para conta nova e existente. */
export const enviarLinkDeSenha = (
  pastaLocal: string,
  { para, origem, codigo }: { para: Email; origem: string; codigo: string },
): Promise<void> =>
  gravarMensagem(pastaLocal, {
    para,
    assunto: "CDE: crie a sua senha",
    texto: [
      "Alguém pediu acesso ao CDE com este e-mail. Se foi você, abra o link e crie a sua senha.",
      "Se não foi, ignore esta mensagem.",
      "",
      `${origem}/confirmar?codigo=${codigo}`,
    ].join("\n"),
  });

export async function codigosEnviados(pastaLocal: string, para: string): Promise<string[]> {
  const pasta = pastaDeMensagens(pastaLocal);
  const nomes = await readdir(pasta).catch(() => []);
  const textos = await Promise.all(nomes.sort().map((nome) => readFile(join(pasta, nome), "utf8")));
  return textos
    .filter((texto) => texto.startsWith(`Para: ${para}\n`))
    .flatMap((texto) => /codigo=([\w-]+)/.exec(texto)?.[1] ?? []);
}
