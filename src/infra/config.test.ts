import { describe, expect, it } from "vitest";
import {
  ConfiguracaoInvalida,
  lerConfig,
  lerConfigDeArquivos,
  lerConfigDeImagens,
  lerConfigDoR2,
  lerUrlDeMigracao,
} from "./config";

const URL_DO_BANCO = "postgresql://usuario:segredo@exemplo.invalid:6543/postgres";
const NUVEM = {
  APP_RUNTIME: "cloud",
  DATABASE_URL: URL_DO_BANCO,
  SUPABASE_URL: "https://projeto.invalid",
  SUPABASE_SECRET_KEY: "sb_secret_de-teste",
};

function erroDe(ambiente: Record<string, string | undefined>): ConfiguracaoInvalida {
  try {
    lerConfig(ambiente);
  } catch (erro) {
    if (erro instanceof ConfiguracaoInvalida) return erro;
    throw erro;
  }
  throw new Error("A configuração deveria ter sido recusada.");
}

describe("lerConfig (C03)", () => {
  it.each([
    ["ausente", {}],
    ["vazio", { APP_RUNTIME: "" }],
    ["só com espaços", { APP_RUNTIME: "  " }],
  ])("recusa APP_RUNTIME %s", (_, ambiente) => {
    expect(erroDe(ambiente).message).toContain("APP_RUNTIME");
  });

  it.each(["valor-inesperado", "LOCAL", "production"])("recusa APP_RUNTIME desconhecido sem citar o valor: %s", (valor) => {
    const erro = erroDe({ APP_RUNTIME: valor });

    expect(erro.message).toContain("APP_RUNTIME");
    expect(`${erro.message} ${JSON.stringify(erro)} ${String(erro.cause)}`).not.toContain(valor);
  });

  it.each([
    ["VERCEL", { VERCEL: "1" }],
    ["VERCEL_ENV", { VERCEL_ENV: "preview" }],
  ])("recusa o modo local na Vercel, identificada por %s", (_, daVercel) => {
    const { message } = erroDe({ APP_RUNTIME: "local", ...daVercel });

    expect(message).toContain("APP_RUNTIME");
    expect(message).not.toContain("local");
  });

  it("aceita o modo local fora da Vercel, com a pasta padrão ou a informada", () => {
    expect(lerConfig({ APP_RUNTIME: "local" })).toEqual({
      runtime: "local",
      pastaLocal: ".local",
      validadeDoConviteEmDias: 7,
    });
    expect(lerConfig({ APP_RUNTIME: "local", APP_LOCAL_DIR: "", VERCEL: "" })).toEqual({
      runtime: "local",
      pastaLocal: ".local",
      validadeDoConviteEmDias: 7,
    });
    expect(lerConfig({ APP_RUNTIME: "local", APP_LOCAL_DIR: ".local/e2e" })).toEqual({
      runtime: "local",
      pastaLocal: ".local/e2e",
      validadeDoConviteEmDias: 7,
    });
  });

  it("aceita o modo de nuvem na Vercel", () => {
    expect(lerConfig({ ...NUVEM, VERCEL: "1" })).toEqual({
      runtime: "cloud",
      databaseUrl: URL_DO_BANCO,
      supabase: { url: "https://projeto.invalid", chaveSecreta: "sb_secret_de-teste" },
      validadeDoConviteEmDias: 7,
    });
  });

  it("no modo de nuvem, exige DATABASE_URL válida sem citar o valor", () => {
    expect(erroDe({ APP_RUNTIME: "cloud" }).message).toContain("DATABASE_URL");

    const { message } = erroDe({ APP_RUNTIME: "cloud", DATABASE_URL: "https://usuario:segredo@exemplo.invalid" });
    expect(message).toContain("DATABASE_URL");
    expect(message).not.toMatch(/segredo|exemplo\.invalid/);
  });

  it.each([
    ["SUPABASE_URL", undefined],
    ["SUPABASE_URL", "http://valor-recusado.invalid"],
    ["SUPABASE_SECRET_KEY", undefined],
    ["SUPABASE_SECRET_KEY", "sb_publishable_valor-recusado"],
    ["SUPABASE_SECRET_KEY", "eyJ-valor-recusado"],
  ])("no modo de nuvem, exige %s válida sem citar o valor: %s", (variavel, valor) => {
    const { message } = erroDe({ ...NUVEM, [variavel]: valor });
    expect(message).toContain(variavel);
    expect(message).not.toContain("valor-recusado");
  });

  it("lê a validade do convite em dias inteiros", () => {
    const { validadeDoConviteEmDias } = lerConfig({ APP_RUNTIME: "local", CONVITE_VALIDADE_DIAS: "3" });
    expect(validadeDoConviteEmDias).toBe(3);
  });

  it.each(["0", "-1", "1.5", "sete", "366"])("recusa validade do convite igual a %s", (valor) => {
    expect(erroDe({ APP_RUNTIME: "local", CONVITE_VALIDADE_DIAS: valor }).message).toContain("CONVITE_VALIDADE_DIAS");
  });
});

describe("lerConfigDeArquivos", () => {
  it("dispensa variáveis, também na nuvem: 500 MB por arquivo e 10 GB no total", () => {
    const { limites, portaLocal } = lerConfigDeArquivos({ ...NUVEM, ARQUIVO_TAMANHO_MAXIMO_MB: "" });
    expect(limites).toEqual({ tamanhoMaximo: 500 * 1024 * 1024, espacoTotal: 10_000_000_000 });
    expect(portaLocal).toBe(3900);
  });

  it("lê os limites e a porta informados", () => {
    const ambiente = { ARQUIVO_TAMANHO_MAXIMO_MB: "20", ARQUIVOS_ESPACO_TOTAL_GB: "2", APP_LOCAL_PORTA_ARQUIVOS: "4001" };
    expect(lerConfigDeArquivos(ambiente)).toEqual({
      limites: { tamanhoMaximo: 20 * 1024 * 1024, espacoTotal: 2_000_000_000 },
      portaLocal: 4001,
    });
  });

  it.each([
    ["ARQUIVO_TAMANHO_MAXIMO_MB", "0"],
    ["ARQUIVO_TAMANHO_MAXIMO_MB", "muito"],
    ["ARQUIVOS_ESPACO_TOTAL_GB", "-1"],
    ["APP_LOCAL_PORTA_ARQUIVOS", "70000"],
  ])("recusa %s=%s", (variavel, valor) => {
    expect(() => lerConfigDeArquivos({ [variavel]: valor })).toThrow(variavel);
  });
});

describe("lerConfigDeImagens", () => {
  it("usa o padrão de 10 MB e 10 imagens por apontamento", () => {
    expect(lerConfigDeImagens({ IMAGEM_TAMANHO_MAXIMO_MB: "" })).toEqual({
      tamanhoMaximo: 10 * 1024 * 1024,
      maximoPorApontamento: 10,
    });
  });

  it("lê o limite informado e recusa valores inválidos", () => {
    expect(lerConfigDeImagens({ IMAGEM_TAMANHO_MAXIMO_MB: "5" })).toEqual({
      tamanhoMaximo: 5 * 1024 * 1024,
      maximoPorApontamento: 10,
    });
    for (const valor of ["0", "-2", "101", "grande"]) {
      expect(() => lerConfigDeImagens({ IMAGEM_TAMANHO_MAXIMO_MB: valor })).toThrow("IMAGEM_TAMANHO_MAXIMO_MB");
    }
  });
});

describe("lerConfigDoR2", () => {
  const R2 = {
    R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
    R2_BUCKET: "cde-arquivos",
    R2_ACCESS_KEY_ID: "id-da-chave",
    R2_SECRET_ACCESS_KEY: "segredo-da-chave",
  };

  it("é nula sem nenhuma variável, também quando vieram vazias do .env.example", () => {
    expect(lerConfigDoR2(NUVEM)).toBeNull();
    expect(lerConfigDoR2({ R2_ACCOUNT_ID: "", R2_BUCKET: " " })).toBeNull();
  });

  it("monta o endereço da API S3 a partir da conta", () => {
    expect(lerConfigDoR2(R2)).toEqual({
      endereco: "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com",
      bucket: "cde-arquivos",
      idDaChave: "id-da-chave",
      chaveSecreta: "segredo-da-chave",
    });
  });

  it.each(Object.keys(R2))("com só parte das variáveis, diz que falta %s", (variavel) => {
    expect(() => lerConfigDoR2({ ...R2, [variavel]: "" })).toThrow(variavel);
  });

  it.each([
    ["R2_ACCOUNT_ID", "https://valor-recusado.r2.cloudflarestorage.com"],
    ["R2_BUCKET", "valor-recusado/pasta"],
  ])("recusa %s fora do formato, sem citar o valor", (variavel, valor) => {
    expect(() => lerConfigDoR2({ ...R2, [variavel]: valor })).toThrow(
      new RegExp(`^(?!.*valor-recusado).*${variavel}`),
    );
  });
});

describe("lerUrlDeMigracao", () => {
  it("devolve DIRECT_URL ou diz que ela falta, sem citar o valor", () => {
    expect(lerUrlDeMigracao({ DIRECT_URL: URL_DO_BANCO })).toBe(URL_DO_BANCO);
    expect(() => lerUrlDeMigracao({})).toThrow(/DIRECT_URL/);
    expect(() => lerUrlDeMigracao({ DIRECT_URL: "https://segredo.invalid" })).toThrow(/^(?!.*segredo).*DIRECT_URL/);
  });
});
