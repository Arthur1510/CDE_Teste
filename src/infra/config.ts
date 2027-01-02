import { z } from "zod";
import { LIMITE_DE_IMAGENS_POR_APONTAMENTO } from "@/core/domain/apontamento";
import type { LimitesDeArquivos } from "@/core/domain/envio";
import type { AcessoAoSmtp } from "./cloud/email-smtp";
import type { AcessoAoR2 } from "./cloud/storage-r2";

const comum = {
  CONVITE_VALIDADE_DIAS: z.coerce.number().int().min(1).max(365).default(7),
};

const urlDoPostgres = z.url({ protocol: /^postgres(ql)?$/ });

const ambienteSchema = z.discriminatedUnion("APP_RUNTIME", [
  z.object({
    ...comum,
    APP_RUNTIME: z.literal("local"),
    APP_LOCAL_DIR: z.string().default(".local"),
  }),
  z.object({
    ...comum,
    APP_RUNTIME: z.literal("cloud"),
    DATABASE_URL: urlDoPostgres,
    SUPABASE_URL: z.url({ protocol: /^https$/ }),
    // As chaves do modelo antigo não encaminham o IP de quem acessa: todos dividiriam o mesmo limite de tentativas.
    SUPABASE_SECRET_KEY: z.string().startsWith("sb_secret_"),
  }),
]);

export type Config = { validadeDoConviteEmDias: number } & (
  | { runtime: "local"; pastaLocal: string }
  | { runtime: "cloud"; databaseUrl: string; supabase: { url: string; chaveSecreta: string } }
);

export class ConfiguracaoInvalida extends Error {
  constructor(detalhe: string) {
    super(`Configuração inválida. ${detalhe} Consulte .env.example.`);
    this.name = "ConfiguracaoInvalida";
  }
}

type Ambiente = Record<string, string | undefined>;

/** Variável copiada de .env.example sem preencher chega como texto vazio. */
const somentePreenchidas = (ambiente: Ambiente): Ambiente =>
  Object.fromEntries(Object.entries(ambiente).filter(([, valor]) => valor?.trim()));

function conferir<T>(schema: z.ZodType<T>, preenchidas: Ambiente): T {
  const resultado = schema.safeParse(preenchidas);
  if (resultado.success) return resultado.data;

  // Só o nome da variável: as mensagens do Zod podem mudar e passar a citar o valor recebido.
  const variaveis = [...new Set(resultado.error.issues.map((issue) => issue.path.join(".")))];
  throw new ConfiguracaoInvalida(`Variável ausente ou com valor não reconhecido: ${variaveis.join(", ")}.`);
}

const MEGABYTE = 1024 ** 2;
/** Decimal, o menor dos dois sentidos: o R2 cobra o que passar de 10 GB, e na dúvida é melhor parar antes. */
const GIGABYTE = 1000 ** 3;

const arquivosSchema = z.object({
  ARQUIVO_TAMANHO_MAXIMO_MB: z.coerce.number().int().min(1).max(5_000).default(500),
  ARQUIVOS_ESPACO_TOTAL_GB: z.coerce.number().int().min(1).max(100_000).default(10),
  APP_LOCAL_PORTA_ARQUIVOS: z.coerce.number().int().min(1).max(65_535).default(3900),
});

export interface ConfigDeArquivos {
  readonly limites: LimitesDeArquivos;
  /** A do servidor de arquivos do modo local. */
  readonly portaLocal: number;
}

/** Tem valores padrão em todos os modos. */
export function lerConfigDeArquivos(ambiente: Ambiente): ConfigDeArquivos {
  const valores = conferir(arquivosSchema, somentePreenchidas(ambiente));
  return {
    limites: {
      tamanhoMaximo: valores.ARQUIVO_TAMANHO_MAXIMO_MB * MEGABYTE,
      espacoTotal: valores.ARQUIVOS_ESPACO_TOTAL_GB * GIGABYTE,
    },
    portaLocal: valores.APP_LOCAL_PORTA_ARQUIVOS,
  };
}

const imagensSchema = z.object({
  IMAGEM_TAMANHO_MAXIMO_MB: z.coerce.number().int().min(1).max(100).default(10),
});

/** Em bytes e quantidade por apontamento. */
export interface LimitesDeImagens {
  readonly tamanhoMaximo: number;
  readonly maximoPorApontamento: number;
}

/** Tem valores padrão em todos os modos. */
export function lerConfigDeImagens(ambiente: Ambiente): LimitesDeImagens {
  const valores = conferir(imagensSchema, somentePreenchidas(ambiente));
  return {
    tamanhoMaximo: valores.IMAGEM_TAMANHO_MAXIMO_MB * MEGABYTE,
    maximoPorApontamento: LIMITE_DE_IMAGENS_POR_APONTAMENTO,
  };
}

const r2Schema = z.object({
  R2_ACCOUNT_ID: z.string().regex(/^[0-9a-f]{32}$/),
  R2_ACCESS_KEY_ID: z.string(),
  R2_SECRET_ACCESS_KEY: z.string(),
  R2_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/),
});

/** Nulo sem nenhuma das variáveis: a aplicação funciona, com o envio indisponível. Só com parte delas, é erro. */
export function lerConfigDoR2(ambiente: Ambiente): AcessoAoR2 | null {
  const preenchidas = somentePreenchidas(ambiente);
  if (!Object.keys(r2Schema.shape).some((nome) => nome in preenchidas)) return null;
  const valores = conferir(r2Schema, preenchidas);
  return {
    endereco: `https://${valores.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    bucket: valores.R2_BUCKET,
    idDaChave: valores.R2_ACCESS_KEY_ID,
    chaveSecreta: valores.R2_SECRET_ACCESS_KEY,
  };
}

/** Só a origem, sem caminho: os links dos e-mails acrescentam o deles. */
const enderecoDoSite = (protocolo: RegExp) =>
  z
    // Sem `abort`, a conferência seguinte roda também com um endereço inválido, e o erro do `URL` cita o valor.
    .url({ protocol: protocolo, abort: true })
    .refine((endereco) => new URL(endereco).pathname === "/" && !/[?#@]/.test(endereco))
    .transform((endereco) => new URL(endereco).origin);

const correioSchema = z.object({
  EMAIL_SMTP_USUARIO: z.email(),
  EMAIL_SMTP_SENHA: z.string(),
  // Os links levam o token do convite, que não pode viajar sem criptografia.
  APP_URL: enderecoDoSite(/^https$/),
});

export interface ConfigDoCorreio {
  readonly smtp: AcessoAoSmtp;
  readonly enderecoDoSite: string;
}

/** Nulo sem nenhuma das variáveis: a aplicação funciona sem enviar e-mails. Só com parte delas, é erro. */
export function lerConfigDoCorreio(ambiente: Ambiente): ConfigDoCorreio | null {
  const preenchidas = somentePreenchidas(ambiente);
  if (!Object.keys(correioSchema.shape).some((nome) => nome in preenchidas)) return null;
  const valores = conferir(correioSchema, preenchidas);
  return {
    smtp: { usuario: valores.EMAIL_SMTP_USUARIO, senha: valores.EMAIL_SMTP_SENHA },
    enderecoDoSite: valores.APP_URL,
  };
}

const enderecoLocalSchema = z.object({ APP_URL: enderecoDoSite(/^https?$/).optional() });

/**
 * No modo local só existe o endereço: as mensagens vão para arquivos. Sem APP_URL, vale a origem da requisição, para o
 * link abrir em qualquer porta ou aparelho; ali ela não precisa ser confiável, porque nada sai deste computador.
 */
export const lerEnderecoDoSiteLocal = (ambiente: Ambiente, daRequisicao = "http://localhost:3000"): string =>
  conferir(enderecoLocalSchema, somentePreenchidas(ambiente)).APP_URL ?? daRequisicao;

const rotinaSchema = z.object({
  // Chega em um cabeçalho HTTP: com espaço, acento ou quebra de linha, toda chamada seria recusada sem explicação.
  CRON_SECRET: z.string().regex(/^[!-~]{16,}$/).optional(),
  RESUMO_MAXIMO_POR_EXECUCAO: z.coerce.number().int().min(1).max(10_000).default(200),
});

export interface ConfigDaRotina {
  /** Nulo: a rotina recusa toda chamada. */
  readonly segredo: string | null;
  readonly maximoDeMensagens: number;
}

export function lerConfigDaRotina(ambiente: Ambiente): ConfigDaRotina {
  const valores = conferir(rotinaSchema, somentePreenchidas(ambiente));
  return { segredo: valores.CRON_SECRET ?? null, maximoDeMensagens: valores.RESUMO_MAXIMO_POR_EXECUCAO };
}

/** À parte de `lerConfig`: a aplicação não migra o banco da nuvem e não deve receber esta conexão. */
export const lerUrlDeMigracao = (ambiente: Ambiente): string =>
  conferir(z.object({ DIRECT_URL: urlDoPostgres }), somentePreenchidas(ambiente)).DIRECT_URL;

export function lerConfig(ambiente: Ambiente): Config {
  const preenchidas = somentePreenchidas(ambiente);
  const valores = conferir(ambienteSchema, preenchidas);
  const validadeDoConviteEmDias = valores.CONVITE_VALIDADE_DIAS;

  if (valores.APP_RUNTIME === "cloud") {
    return {
      runtime: "cloud",
      databaseUrl: valores.DATABASE_URL,
      supabase: { url: valores.SUPABASE_URL, chaveSecreta: valores.SUPABASE_SECRET_KEY },
      validadeDoConviteEmDias,
    };
  }
  if (preenchidas.VERCEL || preenchidas.VERCEL_ENV) {
    throw new ConfiguracaoInvalida("O valor de APP_RUNTIME não é permitido na Vercel.");
  }
  return { runtime: "local", pastaLocal: valores.APP_LOCAL_DIR, validadeDoConviteEmDias };
}
