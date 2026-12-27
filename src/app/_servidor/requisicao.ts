import { isIP } from "node:net";
import { cookies, headers } from "next/headers";
import type { Requisicao } from "@/infra/container";

/** Quem escreve `x-forwarded-*` é a Vercel, que descarta o que vier do cliente, ou o próprio Next.js. */
export function lerCabecalhos(cabecalhos: Headers): Omit<Requisicao, "cookies"> {
  const primeiro = (nome: string) => cabecalhos.get(nome)?.split(",")[0].trim();
  const https = primeiro("x-forwarded-proto") === "https";
  const servidor = primeiro("x-forwarded-host") ?? cabecalhos.get("host") ?? "localhost";
  const ip = primeiro("x-forwarded-for");
  return { https, origem: `${https ? "https" : "http"}://${servidor}`, ip: ip && isIP(ip) ? ip : null };
}

/** De uma página ou action. */
export async function lerRequisicao(): Promise<Requisicao> {
  const armazem = await cookies();
  return {
    ...lerCabecalhos(await headers()),
    cookies: {
      ler: () => armazem.getAll(),
      gravar(novos) {
        try {
          for (const { name, value, options } of novos) armazem.set(name, value, options);
        } catch {
          // Páginas não gravam cookies; nelas, só a renovação da sessão tentaria, e o proxy já a fez.
        }
      },
    },
  };
}
