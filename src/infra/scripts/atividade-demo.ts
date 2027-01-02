import { diaDoBrasil } from "@/core/domain/dia";
import { ESTADOS } from "@/core/domain/documento";
import { invalido } from "@/core/domain/erros";
import type { Membro } from "@/core/domain/membro";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { listarPessoas } from "@/core/use-cases/abrir-projeto";
import { liberarAcesso } from "@/core/use-cases/acesso-a-pasta";
import { encerrarApontamento, reabrirApontamento, resolverApontamento } from "@/core/use-cases/alterar-status-apontamento";
import { atualizarApontamento } from "@/core/use-cases/atualizar-apontamento";
import { comentarApontamento } from "@/core/use-cases/comentar-apontamento";
import { aprovarEmLote, devolverPedido } from "@/core/use-cases/decidir-pedido";
import { emitirDownload } from "@/core/use-cases/emitir-download";
import type { ContextoDeArquivos } from "@/core/use-cases/iniciar-envio";
import { listarAvisos } from "@/core/use-cases/listar-avisos";
import { marcarTodosOsAvisosLidos } from "@/core/use-cases/marcar-avisos-lidos";
import { pedirAprovacao } from "@/core/use-cases/pedir-aprovacao";
import { publicarRevisao } from "@/core/use-cases/publicar-revisao";

const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;
const DO_LOTE = ["EHP-ARQ-EX-DT-F002", "EHP-ARQ-EX-DT-F003", "EHP-ARQ-EX-DT-F004"];

async function lerProjeto({ documentos, apontamentos }: Repositorios, projetoId: string) {
  const emTudo = { disciplinas: "TODAS", fases: "TODAS", pastas: "TODAS", estados: ESTADOS } as const;
  const { linhas } = await documentos.listar(
    { projetoId, regras: [emTudo] },
    {},
    { ordem: "CODIGO", sentido: "CRESCENTE", pagina: 1, porPagina: 200 },
  );
  const { itens } = await apontamentos.listar(
    { projetoId, acesso: "TODOS_PROJETO" },
    { status: "TODOS" },
    { ordem: "CRIADO_EM", sentido: "CRESCENTE", pagina: 1, porPagina: 500 },
  );
  const revisoes = new Map(
    await Promise.all(
      linhas.map(async ({ documento, exibida }) => [exibida.codigo, await documentos.semEscopo.revisoes(documento.id)] as const),
    ),
  );
  return { documentos: new Map(linhas.map(({ documento, exibida }) => [exibida.codigo, documento])), revisoes, itens };
}

const exigir = <T>(valor: T | undefined, oQue: string): T => {
  if (valor === undefined) throw invalido(`O projeto demo foi alterado e não tem mais ${oQue}. Para semear do zero, use outra pasta em APP_LOCAL_DIR.`);
  return valor;
};

/**
 * Um dia de trabalho, pelos casos de uso, para a página Avisos ter um pouco de tudo: o que é antigo já lido, e o de
 * hoje por ler. Repetir o script não repete o dia: o lote, que fecha a simulação, só existe uma vez.
 */
export async function simularAtividadeDemo(
  contas: ReadonlyMap<string, ContextoDeArquivos>,
  projetoId: string,
  agora: Date,
): Promise<void> {
  const em = (email: string, horasAtras: number): ContextoDeArquivos => ({
    ...exigir(contas.get(`${email}@teste.local`), email),
    agora: new Date(agora.getTime() - horasAtras * HORA),
  });
  const { documentos, revisoes, itens } = await em("coordenador", 0).unitOfWork.run((repositorios) =>
    lerProjeto(repositorios, projetoId),
  );
  const doDocumento = (codigo: string) => exigir(revisoes.get(codigo), codigo);
  if (DO_LOTE.every((codigo) => doDocumento(codigo)[0].submissoes.length > 0)) return;

  const documento = (codigo: string) => ({ projetoId, documentoId: exigir(documentos.get(codigo), codigo).id });
  const apontamento = (titulo: string) => ({
    projetoId,
    apontamentoId: exigir(itens.find((item) => item.apontamento.titulo === titulo), `o apontamento “${titulo}”`).apontamento.id,
  });
  const pedir = async (email: string, horasAtras: number, codigo: string, oQueMudou?: string) =>
    (await pedirAprovacao(em(email, horasAtras), { ...documento(codigo), numero: 0, versao: 1, oQueMudou })).submissaoId;

  const coordenador = em("coordenador", 0);
  const { membros, disciplinas } = await listarPessoas(coordenador, projetoId);
  const membroDe = (email: string): Membro =>
    exigir(membros.find(({ pessoa }) => String(pessoa.email) === `${email}@teste.local`), email).membro;

  for (const { pessoa } of membros) {
    const contexto = em(String(pessoa.email).replace("@teste.local", ""), 23);
    const { ultimoId } = await listarAvisos(contexto, { projetoId });
    if (ultimoId) await marcarTodosOsAvisosLidos(contexto, { projetoId, ultimoId });
  }

  const formas = doDocumento("EHP-EST-EX-PL-F001");
  const baixada = exigir(formas.find(({ revisao }) => revisao.estado === "PUBLICADO"), "formas publicadas");
  const nova = exigir(formas.find(({ revisao }) => revisao.estado === "COMPARTILHADO"), "formas compartilhadas");
  await emitirDownload(em("obra", 22), { projetoId, arquivoId: baixada.arquivos[0].id });
  await publicarRevisao(em("coordenador", 21), {
    ...documento("EHP-EST-EX-PL-F001"),
    revisaoId: nova.revisao.id,
    ressalvas: "Conferir na obra a cota do pilar P4 antes de montar as formas.",
  });

  const cobertura = exigir(documentos.get("EHP-ARQ-EX-PL-F003"), "planta da cobertura");
  await liberarAcesso(em("coordenador", 20), {
    projetoId,
    disciplinaId: exigir(disciplinas.find(({ codigo }) => codigo === "ARQ"), "Arquitetura").id,
    fase: cobertura.fase,
    pastaId: cobertura.pastaId,
    para: { tipo: "MEMBRO", id: membroDe("obra").id },
    estados: ["COMPARTILHADO"],
    ultimoDia: diaDoBrasil(new Date(agora.getTime() + 30 * DIA)),
  });

  await atualizarApontamento(em("coordenador", 6), {
    ...apontamento("Definir rota de fibra óptica e interfonia entre portaria e prumada"),
    responsavelId: membroDe("projetista.arq").usuarioId,
  });
  const shaft = apontamento("Dimensão do shaft hidráulico junto ao banho social");
  await atualizarApontamento(em("projetista.arq", 5.5), { ...shaft, prazo: diaDoBrasil(new Date(agora.getTime() + 7 * DIA)) });
  await comentarApontamento(em("projetista.hid", 4.2), { ...shaft, texto: "Com o novo prazo, fecho a prumada junto com o barrilete." });
  await comentarApontamento(em("projetista.est", 4), { ...shaft, texto: "A viga V105 não muda. Podem seguir com 60x65 cm." });
  await resolverApontamento(em("projetista.arq", 3), apontamento("Conferir degrau compensado no patamar da escada enclausurada"));
  await encerrarApontamento(em("coordenador", 2.5), apontamento("Sobrecarga da laje L102 na área de gerador e subestação"));
  await reabrirApontamento(em("coordenador", 1), apontamento("Conflito do quadro QDL-01 com folha aberta da porta de acesso"));

  const devolvido = await pedir("projetista.ele", 4.5, "EHP-ELE-EX-PL-F002");
  await devolverPedido(em("coordenador", 3.5), {
    projetoId,
    submissaoId: devolvido,
    motivo: "Falta a carga do carregador de veículos no quadro da garagem.",
  });
  await pedir("projetista.hid", 2, "EHP-HID-EX-DT-F001", "Detalhe do registro geral e do hidrômetro individual.");
  const submissoes: string[] = [];
  for (const codigo of DO_LOTE) submissoes.push(await pedir("projetista.arq", 5, codigo));
  const resultados = await aprovarEmLote(em("coordenador", 1.5), { projetoId, submissoes }, (falha) => {
    throw falha;
  });
  const recusado = resultados.find(({ motivo }) => motivo !== null);
  if (recusado) throw invalido(`O lote do projeto demo não foi aprovado: ${recusado.motivo}`);
}
