import { describe, expect, it } from "vitest";
import {
  ConfiguracaoInvalida,
  lerConfig,
  lerConfigDaRotina,
  lerConfigDeArquivos,
  lerConfigDeImagens,
  lerConfigDoCorreio,
  lerConfigDoR2,
  lerEnderecoDoSiteLocal,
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

describe("lerConfigDoCorreio (C37)", () => {
  const CORREIO = {
    EMAIL_SMTP_USUARIO: "sistema-recusado@exemplo.com",
    EMAIL_SMTP_SENHA: "senha-recusada",
    APP_URL: "https://cde-recusado.exemplo.com",
  };
  const mensagemDoErro = (ambiente: Record<string, string>) => {
    try {
      lerConfigDoCorreio(ambiente);
    } catch (erro) {
      if (erro instanceof ConfiguracaoInvalida) return `${erro.message} ${JSON.stringify(erro)} ${String(erro.cause)}`;
      throw erro;
    }
    throw new Error("A configuração deveria ter sido recusada.");
  };

  it("é nula sem nenhuma variável, também quando vieram vazias do .env.example", () => {
    expect(lerConfigDoCorreio(NUVEM)).toBeNull();
    expect(lerConfigDoCorreio({ EMAIL_SMTP_USUARIO: "", EMAIL_SMTP_SENHA: " ", APP_URL: "" })).toBeNull();
  });

  it("lê as três", () => {
    expect(lerConfigDoCorreio(CORREIO)).toEqual({
      smtp: { usuario: "sistema-recusado@exemplo.com", senha: "senha-recusada" },
      enderecoDoSite: "https://cde-recusado.exemplo.com",
    });
  });

  it.each([
    [["EMAIL_SMTP_USUARIO"]],
    [["EMAIL_SMTP_SENHA"]],
    [["APP_URL"]],
    [["EMAIL_SMTP_USUARIO", "EMAIL_SMTP_SENHA"]],
    [["EMAIL_SMTP_USUARIO", "APP_URL"]],
    [["EMAIL_SMTP_SENHA", "APP_URL"]],
  ])("com só parte das variáveis, cita as que faltam, e nenhum valor: %s", (faltam) => {
    const mensagem = mensagemDoErro({ ...CORREIO, ...Object.fromEntries(faltam.map((nome) => [nome, ""])) });
    for (const nome of Object.keys(CORREIO)) expect(mensagem.includes(nome), nome).toBe(faltam.includes(nome));
    expect(mensagem).not.toMatch(/recusad[ao]/);
  });

  it.each([
    ["EMAIL_SMTP_USUARIO", "recusado"],
    ["APP_URL", "http://recusado.exemplo.com"],
    ["APP_URL", "recusado.exemplo.com"],
    ["APP_URL", "https://recusado.exemplo.com/cde"],
    ["APP_URL", "https://recusado.exemplo.com/?origem=1"],
    ["APP_URL", "https://recusado.exemplo.com/#inicio"],
    ["APP_URL", "https://usuario:recusado@exemplo.com"],
    ["APP_URL", "javascript:recusado"],
  ])("recusa %s=%s, sem citar o valor", (variavel, valor) => {
    const mensagem = mensagemDoErro({ ...CORREIO, [variavel]: valor });
    expect(mensagem).toContain(variavel);
    expect(mensagem).not.toMatch(/recusad[ao]/);
  });

  it("tira a barra final do endereço do site", () => {
    expect(lerConfigDoCorreio({ ...CORREIO, APP_URL: "https://cde.exemplo.com/" })?.enderecoDoSite).toBe(
      "https://cde.exemplo.com",
    );
  });
});

describe("lerEnderecoDoSiteLocal", () => {
  it("usa o endereço do `npm run dev` ou o informado, sem exigir https nem as outras variáveis de e-mail", () => {
    expect(lerEnderecoDoSiteLocal({ APP_URL: "" })).toBe("http://localhost:3000");
    expect(lerEnderecoDoSiteLocal({ APP_URL: "http://localhost:3100/" })).toBe("http://localhost:3100");
  });

  it("sem APP_URL, usa a origem da requisição; com ela, a ignora", () => {
    expect(lerEnderecoDoSiteLocal({ APP_URL: "" }, "http://192.168.0.5:3200")).toBe("http://192.168.0.5:3200");
    expect(lerEnderecoDoSiteLocal({ APP_URL: "http://localhost:3100" }, "http://192.168.0.5:3200")).toBe(
      "http://localhost:3100",
    );
  });

  it("recusa endereço com caminho, sem citar o valor", () => {
    expect(() => lerEnderecoDoSiteLocal({ APP_URL: "http://localhost:3100/recusado" })).toThrow(
      /^(?!.*recusado).*APP_URL/,
    );
  });
});

describe("lerConfigDaRotina (C37)", () => {
  it("sem variáveis, não há segredo, e o limite é 200", () => {
    expect(lerConfigDaRotina({ CRON_SECRET: "", RESUMO_MAXIMO_POR_EXECUCAO: "" })).toEqual({
      segredo: null,
      maximoDeMensagens: 200,
    });
  });

  it("lê o segredo e o limite informados", () => {
    expect(lerConfigDaRotina({ CRON_SECRET: "0123456789abcdef", RESUMO_MAXIMO_POR_EXECUCAO: "50" })).toEqual({
      segredo: "0123456789abcdef",
      maximoDeMensagens: 50,
    });
  });

  it.each([
    ["CRON_SECRET", "recusado-1234"],
    ["CRON_SECRET", "recusado com espaços"],
    ["CRON_SECRET", "recusado-com-quebra-no-fim\n"],
    ["CRON_SECRET", "recusado-com-acentuação"],
    ["RESUMO_MAXIMO_POR_EXECUCAO", "0"],
    ["RESUMO_MAXIMO_POR_EXECUCAO", "1.5"],
    ["RESUMO_MAXIMO_POR_EXECUCAO", "recusado"],
  ])("recusa %s=%j, sem citar o valor", (variavel, valor) => {
    expect(() => lerConfigDaRotina({ [variavel]: valor })).toThrow(new RegExp(`^(?!.*recusado).*${variavel}`));
  });
});

describe("lerUrlDeMigracao", () => {
  it("devolve DIRECT_URL ou diz que ela falta, sem citar o valor", () => {
    expect(lerUrlDeMigracao({ DIRECT_URL: URL_DO_BANCO })).toBe(URL_DO_BANCO);
    expect(() => lerUrlDeMigracao({})).toThrow(/DIRECT_URL/);
    expect(() => lerUrlDeMigracao({ DIRECT_URL: "https://segredo.invalid" })).toThrow(/^(?!.*segredo).*DIRECT_URL/);
  });
});
