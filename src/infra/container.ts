import { drizzle as drizzleNaNuvem } from "drizzle-orm/postgres-js";
import { drizzle as drizzleLocal } from "drizzle-orm/pglite";
import type { Sql } from "postgres";
import type { LimitesDeArquivos } from "@/core/domain/envio";
import type { IAuthProvider } from "@/core/ports/auth-provider";
import type { Correio } from "@/core/ports/email-gateway";
import type { IStorageGateway } from "@/core/ports/storage-gateway";
import type { IUnitOfWork } from "@/core/ports/unit-of-work";
import { AuthSupabase } from "./cloud/auth-supabase";
import { EmailSmtp } from "./cloud/email-smtp";
import { StorageR2 } from "./cloud/storage-r2";
import {
  ConfiguracaoInvalida,
  lerConfig,
  lerConfigDeArquivos,
  lerConfigDaRotina,
  lerConfigDeImagens,
  lerConfigDoCorreio,
  lerConfigDoR2,
  lerEnderecoDoSiteLocal,
  type Config,
  type LimitesDeImagens,
} from "./config";
import { abrirBancoLocal, fecharBancoLocal } from "./db/conexao-local";
import { abrirBancoNuvem } from "./db/conexao-nuvem";
import { criarUnitOfWork } from "./db/unit-of-work";
import { AuthLocal } from "./local/auth-local";
import { ContasEmArquivo } from "./local/contas-em-arquivo";
import { EmailLocal } from "./local/email-local";
import { iniciarServidorDeArquivos, PortaDeArquivosEmUso } from "./local/servidor-de-arquivos";
import { StorageLocal } from "./local/storage-local";
import { PastaLocalEmUso, travarPastaLocal } from "./local/trava-da-pasta";
import { SENHA_DE_TESTE, USUARIOS_DE_TESTE, type UsuarioDeTeste } from "./local/usuarios-de-teste";
import type { Requisicao } from "./requisicao";

export type { CookieGravado, Requisicao } from "./requisicao";
export type { UsuarioDeTeste } from "./local/usuarios-de-teste";

/** Os adapters de uma requisição. */
export interface Container {
  readonly auth: IAuthProvider;
  readonly unitOfWork: IUnitOfWork;
  readonly validadeDoConviteEmDias: number;
  /** Nulo na nuvem enquanto as variáveis do R2 não forem preenchidas. */
  readonly armazenamento: IStorageGateway | null;
  readonly limitesDeArquivos: LimitesDeArquivos;
  readonly limitesDeImagens: LimitesDeImagens;
  /** Nulo na nuvem enquanto as variáveis de e-mail não forem preenchidas. */
  readonly correio: Correio | null;
}

/** O que a rotina diária usa. Ela não tem sessão nem pessoa. */
export interface ContainerDaRotina {
  readonly unitOfWork: IUnitOfWork;
  readonly correio: Correio | null;
  readonly maximoDeMensagens: number;
}

const CHAVE = Symbol.for("cde.banco-da-nuvem");
/** Uma conexão por processo, também depois da recarga do `next dev`. */
const processo = globalThis as typeof globalThis & { [CHAVE]?: Sql };

const criarAuth = (config: Config, requisicao: Requisicao) =>
  config.runtime === "local"
    ? new AuthLocal(config.pastaLocal, requisicao)
    : new AuthSupabase(config.supabase, requisicao);

/** Um por processo, para reaproveitar as conexões com o R2. */
let storageDaNuvem: StorageR2 | undefined;

function abrirStorageDaNuvem(): StorageR2 | null {
  const acesso = lerConfigDoR2(process.env);
  return acesso && (storageDaNuvem ??= new StorageR2(acesso));
}

/** Um por processo, para reaproveitar o transporte. */
let correioDaNuvem: Correio | undefined;

/** A rotina diária não tem `origem`. */
function abrirCorreio(config: Config, origem?: string): Correio | null {
  if (config.runtime === "local") {
    return { email: new EmailLocal(config.pastaLocal), enderecoDoSite: lerEnderecoDoSiteLocal(process.env, origem) };
  }
  const lido = lerConfigDoCorreio(process.env);
  return lido && (correioDaNuvem ??= { email: new EmailSmtp(lido.smtp), enderecoDoSite: lido.enderecoDoSite });
}

async function abrirUnitOfWork(config: Config): Promise<IUnitOfWork> {
  if (config.runtime === "local") return criarUnitOfWork(drizzleLocal(await abrirBancoLocal(config.pastaLocal)));
  return criarUnitOfWork(drizzleNaNuvem((processo[CHAVE] ??= abrirBancoNuvem(config.databaseUrl))));
}

export async function criarContainer(requisicao: Requisicao): Promise<Container> {
  const config = lerConfig(process.env);
  const { limites, portaLocal } = lerConfigDeArquivos(process.env);
  const limitesDeImagens = lerConfigDeImagens(process.env);
  return {
    auth: criarAuth(config, requisicao),
    unitOfWork: await abrirUnitOfWork(config),
    validadeDoConviteEmDias: config.validadeDoConviteEmDias,
    armazenamento:
      config.runtime === "local"
        ? new StorageLocal({ pastaLocal: config.pastaLocal, porta: portaLocal, origem: requisicao.origem })
        : abrirStorageDaNuvem(),
    limitesDeArquivos: limites,
    limitesDeImagens,
    correio: abrirCorreio(config, requisicao.origem),
  };
}

/** Confira o segredo antes: só abre o banco quem já pode rodar a rotina. */
export async function criarContainerDaRotina(): Promise<ContainerDaRotina> {
  const config = lerConfig(process.env);
  return {
    unitOfWork: await abrirUnitOfWork(config),
    correio: abrirCorreio(config),
    maximoDeMensagens: lerConfigDaRotina(process.env).maximoDeMensagens,
  };
}

/** Nulo: a rotina recusa toda chamada. */
export const segredoDaRotina = (): string | null => lerConfigDaRotina(process.env).segredo;

/** Só para o proxy, que roda antes de tudo e não precisa do banco. */
export const renovarSessao = (requisicao: Requisicao): Promise<void> =>
  criarAuth(lerConfig(process.env), requisicao).renovarSessao();

/** Os que `npm run db:semear` criou; nulo no modo de nuvem, em que o atalho não existe. */
export async function listarUsuariosDeTeste(): Promise<readonly UsuarioDeTeste[] | null> {
  const config = lerConfig(process.env);
  if (config.runtime !== "local") return null;
  const criados = await new ContasEmArquivo(config.pastaLocal).consultar(({ contas }) =>
    contas.map(({ email }) => String(email)),
  );
  return USUARIOS_DE_TESTE.filter(({ email }) => criados.includes(email));
}

/** Nulo no modo de nuvem, qualquer que seja o e-mail. */
export function credencialDeTeste(email: string): { email: string; senha: string } | null {
  if (lerConfig(process.env).runtime !== "local") return null;
  return USUARIOS_DE_TESTE.some((usuario) => usuario.email === email) ? { email, senha: SENHA_DE_TESTE } : null;
}

/** Encerra a conexão com o banco: sem isso, um script não terminaria. */
export async function encerrarContainer(): Promise<void> {
  const config = lerConfig(process.env);
  if (config.runtime === "local") return fecharBancoLocal(config.pastaLocal);
  await processo[CHAVE]?.end();
  delete processo[CHAVE];
}

/** Chamada ao iniciar o servidor. */
export function validarAmbiente(): void {
  try {
    const { runtime } = lerConfig(process.env);
    lerConfigDeArquivos(process.env);
    lerConfigDeImagens(process.env);
    lerConfigDaRotina(process.env);
    if (runtime === "cloud") {
      lerConfigDoR2(process.env);
      lerConfigDoCorreio(process.env);
    } else {
      lerEnderecoDoSiteLocal(process.env);
    }
  } catch (erro) {
    encerrarSe(erro, ConfiguracaoInvalida);
  }
}

/** Reserva a pasta local antes da primeira requisição, para o aviso aparecer já ao iniciar. */
export async function reservarPastaLocal(): Promise<void> {
  const config = lerConfig(process.env);
  if (config.runtime !== "local") return;
  try {
    await travarPastaLocal(config.pastaLocal);
  } catch (erro) {
    encerrarSe(erro, PastaLocalEmUso);
  }
}

/** No modo de nuvem, não faz nada. */
export async function servirArquivosLocais(): Promise<void> {
  const config = lerConfig(process.env);
  if (config.runtime !== "local") return;
  try {
    const { portaLocal: porta } = lerConfigDeArquivos(process.env);
    await iniciarServidorDeArquivos({ pastaLocal: config.pastaLocal, porta });
  } catch (erro) {
    encerrarSe(erro, PortaDeArquivosEmUso);
  }
}

type FalhaPrevista = typeof ConfiguracaoInvalida | typeof PastaLocalEmUso | typeof PortaDeArquivosEmUso;

function encerrarSe(erro: unknown, previsto: FalhaPrevista): void {
  if (!(erro instanceof previsto)) throw erro;
  // Se o erro só subisse, o Next.js continuaria no ar, respondendo 500 a tudo.
  console.error(erro.message);
  process.exit(1);
}
