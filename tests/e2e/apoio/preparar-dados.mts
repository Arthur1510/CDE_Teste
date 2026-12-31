import { createHash } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import { listarPessoas } from "@/core/use-cases/abrir-projeto";
import { confirmarEnvio } from "@/core/use-cases/confirmar-envio";
import { cancelarConvite, convidarMembro } from "@/core/use-cases/convidar-membro";
import { criarProjeto } from "@/core/use-cases/criar-projeto";
import { aprovarPedido, devolverPedido } from "@/core/use-cases/decidir-pedido";
import { criarContaPorConvite, entrarNaConta } from "@/core/use-cases/entrar-na-conta";
import { criarEquipe } from "@/core/use-cases/gerenciar-equipes";
import { iniciarEnvio } from "@/core/use-cases/iniciar-envio";
import { pedirAprovacao } from "@/core/use-cases/pedir-aprovacao";
import { criarContainer, encerrarContainer } from "@/infra/container";
import { ArquivosEmDisco } from "@/infra/local/storage-local";
import { conteudoDeTeste } from "@/infra/local/documentos-de-teste";
import { ADMINISTRADOR_DE_TESTE, SENHA_DE_TESTE } from "@/infra/local/usuarios-de-teste";
import { requisicaoDeScript } from "@/infra/scripts/executar";
import { DECIDIDOS } from "./decididos";

/**
 * Cada execução da suíte parte dos mesmos dados, preparados antes de o servidor abrir o banco: só um processo
 * o abre por vez. Os links dos convites ficam em um arquivo, porque depois só existe o hash deles.
 */
const pasta = process.env.APP_LOCAL_DIR!;
if (!pasta.endsWith("e2e")) throw new Error("A pasta de dados da suíte E2E precisa ser só dela.");
await rm(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
await import("../../../src/infra/scripts/semear.mjs");

const agora = new Date();
const { auth, unitOfWork } = await criarContainer(requisicaoDeScript());
const { identidade } = await entrarNaConta(
  { auth, unitOfWork, agora },
  { email: ADMINISTRADOR_DE_TESTE.email, senha: SENHA_DE_TESTE },
);
const administrador = { unitOfWork, identidade, agora };
const projetoId = (await listarMeusProjetos(administrador)).projetos[0].projeto.id;

async function convidar(email: string, em = agora) {
  const dados = { projetoId, email, papel: "OBRA", validadeEmDias: 1 };
  const { convite, token } = await convidarMembro({ ...administrador, agora: em }, dados);
  return { conviteId: convite.id, token: token! };
}

const usado = await convidar("usado@exemplo.com");
await criarContaPorConvite(
  { auth: (await criarContainer(requisicaoDeScript())).auth, unitOfWork, agora },
  { token: usado.token, nome: "Já entrou", senha: SENHA_DE_TESTE },
);
const cancelado = await convidar("cancelado@exemplo.com");
await cancelarConvite(administrador, { projetoId, conviteId: cancelado.conviteId });
const vencido = await convidar("vencido@exemplo.com", new Date(agora.getTime() - 2 * 24 * 60 * 60 * 1000));

const convites = {
  usado: usado.token,
  cancelado: cancelado.token,
  vencido: vencido.token,
  contaNova: (await convidar("conta-nova@exemplo.com")).token,
  contaExistente: (await convidar("conta-existente@exemplo.com")).token,
  celular: (await convidar("celular@exemplo.com")).token,
  outraPessoa: (await convidar("outra-pessoa@exemplo.com")).token,
};
await writeFile(join(pasta, "convites.json"), JSON.stringify(convites));

async function prepararDecididos() {
  const { projeto, tokenDoConvite } = await criarProjeto(administrador, {
    codigo: DECIDIDOS.codigo,
    nome: DECIDIDOS.nome,
    emailDoCoordenador: DECIDIDOS.coordenadora.email,
    validadeDoConviteEmDias: 1,
  });
  const entrar = async ({ nome, email }: { nome: string; email: string }, token: string | null) => {
    const container = await criarContainer(requisicaoDeScript());
    await criarContaPorConvite({ ...container, agora }, { token: token!, nome, senha: SENHA_DE_TESTE });
    const { identidade } = await entrarNaConta({ ...container, agora }, { email, senha: SENHA_DE_TESTE });
    return { ...container, identidade, agora };
  };
  const coordenadora = await entrar(DECIDIDOS.coordenadora, tokenDoConvite);
  const { disciplinas } = await listarPessoas(coordenadora, projeto.id);
  const naEquipe = async (pessoa: { nome: string; email: string }, nome: string, disciplina: string) => {
    const dela = disciplinas.filter(({ codigo }) => codigo === disciplina).map(({ id }) => id);
    const equipe = await criarEquipe(coordenadora, { projetoId: projeto.id, nome, disciplinas: dela });
    const dados = { projetoId: projeto.id, email: pessoa.email, papel: "PROJETISTA", equipeId: equipe.id, validadeEmDias: 1 };
    return entrar(pessoa, (await convidarMembro(coordenadora, dados)).token);
  };
  const projetista = await naEquipe(DECIDIDOS.projetista, "Arquitetura", "ARQ");
  await naEquipe(DECIDIDOS.outraEquipe, "Estrutura", "EST");

  /** O servidor de arquivos ainda não está no ar: o que o navegador transferiria vai direto para o disco. */
  const enviarEPedir = async (codigo: string, { anotacao, oQueMudou }: { anotacao?: string; oQueMudou: string }) => {
    const nome = `${codigo}-R00.pdf`;
    const conteudo = conteudoDeTeste(nome, 1, "PDF");
    const [sha256, md5] = ["sha256", "md5"].map((algoritmo) => createHash(algoritmo).update(conteudo).digest("hex"));
    const arquivo = { nome, tamanho: conteudo.length, sha256, md5, oQueMudou: anotacao };
    const { envioId, url } = await iniciarEnvio(projetista, { projetoId: projeto.id, arquivo });
    await new ArquivosEmDisco(pasta).gravar(new URL(url).pathname.slice(1), Readable.from([conteudo]), {
      tamanho: conteudo.length,
      etag: md5,
      tipoDeConteudo: "application/pdf",
      nomeParaDownload: null,
    });
    const { documentoId, numero, versaoInterna: versao } = await confirmarEnvio(projetista, { envioId });
    return pedirAprovacao(projetista, { projetoId: projeto.id, documentoId, numero, versao, oQueMudou });
  };
  const daDevolvida = await enviarEPedir(DECIDIDOS.devolvida.codigo, DECIDIDOS.devolvida);
  await devolverPedido(coordenadora, { ...daDevolvida, projetoId: projeto.id, motivo: DECIDIDOS.devolvida.motivo });
  const daAprovada = await enviarEPedir(DECIDIDOS.aprovada.codigo, DECIDIDOS.aprovada);
  await aprovarPedido(coordenadora, { ...daAprovada, projetoId: projeto.id });
}
await prepararDecididos();
await encerrarContainer();
