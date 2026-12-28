import { createHash, createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { conflito, invalido, naoAutenticado } from "@/core/domain/erros";
import { conferirSenha, type Email } from "@/core/domain/usuario";
import type { ContaConfirmada, IAuthProvider, IdentidadeAutenticada } from "@/core/ports/auth-provider";
import { opcoesDoCookieDeSessao, type Requisicao } from "../requisicao";
import { ContasEmArquivo, type ContaLocal, type DadosDasContas } from "./contas-em-arquivo";
import { enviarLinkDeSenha } from "./mensagens";

export const COOKIE_DA_SESSAO = "cde_sessao";
const HORA_EM_MS = 60 * 60 * 1000;
const VALIDADE_DO_CODIGO_EM_MS = HORA_EM_MS;
const VALIDADE_DA_SESSAO_EM_MS = 30 * 24 * HORA_EM_MS;
const TAMANHO_DO_HASH = 64;

type Senha = NonNullable<ContaLocal["senha"]>;
type Credencial = Parameters<IAuthProvider["entrar"]>[0];

const derivar = promisify<string, string, number, Buffer>(scrypt);
const aleatorio = () => randomBytes(32).toString("base64url");
const resumo = (codigo: string) => createHash("sha256").update(codigo).digest("hex");

async function protegerSenha(senha: string): Promise<Senha> {
  const sal = aleatorio();
  return { sal, hash: (await derivar(senha, sal, TAMANHO_DO_HASH)).toString("base64url") };
}

async function senhaConfere(senha: string, { sal, hash }: Senha): Promise<boolean> {
  return timingSafeEqual(await derivar(senha, sal, TAMANHO_DO_HASH), Buffer.from(hash, "base64url"));
}

/** Compará-la custa o mesmo que comparar a de uma conta: a demora não revela se o e-mail tem conta. */
const SENHA_DE_NINGUEM: Senha = { sal: aleatorio(), hash: randomBytes(TAMANHO_DO_HASH).toString("base64url") };

const daConta = ({ identidade, email }: ContaLocal): IdentidadeAutenticada => ({ identidade, email });

const assinar = (segredo: string, sessaoId: string) => createHmac("sha256", segredo).update(sessaoId).digest();

function lerSessaoAssinada(cookie: string | undefined, segredo: string): string | null {
  const [sessaoId = "", assinatura = ""] = (cookie ?? "").split(".");
  const recebida = Buffer.from(assinatura, "base64url");
  const esperada = assinar(segredo, sessaoId);
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada) ? sessaoId : null;
}

/** Encerra todas as sessões e o link ainda aberto. */
function trocarSenha(conta: ContaLocal, senha: Senha): void {
  conta.senha = senha;
  conta.codigo = null;
  conta.sessoes = [];
}

/** Contas do modo local (ADR-003), com as mesmas regras do Supabase Auth. */
export class AuthLocal implements IAuthProvider {
  private readonly contas: ContasEmArquivo;

  constructor(
    private readonly pastaLocal: string,
    private readonly requisicao: Requisicao,
  ) {
    this.contas = new ContasEmArquivo(pastaLocal);
  }

  getCurrentUser(): Promise<IdentidadeAutenticada | null> {
    return this.contas.consultar((dados) => {
      const atual = this.sessaoAtual(dados);
      return atual && daConta(atual.conta);
    });
  }

  async cadastrar({ nome, email }: { nome: string; email: Email }): Promise<void> {
    await this.contas.alterar(({ contas }) => {
      if (contas.some((conta) => conta.email === email)) return;
      contas.push({ identidade: randomUUID(), email, nome, senha: null, codigo: null, sessoes: [] });
    });
    await this.pedirRecuperacao(email);
  }

  async criarConta(dados: { nome: string; email: Email; senha: string }): Promise<IdentidadeAutenticada> {
    conferirSenha(dados.senha);
    const { nome, email } = dados;
    const senha = await protegerSenha(dados.senha);
    return this.contas.alterar(({ contas }) => {
      if (contas.some((conta) => conta.email === email)) {
        throw conflito("Já existe uma conta com este e-mail. Entre com ela.", "email");
      }
      const conta: ContaLocal = { identidade: randomUUID(), email, nome, senha, codigo: null, sessoes: [] };
      contas.push(conta);
      return daConta(conta);
    });
  }

  async entrar({ email, senha }: Credencial): Promise<IdentidadeAutenticada> {
    const recusa = invalido("E-mail ou senha incorretos.");
    const conferida = await this.contas.consultar(({ contas }) => contas.find((c) => c.email === email)?.senha);
    if (!(await senhaConfere(senha, conferida ?? SENHA_DE_NINGUEM)) || !conferida) throw recusa;

    return this.alterarComSessao((dados, abrirSessao) => {
      const conta = dados.contas.find((c) => c.email === email);
      // A senha pode ter sido trocada durante a conferência, e a troca encerra as sessões da anterior.
      if (conta?.senha?.hash !== conferida.hash) throw recusa;
      abrirSessao(conta);
      return daConta(conta);
    });
  }

  async sair(): Promise<void> {
    await this.contas.alterar((dados) => {
      const atual = this.sessaoAtual(dados);
      if (atual) atual.conta.sessoes = atual.conta.sessoes.filter((sessao) => sessao !== atual.sessao);
    });
    this.gravarCookie("", 0);
  }

  async criarSenhaPorCodigo(codigo: string, senha: string): Promise<ContaConfirmada> {
    conferirSenha(senha);
    const nova = await protegerSenha(senha);
    // Uma só gravação: ou as três partes acontecem, ou o código continua valendo.
    return this.alterarComSessao((dados, abrirSessao) => {
      const conta = dados.contas.find((c) => c.codigo?.hash === resumo(codigo) && c.codigo.expiraEm > Date.now());
      if (!conta) throw invalido("Este link não vale mais. Peça um novo.", "codigo");
      trocarSenha(conta, nova);
      abrirSessao(conta);
      return { ...daConta(conta), nome: conta.nome };
    });
  }

  async pedirRecuperacao(email: Email): Promise<void> {
    const codigo = aleatorio();
    const enviar = await this.contas.alterar(({ contas }) => {
      const conta = contas.find((c) => c.email === email);
      if (conta) conta.codigo = { hash: resumo(codigo), expiraEm: Date.now() + VALIDADE_DO_CODIGO_EM_MS };
      return conta !== undefined;
    });
    if (enviar) await enviarLinkDeSenha(this.pastaLocal, { para: email, origem: this.requisicao.origem, codigo });
  }

  async alterarSenha({ senhaAtual, novaSenha }: { senhaAtual: string; novaSenha: string }): Promise<void> {
    const conferida = await this.contas.consultar((dados) => this.sessaoAtual(dados)?.conta.senha);
    if (!conferida) throw naoAutenticado();
    conferirSenha(novaSenha, "novaSenha");
    const recusa = invalido("A senha atual está incorreta.", "senhaAtual");
    if (!(await senhaConfere(senhaAtual, conferida))) throw recusa;

    const nova = await protegerSenha(novaSenha);
    await this.alterarComSessao((dados, abrirSessao) => {
      const conta = this.sessaoAtual(dados)?.conta;
      if (!conta) throw naoAutenticado();
      if (conta.senha?.hash !== conferida.hash) throw recusa;
      trocarSenha(conta, nova);
      abrirSessao(conta);
    });
  }

  /** Chamado pelo proxy: mantém dentro quem usa o sistema sem gravar o arquivo a cada requisição. */
  async renovarSessao(): Promise<void> {
    const limite = Date.now() + VALIDADE_DA_SESSAO_EM_MS / 2;
    const vencePerto = await this.contas.consultar((dados) => {
      const atual = this.sessaoAtual(dados);
      return atual !== null && atual.sessao.expiraEm < limite;
    });
    if (!vencePerto) return;

    await this.alterarComSessao((dados, abrirSessao) => {
      const atual = this.sessaoAtual(dados);
      if (!atual) return;
      atual.conta.sessoes = atual.conta.sessoes.filter((sessao) => sessao !== atual.sessao);
      abrirSessao(atual.conta, atual.sessao.id);
    });
  }

  private sessaoAtual({ segredo, contas }: DadosDasContas) {
    const cookie = this.requisicao.cookies.ler().find(({ name }) => name === COOKIE_DA_SESSAO)?.value;
    const sessaoId = lerSessaoAssinada(cookie, segredo);
    if (!sessaoId) return null;
    for (const conta of contas) {
      const sessao = conta.sessoes.find(({ id, expiraEm }) => id === sessaoId && expiraEm > Date.now());
      if (sessao) return { conta, sessao };
    }
    return null;
  }

  /** O cookie só é gravado depois do arquivo: se a gravação falhar, a sessão anterior continua. */
  private async alterarComSessao<T>(
    fn: (dados: DadosDasContas, abrirSessao: (conta: ContaLocal, id?: string) => void) => T,
  ): Promise<T> {
    let cookie: string | null = null;
    const resultado = await this.contas.alterar((dados) =>
      fn(dados, (conta, id = aleatorio()) => {
        const agora = Date.now();
        conta.sessoes = conta.sessoes.filter(({ expiraEm }) => expiraEm > agora);
        conta.sessoes.push({ id, expiraEm: agora + VALIDADE_DA_SESSAO_EM_MS });
        cookie = `${id}.${assinar(dados.segredo, id).toString("base64url")}`;
      }),
    );
    if (cookie !== null) this.gravarCookie(cookie, VALIDADE_DA_SESSAO_EM_MS / 1000);
    return resultado;
  }

  private gravarCookie(value: string, maxAge: number): void {
    this.requisicao.cookies.gravar([
      { name: COOKIE_DA_SESSAO, value, options: { ...opcoesDoCookieDeSessao(this.requisicao), maxAge } },
    ]);
  }
}
