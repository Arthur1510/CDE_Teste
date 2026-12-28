import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * Imita, em memória, as rotas do Supabase Auth que o adapter usa, com o comportamento lido no código aberto
 * dele (github.com/supabase/auth). Prova o adapter contra esse modelo, e não contra o serviço: isso é o C52.
 */
interface ContaFalsa {
  readonly id: string;
  readonly email: string;
  senha: string;
  confirmada: boolean;
  readonly user_metadata: Record<string, unknown>;
  codigo: string | null;
  sessoes: Map<string, string>;
}

export interface Chamada {
  readonly rota: string;
  readonly cabecalhos: IncomingMessage["headers"];
  readonly corpo: Record<string, unknown>;
}

type Resposta = readonly [status: number, corpo?: unknown];

const TAMANHO_MAXIMO_DA_SENHA = 72;
const VALIDADE_DO_TOKEN_EM_S = 3600;

const erro = (status: number, code: string): Resposta => [status, { code, message: `mensagem de ${code}` }];
const base64url = (valor: unknown) => Buffer.from(JSON.stringify(valor)).toString("base64url");

export async function iniciarGotrueFalso() {
  const contas = new Map<string, ContaFalsa>();
  const chamadas: Chamada[] = [];
  const enviados: { email: string; codigo: string }[] = [];
  /** Próxima resposta de uma rota, no lugar da normal. */
  const falhas = new Map<string, Resposta>();

  const mostrar = ({ id, email, user_metadata, confirmada }: ContaFalsa) => ({
    id,
    email,
    aud: "authenticated",
    user_metadata,
    app_metadata: {},
    email_confirmed_at: confirmada ? new Date().toISOString() : undefined,
    created_at: new Date().toISOString(),
  });

  function abrirSessao(conta: ContaFalsa, sessaoId: string = randomUUID()): Resposta {
    const exp = Math.floor(Date.now() / 1000) + VALIDADE_DO_TOKEN_EM_S;
    const token = [{ alg: "HS256", typ: "JWT" }, { sub: conta.id, session_id: sessaoId, exp, n: randomUUID() }];
    const refresh = randomUUID();
    conta.sessoes.set(sessaoId, refresh);
    return [
      200,
      {
        access_token: [...token.map(base64url), Buffer.from("assinatura").toString("base64url")].join("."),
        refresh_token: refresh,
        token_type: "bearer",
        expires_in: VALIDADE_DO_TOKEN_EM_S,
        expires_at: exp,
        user: mostrar(conta),
      },
    ];
  }

  function autenticar(cabecalhos: IncomingMessage["headers"]) {
    const [, corpo] = (cabecalhos.authorization ?? "").replace("Bearer ", "").split(".");
    if (!corpo) return null;
    const { sub, session_id: sessaoId } = JSON.parse(Buffer.from(corpo, "base64url").toString());
    const conta = [...contas.values()].find(({ id }) => id === sub);
    return conta?.sessoes.has(sessaoId) ? { conta, sessaoId: sessaoId as string } : null;
  }

  function criar(corpo: Chamada["corpo"], confirmada: boolean): Resposta {
    const email = String(corpo.email);
    if (contas.has(email)) return erro(422, "email_exists");
    const senha = corpo.password === undefined ? randomUUID() + randomUUID() : String(corpo.password);
    if (Buffer.byteLength(senha) > TAMANHO_MAXIMO_DA_SENHA) return erro(400, "validation_failed");
    const conta: ContaFalsa = {
      id: randomUUID(),
      email,
      senha,
      confirmada,
      user_metadata: (corpo.user_metadata ?? corpo.data ?? {}) as Record<string, unknown>,
      codigo: null,
      sessoes: new Map(),
    };
    contas.set(email, conta);
    return [200, mostrar(conta)];
  }

  const rotas: Record<string, (chamada: Chamada) => Resposta> = {
    "POST /admin/users": ({ corpo }) => criar(corpo, corpo.email_confirm === true),
    // O cadastro direto, sem passar pelo CDE. Com conta não confirmada, o Supabase não altera nada nela.
    "POST /signup": ({ corpo }) => (contas.has(String(corpo.email)) ? [200, {}] : criar(corpo, false)),
    "POST /recover"({ corpo }) {
      const conta = contas.get(String(corpo.email));
      if (conta) {
        conta.codigo = randomUUID();
        enviados.push({ email: conta.email, codigo: conta.codigo });
      }
      return [200, {}];
    },
    "POST /verify"({ corpo }) {
      const conta = [...contas.values()].find(({ codigo }) => codigo !== null && codigo === corpo.token_hash);
      if (!conta || corpo.type !== "recovery") return erro(403, "otp_expired");
      conta.codigo = null;
      if (!conta.confirmada) conta.senha = "";
      conta.confirmada = true;
      return abrirSessao(conta);
    },
    "POST /token?grant_type=password"({ corpo }) {
      const conta = contas.get(String(corpo.email));
      if (!conta?.senha || conta.senha !== corpo.password) return erro(400, "invalid_credentials");
      return conta.confirmada ? abrirSessao(conta) : erro(400, "email_not_confirmed");
    },
    "POST /token?grant_type=refresh_token"({ corpo }) {
      for (const conta of contas.values()) {
        for (const [sessaoId, refresh] of conta.sessoes) {
          if (refresh === corpo.refresh_token) return abrirSessao(conta, sessaoId);
        }
      }
      return erro(400, "refresh_token_not_found");
    },
    "GET /user"({ cabecalhos }) {
      const atual = autenticar(cabecalhos);
      return atual ? [200, mostrar(atual.conta)] : erro(403, "session_not_found");
    },
    "PUT /user"({ cabecalhos, corpo }) {
      const atual = autenticar(cabecalhos);
      if (!atual) return erro(403, "session_not_found");
      const senha = String(corpo.password);
      if (Buffer.byteLength(senha) > TAMANHO_MAXIMO_DA_SENHA) return erro(400, "validation_failed");
      if (senha === atual.conta.senha) return erro(422, "same_password");
      atual.conta.senha = senha;
      // O serviço real também encerra as outras sessões aqui. Fica de fora para provar que o adapter não
      // depende disso: a documentação não o promete.
      return [200, mostrar(atual.conta)];
    },
    "POST /logout?scope=local"({ cabecalhos }) {
      const atual = autenticar(cabecalhos);
      if (!atual) return erro(403, "session_not_found");
      atual.conta.sessoes.delete(atual.sessaoId);
      return [204];
    },
    "POST /logout?scope=others"({ cabecalhos }) {
      const atual = autenticar(cabecalhos);
      if (!atual) return erro(403, "session_not_found");
      for (const id of [...atual.conta.sessoes.keys()]) if (id !== atual.sessaoId) atual.conta.sessoes.delete(id);
      return [204];
    },
  };

  const servidor = createServer(async (requisicao, resposta) => {
    let texto = "";
    for await (const parte of requisicao) texto += parte;
    const rota = `${requisicao.method} ${requisicao.url?.replace("/auth/v1", "")}`;
    const chamada = { rota, cabecalhos: requisicao.headers, corpo: texto ? JSON.parse(texto) : {} };
    chamadas.push(chamada);

    const falha = falhas.get(rota);
    falhas.delete(rota);
    const [status, corpo] = falha ?? rotas[rota]?.(chamada) ?? erro(404, "rota_nao_imitada");
    resposta.writeHead(status, { "content-type": "application/json", "x-supabase-api-version": "2024-01-01" });
    resposta.end(status === 204 ? undefined : JSON.stringify(corpo ?? {}));
  });
  await new Promise<void>((pronto) => servidor.listen(0, "127.0.0.1", pronto));

  return {
    url: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`,
    contas,
    chamadas,
    enviados,
    falhar: (rota: string, status: number, code: string) => falhas.set(rota, erro(status, code)),
    encerrar: () => new Promise((pronto) => servidor.close(pronto)),
  };
}

export type GotrueFalso = Awaited<ReturnType<typeof iniciarGotrueFalso>>;
