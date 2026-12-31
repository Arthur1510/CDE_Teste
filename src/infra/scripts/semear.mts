import { createHash, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import type { Disciplina } from "@/core/domain/disciplina";
import { ESTADOS, tituloExibido, type Arquivo, type Documento, type Revisao } from "@/core/domain/documento";
import { nomeParaDownload } from "@/core/domain/envio";
import { invalido } from "@/core/domain/erros";
import { arquivoEnviado, pastaCriada } from "@/core/domain/eventos";
import { descreverFormato } from "@/core/domain/formato";
import { formaComparavel } from "@/core/domain/nome";
import { chaveDaPrancha, codigoDaRevisao, conferirCampos, montarNome } from "@/core/domain/padrao-nomenclatura";
import { novaPasta, type Pasta } from "@/core/domain/pasta";
import { lerEmail } from "@/core/domain/usuario";
import type { EscopoDeVisibilidade } from "@/core/domain/visibilidade";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { listarPessoas } from "@/core/use-cases/abrir-projeto";
import { concederAdministrador } from "@/core/use-cases/conceder-administrador";
import type { Contexto } from "@/core/use-cases/contexto";
import { convidarMembro } from "@/core/use-cases/convidar-membro";
import { criarProjeto } from "@/core/use-cases/criar-projeto";
import { confirmarConta } from "@/core/use-cases/entrar-na-conta";
import { criarEquipe } from "@/core/use-cases/gerenciar-equipes";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import { registrarEventos } from "@/core/use-cases/registrar-eventos";
import { lerConfig } from "../config";
import { criarContainer } from "../container";
import { conteudoDeTeste, DOCUMENTOS_DE_TESTE, type DocumentoDeTeste, type RevisaoDeTeste } from "../local/documentos-de-teste";
import { codigosEnviados } from "../local/mensagens";
import { ArquivosEmDisco } from "../local/storage-local";
import {
  ADMINISTRADOR_DE_TESTE,
  EQUIPES_DE_TESTE,
  PARTICIPANTES_DE_TESTE,
  PROJETO_DE_TESTE,
  SENHA_DE_TESTE,
  type UsuarioDeTeste,
} from "../local/usuarios-de-teste";
import { executarScript, requisicaoDeScript } from "./executar";

const agora = new Date();

/** Pelo mesmo caminho de quem se cadastra. Repetir só redefine a senha. */
async function prepararConta({ nome, email }: UsuarioDeTeste, pastaLocal: string): Promise<Contexto> {
  const { auth, unitOfWork } = await criarContainer(requisicaoDeScript());
  await auth.cadastrar({ nome, email: lerEmail(email) });
  const codigo = (await codigosEnviados(pastaLocal, email)).at(-1)!;
  const { identidade } = await confirmarConta({ auth, unitOfWork, agora }, { codigo, senha: SENHA_DE_TESTE });
  return { unitOfWork, identidade, agora };
}

async function prepararProjeto(administrador: Contexto): Promise<string> {
  const { projetos } = await listarMeusProjetos(administrador);
  const existente = projetos.find(({ projeto }) => projeto.codigo === PROJETO_DE_TESTE.codigo);
  if (existente) return existente.projeto.id;

  const coordenador = PARTICIPANTES_DE_TESTE.find(({ papel }) => papel === "COORDENADOR")!;
  const { projeto } = await criarProjeto(administrador, {
    ...PROJETO_DE_TESTE,
    emailDoCoordenador: coordenador.email,
    validadeDoConviteEmDias: 1,
  });
  return projeto.id;
}

async function prepararEquipesEMembros(administrador: Contexto, projetoId: string): Promise<void> {
  const { disciplinas, equipes, membros } = await listarPessoas(administrador, projetoId);
  const equipeId = new Map(equipes.map(({ equipe }) => [equipe.nome, equipe.id]));
  for (const { nome, disciplinas: codigos } of EQUIPES_DE_TESTE) {
    if (equipeId.has(nome)) continue;
    const escolhidas = disciplinas.filter(({ codigo }) => codigos.includes(codigo)).map(({ id }) => id);
    equipeId.set(nome, (await criarEquipe(administrador, { projetoId, nome, disciplinas: escolhidas })).id);
  }

  const jaMembros = membros.map(({ pessoa }) => String(pessoa.email));
  for (const { email, papel, equipe } of PARTICIPANTES_DE_TESTE) {
    if (jaMembros.includes(email)) continue;
    await convidarMembro(administrador, {
      projetoId,
      email,
      papel,
      equipeId: equipe && equipeId.get(equipe),
      validadeEmDias: 1,
    });
  }
}

const diasAntes = (dias: number) => new Date(agora.getTime() - dias * 24 * 60 * 60 * 1000);

/** O projetista da equipe que responde pela disciplina nos dados de teste. */
async function lerAutor({ usuarios }: Repositorios, codigoDaDisciplina: string): Promise<string> {
  const equipe = EQUIPES_DE_TESTE.find(({ disciplinas }) => disciplinas.includes(codigoDaDisciplina))!;
  const { email } = PARTICIPANTES_DE_TESTE.find((participante) => participante.equipe === equipe.nome)!;
  return (await usuarios.porEmail(lerEmail(email)))!.id;
}

async function prepararSubpasta(
  repositorios: Repositorios,
  { id: disciplinaId, projetoId }: Disciplina,
  { fase, caminho = [] }: DocumentoDeTeste,
  autorId: string,
): Promise<string | null> {
  const { documentos } = repositorios;
  let maeId: string | null = null;
  for (const nome of caminho) {
    const pastas = await documentos.semEscopo.pastas(projetoId);
    const existente = pastas.find(
      (pasta) =>
        pasta.disciplinaId === disciplinaId &&
        pasta.fase === fase &&
        pasta.maeId === maeId &&
        formaComparavel(pasta.nome) === formaComparavel(nome),
    );
    const pasta: Pasta = existente ?? novaPasta({ projetoId, disciplinaId, fase, maeId, nome }, pastas, agora);
    if (!existente) {
      await documentos.salvarPasta(pasta);
      await registrarEventos(repositorios, pastaCriada(pasta, { usuarioId: autorId, agora }));
    }
    maeId = pasta.id;
  }
  return maeId;
}

async function gravarRevisao(
  repositorios: Repositorios,
  documento: Documento,
  revisao: Revisao,
  {
    versoes,
    autorId,
    nomeCom,
  }: Pick<RevisaoDeTeste, "versoes"> & { autorId: string; nomeCom: (extensao: string) => string },
): Promise<void> {
  const { documentos } = repositorios;
  await documentos.salvarRevisao(documento, revisao);
  const enviados = versoes.flatMap((formatos, indice) => formatos.map((formato) => ({ versaoInterna: indice + 1, formato })));
  for (const { versaoInterna, formato } of enviados) {
    const nomeOriginal = nomeCom(descreverFormato(formato).extensao);
    const conteudo = conteudoDeTeste(nomeOriginal, versaoInterna, formato);
    const arquivo: Arquivo = {
      id: randomUUID(),
      revisaoId: revisao.id,
      versaoInterna,
      formato,
      tamanho: conteudo.length,
      sha256: createHash("sha256").update(conteudo).digest("hex"),
      nomeOriginal,
      chaveStorage: `projetos/${documento.projetoId}/${randomUUID()}`,
      autorId,
      criadoEm: revisao.criadaEm,
      oQueMudou: null,
    };
    await documentos.acrescentarArquivo(documento, arquivo);
    const por = { usuarioId: autorId, agora: revisao.criadaEm };
    await registrarEventos(repositorios, arquivoEnviado({ documento, revisao, arquivo }, por));
  }
}

/**
 * Pelo repositório, porque nada sai de WIP pela interface antes da F03. O documento que já existe fica como está, e o
 * que não cabe mais na configuração do projeto é pulado.
 */
const prepararDocumentos = ({ unitOfWork }: Contexto, projetoId: string): Promise<void> =>
  unitOfWork.run(async (repositorios) => {
    const { documentos, projetos } = repositorios;
    const { codigo: codigoDaObra } = (await projetos.bloquear(projetoId))!;
    const disciplinas = await projetos.disciplinas(projetoId);
    const { fasesPorDisciplina } = await projetos.estrutura(projetoId);
    const { definicao, versao: versaoDoPadrao } = await projetos.padrao(projetoId);

    for (const deTeste of DOCUMENTOS_DE_TESTE) {
      const { fase, tipo, folha, titulo: digitado } = deTeste;
      const disciplina = disciplinas.find(({ codigo }) => codigo === deTeste.disciplina);
      if (!disciplina || !fasesPorDisciplina[disciplina.id]?.includes(fase)) continue;

      const valores = (numero: number) => ({
        OBRA: codigoDaObra,
        DISCIPLINA: disciplina.codigo,
        FASE: definicao.fases[fase],
        TIPO: tipo,
        FOLHA: folha,
        REVISAO: codigoDaRevisao(numero),
      });
      const { campos, documento: lido } = conferirCampos(valores(0), { definicao, codigoDaObra, disciplinas });
      if (!lido) continue;
      const chavePrancha = chaveDaPrancha(lido);
      if ((await documentos.semEscopo.pranchas(projetoId, [{ fase, chavePrancha }])).length > 0) continue;

      const autorId = await lerAutor(repositorios, disciplina.codigo);
      const documento = await documentos.criarOuBloquear({
        id: randomUUID(),
        projetoId,
        disciplinaId: disciplina.id,
        fase,
        chavePrancha,
        pastaId: await prepararSubpasta(repositorios, disciplina, deTeste, autorId),
        criadoEm: diasAntes(deTeste.revisoes[0].diasAtras),
      });
      const nomeDoTipo = campos.find((campo) => campo.tipo === "TIPO")?.significado ?? null;
      for (const [numero, { estado, versoes, diasAtras }] of deTeste.revisoes.entries()) {
        const revisao: Revisao = {
          id: randomUUID(),
          documentoId: documento.id,
          numero,
          estado,
          versaoAtual: versoes.length,
          versaoDoPadrao,
          codigo: lido.codigo,
          descricao: digitado,
          titulo: tituloExibido({ descricao: null, digitado, anterior: null, tipo: nomeDoTipo, folha }),
          criadaEm: diasAntes(diasAtras),
          compartilhadaEm: estado === "WIP" ? null : diasAntes(diasAtras),
        };
        const nomeCom = (extensao: string) => montarNome(definicao, valores(numero), extensao);
        await gravarRevisao(repositorios, documento, revisao, { versoes, autorId, nomeCom });
      }
    }
  });

const DOCUMENTOS_POR_VEZ = 100;

async function lerRevisoes({ unitOfWork }: Contexto, projetoId: string) {
  const emTudo = { disciplinas: "TODAS", fases: "TODAS", pastas: "TODAS" } as const;
  const escopo: EscopoDeVisibilidade = { projetoId, regras: [{ ...emTudo, estados: ESTADOS }] };
  return unitOfWork.run(async ({ documentos }) => {
    const lidas: Awaited<ReturnType<typeof documentos.semEscopo.revisoes>> = [];
    for (let pagina = 1; ; pagina += 1) {
      const pedida = { ordem: "CODIGO", sentido: "CRESCENTE", pagina, porPagina: DOCUMENTOS_POR_VEZ } as const;
      const { linhas } = await documentos.listar(escopo, {}, pedida);
      if (linhas.length === 0) return lidas;
      for (const { documento } of linhas) lidas.push(...(await documentos.semEscopo.revisoes(documento.id)));
    }
  });
}

/**
 * Grava em disco o que faltar, também para quem semeou antes de haver onde. O hash separa os arquivos de teste dos que
 * alguém enviou ao mesmo projeto.
 */
async function prepararArquivos(contexto: Contexto, projetoId: string, pastaLocal: string): Promise<void> {
  const emDisco = new ArquivosEmDisco(pastaLocal);
  for (const { revisao, arquivos } of await lerRevisoes(contexto, projetoId)) {
    for (const { nomeOriginal, versaoInterna, formato, tamanho, sha256, chaveStorage } of arquivos) {
      const conteudo = conteudoDeTeste(nomeOriginal, versaoInterna, formato);
      if (createHash("sha256").update(conteudo).digest("hex") !== sha256) continue;
      if (await emDisco.ler(chaveStorage)) continue;
      await emDisco.gravar(chaveStorage, Readable.from([conteudo]), {
        tamanho,
        etag: createHash("md5").update(conteudo).digest("hex"),
        tipoDeConteudo: descreverFormato(formato).tipoDeConteudo,
        nomeParaDownload: nomeParaDownload({ ...revisao, formato }),
      });
    }
  }
}

await executarScript(async () => {
  const config = lerConfig(process.env);
  if (config.runtime !== "local") throw invalido("Os usuários de teste só existem no modo local.");

  const administrador = await prepararConta(ADMINISTRADOR_DE_TESTE, config.pastaLocal);
  await concederAdministrador(administrador, ADMINISTRADOR_DE_TESTE.email);
  for (const participante of PARTICIPANTES_DE_TESTE) await prepararConta(participante, config.pastaLocal);
  const projetoId = await prepararProjeto(administrador);
  await prepararEquipesEMembros(administrador, projetoId);
  await prepararDocumentos(administrador, projetoId);
  await prepararArquivos(administrador, projetoId, config.pastaLocal);
  console.log("Usuários e documentos de teste prontos. Use o atalho em /entrar.");
});
