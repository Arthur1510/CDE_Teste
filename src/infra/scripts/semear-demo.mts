import { createHash, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import {
  chaveDefinitivaDeImagem,
  descreverFormatoDeImagem,
  type ApontamentoDeProjeto,
  type ComentarioDeApontamento,
  type ImagemDeApontamento,
  type PosicaoNaPrancha,
} from "@/core/domain/apontamento";
import { diaDoBrasil } from "@/core/domain/dia";
import type { Disciplina } from "@/core/domain/disciplina";
import {
  arquivosDaVersao,
  ESTADOS,
  tituloExibido,
  type Arquivo,
  type Documento,
  type Revisao,
  type RevisaoPublicada,
} from "@/core/domain/documento";
import { nomeParaDownload } from "@/core/domain/envio";
import { invalido } from "@/core/domain/erros";
import {
  apontamentoComentado,
  apontamentoCriado,
  apontamentoImagemAnexada,
  apontamentoSeguiuFase,
  aprovacaoPedida,
  arquivoEnviado,
  pastaCriada,
  pedidoCancelado,
  pedidoDevolvido,
  revisaoCompartilhada,
  revisaoPublicada,
} from "@/core/domain/eventos";
import { descreverFormato } from "@/core/domain/formato";
import { formaComparavel } from "@/core/domain/nome";
import { chaveDaPrancha, codigoDaRevisao, conferirCampos, montarNome } from "@/core/domain/padrao-nomenclatura";
import { novaPasta, type Pasta } from "@/core/domain/pasta";
import {
  aprovarPedido,
  cancelarPedido,
  devolverPedido,
  pedirAprovacao,
  type DestinoDeApontamentoNoPedido,
} from "@/core/domain/submissao";
import { lerEmail } from "@/core/domain/usuario";
import type { EscopoDeApontamentos, EscopoDeVisibilidade } from "@/core/domain/visibilidade";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { listarPessoas } from "@/core/use-cases/abrir-projeto";
import { concederAdministrador } from "@/core/use-cases/conceder-administrador";
import type { Contexto } from "@/core/use-cases/contexto";
import { convidarMembro } from "@/core/use-cases/convidar-membro";
import { criarProjeto } from "@/core/use-cases/criar-projeto";
import { confirmarConta } from "@/core/use-cases/entrar-na-conta";
import { criarEquipe } from "@/core/use-cases/gerenciar-equipes";
import type { ContextoDeArquivos } from "@/core/use-cases/iniciar-envio";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import { registrarEventos } from "@/core/use-cases/registrar-eventos";
import { lerConfig } from "../config";
import { criarContainer } from "../container";
import { APONTAMENTOS_DEMO, DOCUMENTOS_DEMO, PROJETO_DEMO, type DocumentoDemo, type RevisaoDemo } from "../local/dados-demo";
import { codigosEnviados } from "../local/mensagens";
import {
  gerarArquivoDemo,
  gerarCapturaTecnicaPng,
  type DadosDaPranchaVetorial,
} from "../local/prancha-vetorial";
import { ArquivosEmDisco } from "../local/storage-local";
import {
  ADMINISTRADOR_DE_TESTE,
  EQUIPES_DE_TESTE,
  PARTICIPANTES_DE_TESTE,
  SENHA_DE_TESTE,
  type UsuarioDeTeste,
} from "../local/usuarios-de-teste";
import { simularAtividadeDemo } from "./atividade-demo";
import { executarScript, requisicaoDeScript } from "./executar";

const agora = new Date();
const COORDENADOR_DE_TESTE = PARTICIPANTES_DE_TESTE.find(({ papel }) => papel === "COORDENADOR")!;

const diasAntes = (dias: number) => new Date(agora.getTime() - dias * 24 * 60 * 60 * 1000);
const diasDepois = (dias: number) => new Date(agora.getTime() + dias * 24 * 60 * 60 * 1000);

async function prepararConta({ nome, email }: UsuarioDeTeste, pastaLocal: string): Promise<ContextoDeArquivos> {
  const { auth, unitOfWork, armazenamento, limitesDeArquivos } = await criarContainer(requisicaoDeScript());
  await auth.cadastrar({ nome, email: lerEmail(email) });
  const codigo = (await codigosEnviados(pastaLocal, email)).at(-1)!;
  const { identidade } = await confirmarConta({ auth, unitOfWork, agora }, { codigo, senha: SENHA_DE_TESTE });
  return { unitOfWork, identidade, agora, armazenamento, limitesDeArquivos };
}

async function prepararProjetoDemo(administrador: Contexto): Promise<string> {
  const { projetos } = await listarMeusProjetos(administrador);
  const existente = projetos.find(({ projeto }) => projeto.codigo === PROJETO_DEMO.codigo);
  if (existente) return existente.projeto.id;

  const { projeto } = await criarProjeto(administrador, {
    ...PROJETO_DEMO,
    emailDoCoordenador: COORDENADOR_DE_TESTE.email,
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

async function lerAutor({ usuarios }: Repositorios, codigoDaDisciplina: string): Promise<{ id: string; equipeNome: string }> {
  const equipe = EQUIPES_DE_TESTE.find(({ disciplinas }) => disciplinas.includes(codigoDaDisciplina))!;
  const { email } = PARTICIPANTES_DE_TESTE.find((participante) => participante.equipe === equipe.nome)!;
  return { id: (await usuarios.porEmail(lerEmail(email)))!.id, equipeNome: equipe.nome };
}

async function prepararSubpasta(
  repositorios: Repositorios,
  { id: disciplinaId, projetoId }: Disciplina,
  { fase, caminho = [] }: DocumentoDemo,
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

function dadosVetoriais(
  doc: DocumentoDemo,
  codigo: string,
  rxx: string,
  versaoInterna: number,
  estado: Revisao["estado"],
  equipe: string,
): DadosDaPranchaVetorial {
  return {
    obra: PROJETO_DEMO.nome,
    codigo,
    titulo: doc.titulo,
    disciplina: doc.disciplina,
    fase: doc.fase,
    tipo: doc.tipo,
    rxx,
    versaoInterna,
    estado,
    equipe,
    escala: doc.escala,
  };
}

interface ArquivoParaDisco {
  readonly chaveStorage: string;
  readonly conteudo: Buffer;
  readonly tipoDeConteudo: string;
  readonly nomeParaDownload: string;
}

async function gravarRevisaoDemo(
  repositorios: Repositorios,
  documento: Documento,
  revisao: Revisao,
  docDemo: DocumentoDemo,
  {
    versoes,
    autorId,
    equipeNome,
    nomeCom,
    arquivosParaDisco,
  }: Pick<RevisaoDemo, "versoes"> & {
    autorId: string;
    equipeNome: string;
    nomeCom: (extensao: string) => string;
    arquivosParaDisco: ArquivoParaDisco[];
  },
): Promise<void> {
  const { documentos } = repositorios;
  await documentos.salvarRevisao(documento, revisao);
  const rxx = codigoDaRevisao(revisao.numero);
  const enviados = versoes.flatMap((formatos, indice) => formatos.map((formato) => ({ versaoInterna: indice + 1, formato })));
  for (const { versaoInterna, formato } of enviados) {
    const nomeOriginal = nomeCom(descreverFormato(formato).extensao);
    const conteudo = gerarArquivoDemo(
      dadosVetoriais(docDemo, revisao.codigo, rxx, versaoInterna, revisao.estado, equipeNome),
      formato,
    );
    const chaveStorage = `projetos/${documento.projetoId}/${randomUUID()}`;
    const arquivo: Arquivo = {
      id: randomUUID(),
      revisaoId: revisao.id,
      versaoInterna,
      formato,
      tamanho: conteudo.length,
      sha256: createHash("sha256").update(conteudo).digest("hex"),
      nomeOriginal,
      chaveStorage,
      autorId,
      criadoEm: revisao.criadaEm,
      oQueMudou: null,
    };
    await documentos.acrescentarArquivo(documento, arquivo);
    await registrarEventos(
      repositorios,
      arquivoEnviado({ documento, revisao, arquivo }, { usuarioId: autorId, agora: revisao.criadaEm }),
    );
    arquivosParaDisco.push({
      chaveStorage,
      conteudo,
      tipoDeConteudo: descreverFormato(formato).tipoDeConteudo,
      nomeParaDownload: nomeParaDownload({ ...revisao, formato }),
    });
  }
}

async function gravarFluxoDemo(
  repositorios: Repositorios,
  documento: Documento,
  revisao: Revisao,
  { pedido, autorId, coordenadorId }: Pick<RevisaoDemo, "pedido"> & { autorId: string; coordenadorId: string },
): Promise<string | null> {
  const aprovada = revisao.estado !== "WIP";
  if (!aprovada && !pedido) return null;
  const em = revisao.criadaEm;
  const [autor, coordenador] = [autorId, coordenadorId].map((usuarioId) => ({ usuarioId, agora: em }));
  const dados = { projetoId: documento.projetoId, versao: revisao.versaoAtual, oQueMudou: pedido?.oQueMudou };
  const feito = pedirAprovacao({ ...revisao, estado: "WIP" }, [], dados, autor);
  await repositorios.documentos.salvarSubmissao(feito);
  await registrarEventos(repositorios, aprovacaoPedida(documento, { revisao, submissao: feito }, autor));

  const decidir = async (submissao: typeof feito, evento: Parameters<typeof registrarEventos>[1]) => {
    await repositorios.documentos.salvarSubmissao(submissao);
    await registrarEventos(repositorios, evento);
  };
  if (aprovada) {
    const submissao = aprovarPedido(feito, coordenador, null);
    await decidir(submissao, revisaoCompartilhada(documento, { revisao, submissao, conteudoProprio: false }, coordenador));
  } else if (pedido?.situacao === "DEVOLVIDA") {
    const submissao = devolverPedido(feito, pedido.motivo ?? "", coordenador, null);
    await decidir(submissao, pedidoDevolvido(documento, { revisao, submissao, conteudoProprio: false }, coordenador));
  } else if (pedido?.situacao === "CANCELADA") {
    const submissao = cancelarPedido(feito, autor, null);
    await decidir(submissao, pedidoCancelado(documento, { revisao, submissao }, autor));
  }
  if (revisao.estado === "PUBLICADO") {
    const publicada = revisao as RevisaoPublicada;
    await registrarEventos(repositorios, revisaoPublicada(documento, { publicada, conteudoProprio: false }, coordenador));
  }
  return pedido?.situacao === "PENDENTE" ? feito.id : null;
}

async function prepararDocumentosDemo(
  { unitOfWork }: Contexto,
  projetoId: string,
): Promise<{
  readonly arquivosParaDisco: ArquivoParaDisco[];
  readonly submissoesPendentesPorChave: ReadonlyMap<string, string>;
}> {
  const arquivosParaDisco: ArquivoParaDisco[] = [];
  const submissoesPendentesPorChave = new Map<string, string>();

  await unitOfWork.run(async (repositorios) => {
    const { documentos, projetos } = repositorios;
    const { codigo: codigoDaObra } = (await projetos.bloquear(projetoId))!;
    const disciplinas = await projetos.disciplinas(projetoId);
    const { fasesPorDisciplina } = await projetos.estrutura(projetoId);
    const { definicao, versao: versaoDoPadrao } = await projetos.padrao(projetoId);
    const coordenadorId = (await repositorios.usuarios.porEmail(lerEmail(COORDENADOR_DE_TESTE.email)))!.id;

    for (const deDemo of DOCUMENTOS_DEMO) {
      const { fase, tipo, folha, titulo: digitado } = deDemo;
      const disciplina = disciplinas.find(({ codigo }) => codigo === deDemo.disciplina);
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

      const { id: autorId, equipeNome } = await lerAutor(repositorios, disciplina.codigo);
      const documento = await documentos.criarOuBloquear({
        id: randomUUID(),
        projetoId,
        disciplinaId: disciplina.id,
        fase,
        chavePrancha,
        pastaId: await prepararSubpasta(repositorios, disciplina, deDemo, autorId),
        criadoEm: diasAntes(deDemo.revisoes[0].diasAtras),
      });
      const nomeDoTipo = campos.find((campo) => campo.tipo === "TIPO")?.significado ?? null;
      for (const [numero, revDemo] of deDemo.revisoes.entries()) {
        const { estado, versoes, diasAtras, pedido, ressalvas = null } = revDemo;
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
          publicadaEm: estado === "PUBLICADO" ? diasAntes(diasAtras) : null,
          publicadaPor: estado === "PUBLICADO" ? coordenadorId : null,
          ressalvas,
        };
        const nomeCom = (extensao: string) => montarNome(definicao, valores(numero), extensao);
        await gravarRevisaoDemo(repositorios, documento, revisao, deDemo, {
          versoes,
          autorId,
          equipeNome,
          nomeCom,
          arquivosParaDisco,
        });
        const submissaoPendenteId = await gravarFluxoDemo(repositorios, documento, revisao, {
          pedido,
          autorId,
          coordenadorId,
        });
        if (submissaoPendenteId) {
          submissoesPendentesPorChave.set(`${fase}:${lido.codigo}:${numero}`, submissaoPendenteId);
        }
      }
    }
  });

  return { arquivosParaDisco, submissoesPendentesPorChave };
}

async function prepararApontamentosEDestinosDemo(
  { unitOfWork }: Contexto,
  projetoId: string,
  submissoesPendentesPorChave: ReadonlyMap<string, string>,
): Promise<ArquivoParaDisco[]> {
  const imagensParaDisco: ArquivoParaDisco[] = [];

  await unitOfWork.run(async (repositorios) => {
    const { apontamentos, documentos, projetos, usuarios } = repositorios;
    await projetos.bloquear(projetoId);
    const escopoTodos: EscopoDeApontamentos = { projetoId, acesso: "TODOS_PROJETO" };
    const existentes = await apontamentos.listar(
      escopoTodos,
      { status: "TODOS" },
      { ordem: "CRIADO_EM", sentido: "CRESCENTE", pagina: 1, porPagina: 500 },
    );
    const porTitulo = new Map(existentes.itens.map(({ apontamento }) => [apontamento.titulo, apontamento]));

    const disciplinas = await projetos.disciplinas(projetoId);
    const equipes = await projetos.equipes(projetoId);
    const equipePorNome = new Map(equipes.map(({ id, nome }) => [nome, id]));

    const emTudo = { disciplinas: "TODAS", fases: "TODAS", pastas: "TODAS", estados: ESTADOS } as const;
    const escopoDocs: EscopoDeVisibilidade = { projetoId, regras: [emTudo] };
    const { linhas } = await documentos.listar(escopoDocs, {}, { ordem: "CODIGO", sentido: "CRESCENTE", pagina: 1, porPagina: 200 });
    const revisoesPorDoc = new Map<string, Awaited<ReturnType<typeof documentos.semEscopo.revisoes>>>();
    const docPorChave = new Map<string, Documento>();
    for (const { documento, exibida } of linhas) {
      docPorChave.set(`${documento.fase}:${exibida.codigo}`, documento);
      revisoesPorDoc.set(documento.id, await documentos.semEscopo.revisoes(documento.id));
    }

    const usuarioPorEmail = async (email: string) => (await usuarios.porEmail(lerEmail(email)))!.id;
    const coordenadorId = await usuarioPorEmail(COORDENADOR_DE_TESTE.email);

    for (const item of APONTAMENTOS_DEMO) {
      if (porTitulo.has(item.titulo)) continue;
      const disciplina = disciplinas.find(({ codigo }) => codigo === item.disciplina);
      if (!disciplina) continue;

      let documentoId: string | null = null;
      let revisaoId: string | null = null;
      let posicao: PosicaoNaPrancha | null = null;
      let resolvidoNaRevisaoId: string | null = null;

      if (item.prancha) {
        const doc = docPorChave.get(`${item.prancha.fase}:${item.prancha.codigo}`);
        if (!doc) continue;
        const revisoes = revisoesPorDoc.get(doc.id) ?? [];
        const alvo = revisoes.find(({ revisao }) => revisao.numero === item.prancha!.revisaoNumero);
        if (!alvo) continue;
        documentoId = doc.id;
        revisaoId = alvo.revisao.id;
        if (item.prancha.pino) {
          const pdf = arquivosDaVersao(alvo.arquivos, alvo.revisao.versaoAtual).find(({ formato }) => formato === "PDF");
          if (pdf) {
            posicao = {
              tipo: "PRANCHA",
              arquivoId: pdf.id,
              pagina: item.prancha.pino.pagina,
              x: item.prancha.pino.x,
              y: item.prancha.pino.y,
            };
          }
        }
        if (item.resolvidoNaRevisaoNumero !== undefined) {
          resolvidoNaRevisaoId =
            revisoes.find(({ revisao }) => revisao.numero === item.resolvidoNaRevisaoNumero)?.revisao.id ?? null;
        }
      }

      const documentoRelacionadoId = item.documentoRelacionado
        ? (docPorChave.get(`${item.documentoRelacionado.fase}:${item.documentoRelacionado.codigo}`)?.id ?? null)
        : null;

      const equipesVisiveisIds =
        item.visibilidade === "EQUIPES_SELECIONADAS"
          ? (item.equipesVisiveis ?? [])
              .map((nome) => equipePorNome.get(nome))
              .filter((id): id is string => Boolean(id) && id !== disciplina.equipeId)
          : [];

      const autorId = await usuarioPorEmail(item.autorEmail);
      const responsavelId = await usuarioPorEmail(item.responsavelEmail);
      const criadoEm = diasAntes(item.criadoDiasAtras);

      const novo: ApontamentoDeProjeto = {
        id: randomUUID(),
        projetoId,
        tipo: "PROJETO",
        disciplinaId: disciplina.id,
        documentoId,
        revisaoId,
        visibilidade: item.visibilidade,
        equipesVisiveisIds,
        titulo: item.titulo,
        descricao: item.descricao,
        pavimento: item.pavimento,
        local: item.local,
        prioridade: item.prioridade,
        status: item.status,
        responsavelId,
        prazo: diaDoBrasil(diasDepois(item.prazoEmDias)),
        posicao,
        documentoRelacionadoId,
        resolvidoNaRevisaoId,
        autorId,
        criadoEm,
        atualizadoEm: criadoEm,
      };
      await apontamentos.salvar(novo);
      await registrarEventos(repositorios, apontamentoCriado(novo, { usuarioId: autorId, agora: criadoEm }));
      porTitulo.set(novo.titulo, novo);

      for (const comentarioItem of item.comentarios ?? []) {
        const comentarioAutorId = await usuarioPorEmail(comentarioItem.autorEmail);
        const comentarioEm = diasAntes(comentarioItem.diasAtras);
        const comentario: ComentarioDeApontamento = {
          id: randomUUID(),
          projetoId,
          apontamentoId: novo.id,
          autorId: comentarioAutorId,
          texto: comentarioItem.texto,
          criadoEm: comentarioEm,
        };
        await apontamentos.acrescentarComentario(comentario);
        await registrarEventos(
          repositorios,
          apontamentoComentado(novo, comentario, { usuarioId: comentarioAutorId, agora: comentarioEm }),
        );
      }

      for (const imagemItem of item.imagens ?? []) {
        const imagemAutorId = await usuarioPorEmail(imagemItem.autorEmail);
        const conteudo = gerarCapturaTecnicaPng(imagemItem.nomeOriginal, item.disciplina);
        const idDaImagem = randomUUID();
        const chaveStorage = chaveDefinitivaDeImagem({ id: idDaImagem, projetoId });
        const imagem: ImagemDeApontamento = {
          id: idDaImagem,
          projetoId,
          apontamentoId: novo.id,
          formato: "PNG",
          tamanho: conteudo.length,
          sha256: createHash("sha256").update(conteudo).digest("hex"),
          nomeOriginal: imagemItem.nomeOriginal,
          chaveStorage,
          autorId: imagemAutorId,
          criadoEm,
        };
        await apontamentos.acrescentarImagem(imagem);
        await registrarEventos(
          repositorios,
          apontamentoImagemAnexada(novo, imagem, { usuarioId: imagemAutorId, agora: criadoEm }),
        );
        imagensParaDisco.push({
          chaveStorage,
          conteudo,
          tipoDeConteudo: descreverFormatoDeImagem("PNG").mime,
          nomeParaDownload: imagemItem.nomeOriginal,
        });
      }
    }

    // Propagação de fase: apontamento da fase Pré-Executivo (EHP-ARQ-PE-PL-F001) acompanha o Executivo (EHP-ARQ-EX-PL-F001)
    const apontamentoDeFaseAnterior = porTitulo.get("Conferir degrau compensado no patamar da escada enclausurada");
    const docExecutivoArq = docPorChave.get("EXECUTIVO:EHP-ARQ-EX-PL-F001");
    if (
      apontamentoDeFaseAnterior &&
      docExecutivoArq &&
      apontamentoDeFaseAnterior.documentoId &&
      apontamentoDeFaseAnterior.revisaoId
    ) {
      const propagados = await apontamentos.doDocumento(escopoTodos, docExecutivoArq.id);
      if (!propagados.some(({ apontamento }) => apontamento.id === apontamentoDeFaseAnterior.id)) {
        await apontamentos.seguirParaFase(projetoId, [apontamentoDeFaseAnterior.id], docExecutivoArq.id, diasAntes(18));
        await registrarEventos(
          repositorios,
          apontamentoSeguiuFase(
            {
              ...apontamentoDeFaseAnterior,
              documentoId: apontamentoDeFaseAnterior.documentoId,
              revisaoId: apontamentoDeFaseAnterior.revisaoId,
            },
            docExecutivoArq,
            { usuarioId: coordenadorId, agora: diasAntes(18) },
          ),
        );
      }
    }

    // Destinos de apontamentos agendados nos pedidos pendentes de aprovação
    for (const deDemo of DOCUMENTOS_DEMO) {
      const disciplina = disciplinas.find(({ codigo }) => codigo === deDemo.disciplina);
      if (!disciplina) continue;
      for (const [numero, revDemo] of deDemo.revisoes.entries()) {
        const destinosConfig = revDemo.pedido?.destinos;
        if (!destinosConfig || destinosConfig.length === 0) continue;
        const codigo = `${PROJETO_DEMO.codigo}-${deDemo.disciplina}-${deDemo.fase === "EXECUTIVO" ? "EX" : deDemo.fase === "PRE_EXECUTIVO" ? "PE" : deDemo.fase === "ANTEPROJETO" ? "AP" : "EP"}-${deDemo.tipo}-${deDemo.folha}`;
        const submissaoId = submissoesPendentesPorChave.get(`${deDemo.fase}:${codigo}:${numero}`);
        if (!submissaoId) continue;

        const destinos: DestinoDeApontamentoNoPedido[] = [];
        for (const item of destinosConfig) {
          const ap = porTitulo.get(item.tituloDoApontamento);
          if (!ap) continue;
          if (item.destino === "RESOLVER") {
            destinos.push({ apontamentoId: ap.id, destino: "RESOLVER" });
          } else if (item.novaVisibilidade === "TODAS_EQUIPES") {
            destinos.push({
              apontamentoId: ap.id,
              destino: "LIBERAR_VISIBILIDADE",
              novaVisibilidade: "TODAS_EQUIPES",
              novasEquipesIds: [],
              novoResponsavelId: item.novoResponsavelEmail ? await usuarioPorEmail(item.novoResponsavelEmail) : null,
            });
          } else {
            const novasEquipesIds = (item.novasEquipesNomes ?? [])
              .map((nome) => equipePorNome.get(nome))
              .filter((id): id is string => Boolean(id));
            destinos.push({
              apontamentoId: ap.id,
              destino: "LIBERAR_VISIBILIDADE",
              novaVisibilidade: "EQUIPES_SELECIONADAS",
              novasEquipesIds,
              novoResponsavelId: item.novoResponsavelEmail ? await usuarioPorEmail(item.novoResponsavelEmail) : null,
            });
          }
        }
        if (destinos.length > 0) {
          await apontamentos.salvarDestinosDoPedido(projetoId, submissaoId, destinos);
        }
      }
    }
  });

  return imagensParaDisco;
}

async function gravarEmDisco(pastaLocal: string, arquivos: readonly ArquivoParaDisco[]): Promise<void> {
  const emDisco = new ArquivosEmDisco(pastaLocal);
  for (const { chaveStorage, conteudo, tipoDeConteudo, nomeParaDownload: nome } of arquivos) {
    if (await emDisco.ler(chaveStorage)) continue;
    await emDisco.gravar(chaveStorage, Readable.from([conteudo]), {
      tamanho: conteudo.length,
      etag: createHash("md5").update(conteudo).digest("hex"),
      tipoDeConteudo,
      nomeParaDownload: nome,
    });
  }
}

await executarScript(async () => {
  const config = lerConfig(process.env);
  if (config.runtime !== "local") throw invalido("O projeto de demonstração só existe no modo local.");

  const administrador = await prepararConta(ADMINISTRADOR_DE_TESTE, config.pastaLocal);
  await concederAdministrador(administrador, ADMINISTRADOR_DE_TESTE.email);
  const contas = new Map<string, ContextoDeArquivos>();
  for (const participante of PARTICIPANTES_DE_TESTE) {
    contas.set(participante.email, await prepararConta(participante, config.pastaLocal));
  }

  const projetoId = await prepararProjetoDemo(administrador);
  await prepararEquipesEMembros(administrador, projetoId);
  const { arquivosParaDisco, submissoesPendentesPorChave } = await prepararDocumentosDemo(administrador, projetoId);
  await gravarEmDisco(config.pastaLocal, arquivosParaDisco);
  const imagensParaDisco = await prepararApontamentosEDestinosDemo(administrador, projetoId, submissoesPendentesPorChave);
  await gravarEmDisco(config.pastaLocal, imagensParaDisco);
  await simularAtividadeDemo(contas, projetoId, agora);

  console.log(
    `Projeto demo "${PROJETO_DEMO.nome}" (${PROJETO_DEMO.codigo}) pronto: ` +
      `${DOCUMENTOS_DEMO.length} documentos vetoriais, ${APONTAMENTOS_DEMO.length} apontamentos, aprovações e avisos.`,
  );
});
