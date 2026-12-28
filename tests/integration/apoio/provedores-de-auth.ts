import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { lerEmail, type Email } from "@/core/domain/usuario";
import type { IAuthProvider } from "@/core/ports/auth-provider";
import { AuthSupabase } from "@/infra/cloud/auth-supabase";
import { AuthLocal } from "@/infra/local/auth-local";
import { codigosEnviados } from "@/infra/local/mensagens";
import { liberarPastaLocal } from "@/infra/local/trava-da-pasta";
import type { Requisicao } from "@/infra/requisicao";
import { iniciarGotrueFalso } from "./gotrue-falso";
import { abrirNavegador, type Navegador } from "./navegador";

/** Um provedor de login em funcionamento, com o que só o teste precisa saber dele. */
export interface ProvedorDeTeste {
  auth(navegador?: Navegador): IAuthProvider;
  emailNovo(): Email;
  /** O do último link enviado ao endereço, ou nulo. */
  codigoEnviado(email: Email): Promise<string | null>;
  encerrar(): Promise<unknown>;
}

const montar =
  <T extends IAuthProvider>(criar: (requisicao: Requisicao) => T) =>
  (navegador = abrirNavegador()): T =>
    criar(navegador.requisicao);

export async function provedorLocal() {
  const pasta = await mkdtemp(join(tmpdir(), "cde-contas-"));
  return {
    pasta,
    auth: montar((requisicao) => new AuthLocal(pasta, requisicao)),
    emailNovo: () => lerEmail(`${randomUUID()}@exemplo.com`),
    codigoEnviado: async (email: Email) => (await codigosEnviados(pasta, email)).at(-1) ?? null,
    async encerrar() {
      liberarPastaLocal(pasta);
      await rm(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  } satisfies ProvedorDeTeste & Record<string, unknown>;
}

export async function provedorSupabaseImitado() {
  const gotrue = await iniciarGotrueFalso();
  const acesso = { url: gotrue.url, chaveSecreta: "sb_secret_de-teste" };
  return {
    gotrue,
    auth: montar((requisicao) => new AuthSupabase(acesso, requisicao)),
    emailNovo: () => lerEmail(`${randomUUID()}@exemplo.com`),
    codigoEnviado: async (email: Email) => gotrue.enviados.findLast((envio) => envio.email === email)?.codigo ?? null,
    encerrar: gotrue.encerrar,
  } satisfies ProvedorDeTeste & Record<string, unknown>;
}

const { TEST_SUPABASE_URL, TEST_SUPABASE_SECRET_KEY, TEST_SUPABASE_EMAIL } = process.env;

/** Nulo sem as três variáveis. `TEST_SUPABASE_EMAIL` recebe os links, em endereços do tipo `voce+sufixo@`. */
export const abrirSupabaseReal =
  TEST_SUPABASE_URL && TEST_SUPABASE_SECRET_KEY && TEST_SUPABASE_EMAIL
    ? async (): Promise<ProvedorDeTeste> => {
        const acesso = { url: TEST_SUPABASE_URL, chaveSecreta: TEST_SUPABASE_SECRET_KEY };
        const { admin } = createClient(acesso.url, acesso.chaveSecreta, { auth: { persistSession: false } }).auth;
        const usados: Email[] = [];
        return {
          auth: montar((requisicao) => new AuthSupabase(acesso, requisicao)),
          emailNovo() {
            const email = lerEmail(TEST_SUPABASE_EMAIL.replace("@", `+${randomUUID().slice(0, 8)}@`));
            usados.push(email);
            return email;
          },
          // O teste não lê a caixa de entrada: pede ao Supabase um código novo, igual ao que ele enviaria.
          async codigoEnviado(email) {
            const { data } = await admin.generateLink({ type: "recovery", email });
            return data.properties?.hashed_token ?? null;
          },
          async encerrar() {
            for (const email of usados) {
              const { data } = await admin.generateLink({ type: "recovery", email });
              if (data.user) await admin.deleteUser(data.user.id);
            }
          },
        };
      }
    : null;
