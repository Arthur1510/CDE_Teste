import { z } from "zod";
import type { LimitesDeArquivos } from "@/core/domain/envio";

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

/** Tem valores padrão em todos os modos. As credenciais do R2 entrarão aqui (F02, Estágio 6). */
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
