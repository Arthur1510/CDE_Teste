import { LIMITE_DO_LOTE, type LinhaConferida, type LinhaInformada, type OpcaoDeRevisao } from "@/core/domain/envio";
import type { ChaveDoCampo, ValoresDosCampos } from "@/core/domain/padrao-nomenclatura";
import type { ArquivoConfirmado } from "@/core/use-cases/confirmar-envio";

export const TRANSFERENCIAS_SIMULTANEAS = 3;

/** De onde "Tentar de novo" recomeça. */
type Retomada =
  /** `naFila`: o envio já tinha sido pedido, e a linha segue sozinha se continuar pronta. */
  | { readonly de: "CONFERENCIA"; readonly naFila: boolean }
  /** O arquivo já chegou ao armazenamento. */
  | { readonly de: "CONFIRMACAO"; readonly envioId: string };

export type Etapa =
  | { readonly nome: "CONFERINDO"; readonly naFila: boolean }
  | { readonly nome: "COM_PROBLEMA" }
  | { readonly nome: "PRONTA"; readonly naFila: boolean }
  /** Até o servidor autorizar o envio. */
  | { readonly nome: "CALCULANDO_HASH" }
  | { readonly nome: "ENVIANDO"; readonly envioId: string; readonly percentual: number }
  | { readonly nome: "CONFIRMANDO"; readonly envioId: string }
  | { readonly nome: "CONCLUIDA"; readonly confirmado: ArquivoConfirmado }
  | { readonly nome: "COM_FALHA"; readonly mensagem: string; readonly retomada: Retomada };

export interface LinhaDoLote {
  readonly id: number;
  readonly nome: string;
  readonly tamanho: number;
  readonly correcoes: ValoresDosCampos;
  readonly titulo: string;
  readonly oQueMudou: string;
  /** O `id` da linha em que o texto foi digitado, se ele veio de outra do mesmo documento. */
  readonly oQueMudouDe: number | null;
  /** A última leitura do servidor. Continua à vista enquanto outra é feita. */
  readonly conferida: LinhaConferida | null;
  /** Cresce a cada vez que o envio começa. */
  readonly tentativa: number;
  readonly etapa: Etapa;
}

/** O de um documento inteiro: pedir no primeiro arquivo travaria a revisão antes de os outros chegarem. */
export interface PedidoDeAprovacao {
  /** O da primeira linha recebida. */
  readonly id: number;
  readonly documentoId: string;
  /** Igual ao das linhas do mesmo documento que ainda faltam. */
  readonly documento: string | null;
  readonly linhas: readonly number[];
  readonly numero: number;
  readonly versao: number;
  readonly oQueMudou: string;
  readonly tentativa: number;
  readonly etapa:
    | { readonly nome: "ESPERANDO" }
    | { readonly nome: "PEDINDO" }
    | { readonly nome: "FEITO" }
    | { readonly nome: "COM_FALHA"; readonly mensagem: string };
}

export interface Lote {
  readonly linhas: readonly LinhaDoLote[];
  /** A opção da tela, uma só para o lote. */
  readonly pedirAprovacao: boolean;
  readonly pedidosDeAprovacao: readonly PedidoDeAprovacao[];
  /** O número da última mudança que exige conferir o lote. */
  readonly pedido: number;
  /** O primeiro pedido que já descreve as linhas de agora: a resposta a um anterior não serve. */
  readonly alteradoEm: number;
  /** O pedido que o servidor está respondendo. Um por vez: os seguintes esperam e viram um só. */
  readonly emConferencia: number | null;
}

export const LOTE_VAZIO: Lote = {
  linhas: [],
  pedirAprovacao: true,
  pedidosDeAprovacao: [],
  pedido: 0,
  alteradoEm: 0,
  emConferencia: null,
};

type CampoCorrigivel = ChaveDoCampo | "TITULO" | "O_QUE_MUDOU";
interface DeUmaTentativa {
  readonly id: number;
  readonly tentativa: number;
}

export type EventoDoLote =
  | { readonly tipo: "ACRESCENTADOS"; readonly arquivos: readonly Pick<LinhaDoLote, "id" | "nome" | "tamanho">[] }
  | { readonly tipo: "CORRIGIDA"; readonly id: number; readonly campo: CampoCorrigivel; readonly valor: string }
  | { readonly tipo: "REMOVIDA"; readonly id: number }
  /** Os enviados ou, sem eles, tudo o que não está em envio. Os que têm pedido por fazer não contam como enviados. */
  | { readonly tipo: "LIMPADAS" }
  | {
      readonly tipo: "CONFERIDAS";
      readonly pedido: number;
      readonly linhas: readonly { readonly id: number; readonly conferida: LinhaConferida }[];
    }
  | { readonly tipo: "CONFERENCIA_FALHOU"; readonly pedido: number; readonly mensagem: string }
  | { readonly tipo: "ENVIO_PEDIDO" }
  | { readonly tipo: "INICIADA"; readonly id: number }
  | ({ readonly tipo: "AUTORIZADA"; readonly envioId: string } & DeUmaTentativa)
  | ({ readonly tipo: "PROGREDIU"; readonly percentual: number } & DeUmaTentativa)
  | ({ readonly tipo: "TRANSFERIDA" } & DeUmaTentativa)
  | ({ readonly tipo: "CONFIRMADA"; readonly confirmado: ArquivoConfirmado } & DeUmaTentativa)
  | ({ readonly tipo: "FALHOU"; readonly mensagem: string; readonly soFaltaConfirmar: boolean } & DeUmaTentativa)
  | { readonly tipo: "TENTADA_DE_NOVO"; readonly id: number }
  | { readonly tipo: "OPCAO_ESCOLHIDA"; readonly pedirAprovacao: boolean }
  /** Nos eventos do pedido, o `id` é o dele. */
  | { readonly tipo: "PEDIDO_INICIADO"; readonly id: number }
  | ({ readonly tipo: "PEDIDO_FEITO" } & DeUmaTentativa)
  | ({ readonly tipo: "PEDIDO_FALHOU"; readonly mensagem: string } & DeUmaTentativa)
  | { readonly tipo: "PEDIDO_TENTADO_DE_NOVO"; readonly id: number };

const naFila = ({ etapa }: LinhaDoLote) => "naFila" in etapa && etapa.naFila;

const transferindo = ({ etapa: { nome } }: LinhaDoLote) => nome === "CALCULANDO_HASH" || nome === "ENVIANDO";

/** O envio foi pedido e ainda não terminou: sair da tela o interromperia. */
export const emAndamento = (linha: LinhaDoLote): boolean =>
  naFila(linha) || transferindo(linha) || linha.etapa.nome === "CONFIRMANDO";

const antesDoEnvio = ({ etapa: { nome } }: LinhaDoLote) =>
  nome === "CONFERINDO" || nome === "COM_PROBLEMA" || nome === "PRONTA";

export const podeCorrigir = (linha: LinhaDoLote): boolean => antesDoEnvio(linha) && !naFila(linha);

/** Durante a confirmação, o documento já pode ter sido criado. */
export const podeRemover = ({ etapa: { nome } }: LinhaDoLote): boolean => nome !== "CONFIRMANDO";

export const cabem = ({ linhas }: Lote, quantidade: number): boolean => linhas.length + quantidade <= LIMITE_DO_LOTE;

/** A correção, até o servidor responder; depois, o valor como ele o leu. */
export function valorDoCampo({ correcoes, conferida, etapa }: LinhaDoLote, chave: ChaveDoCampo): string {
  const lido = conferida?.campos.find((campo) => campo.chave === chave)?.valor;
  return (etapa.nome === "CONFERINDO" ? (correcoes[chave] ?? lido) : (lido ?? correcoes[chave])) ?? "";
}

/** Nula enquanto a revisão da linha não é uma das que o servidor aceita. */
export const opcaoEscolhida = (linha: LinhaDoLote): OpcaoDeRevisao | null =>
  linha.conferida?.opcoesDeRevisao?.find(({ rxx }) => rxx === valorDoCampo(linha, "REVISAO")) ?? null;

/** O projeto já tem uma revisão deste documento. */
export const jaExiste = ({ conferida }: LinhaDoLote): boolean =>
  conferida?.opcoesDeRevisao?.every(({ efeito }) => efeito.tipo !== "PRIMEIRO_ENVIO") ?? false;

/** Igual para os arquivos do mesmo documento; nula se o servidor ainda não o reconheceu. */
const documentoDaLinha = (linha: LinhaDoLote) => documentoCom(linha, (chave) => valorDoCampo(linha, chave));

/** Sem as correções que o servidor ainda não leu. */
const documentoLido = (linha: LinhaDoLote) =>
  documentoCom(linha, (chave) => linha.conferida!.campos.find((campo) => campo.chave === chave)!.valor);

function documentoCom({ conferida }: LinhaDoLote, valor: (chave: ChaveDoCampo) => string): string | null {
  if (!conferida?.opcoesDeRevisao) return null;
  const doCodigo = conferida.campos.filter(({ chave }) => chave !== "REVISAO" && chave !== "DESCRICAO");
  return JSON.stringify(doCodigo.map(({ chave }) => valor(chave)));
}

/** Uma concluída só guarda o lugar, para os números das outras baterem: o mesmo nome, agora, é uma nova versão. */
const LUGAR_VAGO: LinhaInformada = { nome: "", tamanho: 0 };

export const informar = ({ nome, tamanho, correcoes, titulo, oQueMudou }: LinhaDoLote): LinhaInformada => ({
  nome,
  tamanho,
  correcoes,
  titulo,
  oQueMudou: oQueMudou || undefined,
});

/** Na ordem da tela, porque as mensagens do servidor citam as linhas pela posição. */
export const arquivosAConferir = ({ linhas }: Lote): LinhaInformada[] =>
  linhas.map((linha) => (linha.etapa.nome === "CONCLUIDA" ? LUGAR_VAGO : informar(linha)));

const vagas = ({ linhas }: Lote) => TRANSFERENCIAS_SIMULTANEAS - linhas.filter(transferindo).length;

/** Os `id` que já podem começar. */
export const proximasDaFila = (lote: Lote): number[] =>
  lote.linhas
    .filter((linha) => linha.etapa.nome === "PRONTA" && naFila(linha))
    .slice(0, vagas(lote))
    .map(({ id }) => id);

const porSair = ({ etapa: { nome } }: PedidoDeAprovacao) => nome === "ESPERANDO" || nome === "PEDINDO";

export const podeTrocarOpcao = ({ linhas, pedidosDeAprovacao }: Lote): boolean =>
  !linhas.some(emAndamento) && !pedidosDeAprovacao.some(porSair);

export const pedidoDaLinha = ({ pedidosDeAprovacao }: Pick<Lote, "pedidosDeAprovacao">, id: number): PedidoDeAprovacao | null =>
  pedidosDeAprovacao.find(({ linhas }) => linhas.includes(id)) ?? null;

/** Os `id` dos que já podem ser feitos: nenhum outro arquivo do documento falta chegar. */
export function pedidosProntos({ linhas, pedidosDeAprovacao }: Lote): number[] {
  const esperando = pedidosDeAprovacao.filter(({ etapa }) => etapa.nome === "ESPERANDO");
  if (esperando.length === 0) return [];
  const faltam = linhas.filter(({ etapa }) => etapa.nome !== "CONCLUIDA");
  // Até a resposta, a linha pode ser de qualquer documento. O nome ilegível, já lido, não segura os outros.
  if (faltam.some(({ etapa }) => etapa.nome === "CONFERINDO")) return [];
  const documentos = new Set(faltam.map(documentoDaLinha));
  documentos.delete(null);
  return esperando.filter(({ documento }) => !documentos.has(documento)).map(({ id }) => id);
}

export function resumirPedidos({ pedidosDeAprovacao }: Lote) {
  const em = (nome: PedidoDeAprovacao["etapa"]["nome"]) => pedidosDeAprovacao.filter(({ etapa }) => etapa.nome === nome).length;
  return { porSair: pedidosDeAprovacao.filter(porSair).length, comFalha: em("COM_FALHA"), feitos: em("FEITO") };
}

/** As que "Limpar enviados" tira. */
const enviadasSemPendencia = ({ linhas, pedidosDeAprovacao }: Lote): ReadonlySet<number> => {
  const pendentes = new Set(pedidosDeAprovacao.filter(({ etapa }) => etapa.nome !== "FEITO").flatMap((pedido) => pedido.linhas));
  return new Set(linhas.filter(({ id, etapa }) => etapa.nome === "CONCLUIDA" && !pendentes.has(id)).map(({ id }) => id));
};

export function podeLimpar(lote: Lote): "ENVIADOS" | "TUDO" | null {
  if (enviadasSemPendencia(lote).size > 0) return "ENVIADOS";
  return limpar(lote) === lote ? null : "TUDO";
}

export function resumir({ linhas }: Lote) {
  const contar = (condicao: (linha: LinhaDoLote) => boolean) => linhas.filter(condicao).length;
  const paradaEm = (nome: Etapa["nome"]) => contar((linha) => linha.etapa.nome === nome && !emAndamento(linha));
  return {
    total: linhas.length,
    conferindo: paradaEm("CONFERINDO"),
    comProblema: paradaEm("COM_PROBLEMA"),
    prontas: paradaEm("PRONTA"),
    emEnvio: contar(emAndamento),
    concluidas: paradaEm("CONCLUIDA"),
    comFalha: paradaEm("COM_FALHA"),
  };
}

export type ResumoDoLote = ReturnType<typeof resumir>;

function pedirConferencia(lote: Lote, alteradoEm = lote.pedido + 1): Lote {
  const pedido = lote.pedido + 1;
  return { ...lote, pedido, alteradoEm, emConferencia: lote.emConferencia ?? pedido };
}

/** As mensagens de repetição, de revisões e de títulos diferentes citam as linhas pela posição. */
const podeCitarPosicoes = (linha: LinhaDoLote) =>
  antesDoEnvio(linha) &&
  (linha.etapa.nome === "CONFERINDO" ||
    linha.conferida === null ||
    linha.conferida.avisos.length > 0 ||
    linha.conferida.problemas.some(({ campo }) => campo === "NOME" || campo === "REVISAO"));

/** O arquivo que chegou mudou as opções de revisão deles. Quem está na fila é conferido de novo ao começar. */
function algumEsperaPorConcluido({ linhas }: Lote): boolean {
  const concluidos = new Set(linhas.filter(({ etapa }) => etapa.nome === "CONCLUIDA").map(documentoDaLinha));
  concluidos.delete(null);
  return concluidos.size > 0 && linhas.some((linha) => podeCorrigir(linha) && concluidos.has(documentoDaLinha(linha)));
}

const precisaReconferir = (lote: Lote) =>
  lote.linhas.some(podeCitarPosicoes) || (lote.emConferencia !== null && lote.linhas.some(antesDoEnvio));

/** `mudar` devolve nulo se a transição não cabe na etapa atual: o lote volta sem mudança. */
function mudarLinha(lote: Lote, id: number, mudar: (linha: LinhaDoLote) => Partial<LinhaDoLote> | null): Lote {
  const indice = lote.linhas.findIndex((linha) => linha.id === id);
  if (indice === -1) return lote;
  const mudanca = mudar(lote.linhas[indice]);
  return mudanca ? { ...lote, linhas: lote.linhas.with(indice, { ...lote.linhas[indice], ...mudanca }) } : lote;
}

/** Só a tentativa atual muda a linha: o que chega de uma anterior é ignorado. */
const avancar = (lote: Lote, { id, tentativa }: DeUmaTentativa, proxima: (etapa: Etapa) => Etapa | null): Lote =>
  mudarLinha(lote, id, (linha) => {
    const etapa = linha.tentativa === tentativa ? proxima(linha.etapa) : null;
    return etapa && { etapa };
  });

const depoisDe = (mudado: Lote, original: Lote, seguir: (lote: Lote) => Lote) =>
  mudado === original ? original : seguir(mudado);

function corrigir(lote: Lote, { id, campo, valor }: Extract<EventoDoLote, { tipo: "CORRIGIDA" }>): Lote {
  const corrigida = lote.linhas.find((linha) => linha.id === id);
  if (!corrigida || !podeCorrigir(corrigida) || lerCampo(corrigida, campo) === valor) return lote;
  const documento = documentoDaLinha(corrigida);
  const textoUnico = campo === "O_QUE_MUDOU" && lote.pedirAprovacao;
  const vaiJunto = (linha: LinhaDoLote) =>
    documento !== null &&
    (textoUnico ? linha.etapa.nome !== "CONCLUIDA" : podeCorrigir(linha)) &&
    documentoDaLinha(linha) === documento &&
    lerCampo(linha, campo) !== valor &&
    (textoUnico || acompanha(linha, corrigida, campo, valor));
  const linhas = lote.linhas.map((linha): LinhaDoLote => {
    if (linha !== corrigida && !vaiJunto(linha)) return linha;
    if (!podeCorrigir(linha)) return { ...linha, ...correcaoDe(linha, corrigida, campo, valor) };
    return { ...linha, ...correcaoDe(linha, corrigida, campo, valor), etapa: { nome: "CONFERINDO", naFila: false } };
  });
  return pedirConferencia({ ...lote, linhas });
}

function lerCampo(linha: LinhaDoLote, campo: CampoCorrigivel): string {
  if (campo === "TITULO") return linha.titulo;
  return campo === "O_QUE_MUDOU" ? linha.oQueMudou : valorDoCampo(linha, campo);
}

function correcaoDe(linha: LinhaDoLote, origem: LinhaDoLote, campo: CampoCorrigivel, valor: string): Partial<LinhaDoLote> {
  if (campo === "TITULO") return { titulo: valor };
  if (campo === "O_QUE_MUDOU") return { oQueMudou: valor, oQueMudouDe: linha === origem ? null : origem.id };
  return { correcoes: { ...linha.correcoes, [campo]: valor } };
}

/** Os arquivos de um documento seguem na mesma revisão; o que a pessoa escreveu em outro, porém, não se perde. */
function acompanha(linha: LinhaDoLote, corrigida: LinhaDoLote, campo: CampoCorrigivel, valor: string): boolean {
  if (campo === "REVISAO") return corrigida.conferida!.opcoesDeRevisao!.some(({ rxx }) => rxx === valor);
  return campo === "O_QUE_MUDOU" && (linha.oQueMudou === "" || linha.oQueMudouDe === corrigida.id);
}

/** Se as linhas mudaram depois do pedido, elas ficam como estão, e o lote é conferido de novo. */
function receberResposta(lote: Lote, pedido: number, mudar: (linha: LinhaDoLote) => LinhaDoLote): Lote {
  if (pedido !== lote.emConferencia) return lote;
  if (pedido < lote.alteradoEm) return { ...lote, emConferencia: lote.pedido };
  const linhas = lote.linhas.map(mudar);
  // Só houve arquivos concluídos desde o pedido. Sem uma mensagem que possa citá-los, conferir de novo a cada um
  // atrasaria o lote inteiro.
  const repetir =
    pedido < lote.pedido && (linhas.some(podeCitarPosicoes) || algumEsperaPorConcluido({ ...lote, linhas }));
  return { ...lote, linhas, emConferencia: repetir ? lote.pedido : null };
}

function receberConferidas(lote: Lote, { pedido, linhas }: Extract<EventoDoLote, { tipo: "CONFERIDAS" }>): Lote {
  const respostas = new Map(linhas.map(({ id, conferida }) => [id, conferida]));
  const recebido = receberResposta(lote, pedido, (linha) => {
    const conferida = respostas.get(linha.id);
    if (!conferida || !antesDoEnvio(linha)) return linha;
    const pronta = conferida.problemas.length === 0;
    return { ...linha, conferida, etapa: pronta ? { nome: "PRONTA", naFila: naFila(linha) } : { nome: "COM_PROBLEMA" } };
  });
  if (recebido.linhas === lote.linhas) return recebido;
  if (!lote.pedirAprovacao) return levarOQueMudou(recebido, lote);
  const jaEra = (linha: LinhaDoLote, indice: number) => documentoLido(lote.linhas[indice]) === documentoDaLinha(linha);
  return unificarOQueMudou(recebido, jaEra);
}

const textoRecusado = ({ conferida }: LinhaDoLote) =>
  conferida?.problemas.some(({ campo }) => campo === "O_QUE_MUDOU") ?? false;

/** Com a opção marcada, há um só texto por documento: o de quem já era dele, ou do pedido que espera, vale para quem chega. */
function unificarOQueMudou(lote: Lote, jaEra: (linha: LinhaDoLote, indice: number) => boolean): Lote {
  interface Origem {
    readonly texto: string;
    readonly de: number;
    readonly chegou: boolean;
  }
  const origens = new Map<string, Origem>();
  const anotar = (documento: string | null, origem: Origem) => {
    if (documento !== null && origem.texto !== "" && !origens.has(documento)) origens.set(documento, origem);
  };
  const anotarLinhas = (chegou: boolean) =>
    lote.linhas.forEach((linha, indice) => {
      if (linha.etapa.nome === "CONCLUIDA" || textoRecusado(linha) || jaEra(linha, indice) === chegou) return;
      anotar(documentoDaLinha(linha), { texto: linha.oQueMudou, de: linha.oQueMudouDe ?? linha.id, chegou });
    });
  anotarLinhas(false);
  for (const { documento, oQueMudou, id, etapa } of lote.pedidosDeAprovacao) {
    if (etapa.nome === "ESPERANDO" || etapa.nome === "COM_FALHA") anotar(documento, { texto: oQueMudou, de: id, chegou: false });
  }
  anotarLinhas(true);
  if (origens.size === 0) return lote;
  const linhas = lote.linhas.map((linha, indice) => {
    const documento = documentoDaLinha(linha);
    const origem = documento === null ? undefined : origens.get(documento);
    // Quem já era do documento só muda se ele ainda não tinha texto: apagado pela pessoa, não volta sozinho.
    if (!origem || linha.oQueMudou === origem.texto || !podeCorrigir(linha) || textoRecusado(linha)) return linha;
    if (jaEra(linha, indice) && !origem.chegou) return linha;
    return { ...linha, oQueMudou: origem.texto, oQueMudouDe: linha.id === origem.de ? null : origem.de };
  });
  return { ...lote, linhas };
}

/** A quem acabou de ser reconhecido como de um documento já anotado, por ter sido acrescentado ou corrigido depois. */
function levarOQueMudou(lote: Lote, anterior: Lote): Lote {
  const anotadas = new Map<string | null, LinhaDoLote>();
  for (const linha of lote.linhas) {
    const documento = documentoDaLinha(linha);
    if (linha.oQueMudou === "" || textoRecusado(linha) || linha.etapa.nome === "CONCLUIDA" || anotadas.has(documento)) continue;
    anotadas.set(documento, linha);
  }
  anotadas.delete(null);
  if (anotadas.size === 0) return lote;
  const linhas = lote.linhas.map((linha, indice) => {
    const documento = documentoDaLinha(linha);
    const origem = anotadas.get(documento);
    const jaEra = documentoDaLinha(anterior.linhas[indice]) === documento;
    if (!origem || jaEra || linha.oQueMudou !== "" || !podeCorrigir(linha)) return linha;
    return { ...linha, oQueMudou: origem.oQueMudou, oQueMudouDe: origem.oQueMudouDe ?? origem.id };
  });
  return { ...lote, linhas };
}

function tentarDeNovo(lote: Lote, id: number): Lote {
  const linha = lote.linhas.find((candidata) => candidata.id === id);
  if (linha?.etapa.nome !== "COM_FALHA") return lote;
  const { retomada } = linha.etapa;
  if (retomada.de === "CONFIRMACAO") {
    const etapa = { nome: "CONFIRMANDO", envioId: retomada.envioId } as const;
    return mudarLinha(lote, id, ({ tentativa }) => ({ tentativa: tentativa + 1, etapa }));
  }
  // O que causou a falha pode ter mudado o que o arquivo precisa ter, como a revisão esperada.
  return pedirConferencia(mudarLinha(lote, id, () => ({ etapa: { nome: "CONFERINDO", naFila: retomada.naFila } })));
}

function manter(lote: Lote, condicao: (linha: LinhaDoLote) => boolean): Lote {
  const linhas = lote.linhas.filter(condicao);
  if (linhas.length === lote.linhas.length) return lote;
  const ficam = new Set(linhas.map(({ id }) => id));
  const pedidosDeAprovacao = lote.pedidosDeAprovacao.filter((pedido) => porSair(pedido) || pedido.linhas.some((id) => ficam.has(id)));
  const menor = { ...lote, linhas, pedidosDeAprovacao };
  return precisaReconferir(menor) ? pedirConferencia(menor) : menor;
}

function limpar(lote: Lote): Lote {
  const enviadas = enviadasSemPendencia(lote);
  if (enviadas.size > 0) return manter(lote, ({ id }) => !enviadas.has(id));
  const comPedidoPorSair = new Set(lote.pedidosDeAprovacao.filter(porSair).flatMap((pedido) => pedido.linhas));
  return manter(lote, (linha) => emAndamento(linha) || comPedidoPorSair.has(linha.id));
}

/** O arquivo recebido entra no pedido do documento que ainda não saiu, com a versão e o texto mais recentes. */
function registrarNoPedido(lote: Lote, linha: LinhaDoLote, { documentoId, numero, versaoInterna }: ArquivoConfirmado): Lote {
  const { pedidosDeAprovacao: pedidos, pedirAprovacao } = lote;
  const indice = pedidos.findIndex(
    (pedido) => pedido.documentoId === documentoId && (pedido.etapa.nome === "ESPERANDO" || pedido.etapa.nome === "COM_FALHA"),
  );
  if (indice === -1) {
    if (!pedirAprovacao) return lote;
    const novo: PedidoDeAprovacao = {
      id: linha.id,
      documentoId,
      documento: documentoDaLinha(linha),
      linhas: [linha.id],
      numero,
      versao: versaoInterna,
      oQueMudou: linha.oQueMudou,
      tentativa: 0,
      etapa: { nome: "ESPERANDO" },
    };
    return { ...lote, pedidosDeAprovacao: [...pedidos, novo] };
  }
  const atual = pedidos[indice];
  const maisNovo = numero > atual.numero || (numero === atual.numero && versaoInterna > atual.versao);
  const juntado: PedidoDeAprovacao = {
    ...atual,
    ...(maisNovo && { numero, versao: versaoInterna }),
    linhas: [...atual.linhas, linha.id],
    oQueMudou: linha.oQueMudou,
    etapa: pedirAprovacao ? { nome: "ESPERANDO" } : atual.etapa,
  };
  return { ...lote, pedidosDeAprovacao: pedidos.with(indice, juntado) };
}

function mudarPedido(lote: Lote, id: number, mudar: (pedido: PedidoDeAprovacao) => Partial<PedidoDeAprovacao> | null): Lote {
  const indice = lote.pedidosDeAprovacao.findIndex((pedido) => pedido.id === id);
  if (indice === -1) return lote;
  const atual = lote.pedidosDeAprovacao[indice];
  const mudanca = mudar(atual);
  return mudanca ? { ...lote, pedidosDeAprovacao: lote.pedidosDeAprovacao.with(indice, { ...atual, ...mudanca }) } : lote;
}

const concluirPedido = (lote: Lote, { id, tentativa }: DeUmaTentativa, etapa: PedidoDeAprovacao["etapa"]): Lote =>
  mudarPedido(lote, id, (pedido) => (pedido.etapa.nome === "PEDINDO" && pedido.tentativa === tentativa ? { etapa } : null));

/**
 * O estado do lote. Um evento que não cabe na etapa da linha devolve o mesmo lote. Worker, transferência e actions ficam
 * em `use-lote.ts`, que segue o que este estado pede.
 */
export function reduzir(lote: Lote, evento: EventoDoLote): Lote {
  switch (evento.tipo) {
    case "ACRESCENTADOS": {
      if (evento.arquivos.length === 0 || !cabem(lote, evento.arquivos.length)) return lote;
      const novas = evento.arquivos.map(
        ({ id, nome, tamanho }): LinhaDoLote => ({
          id,
          nome,
          tamanho,
          correcoes: {},
          titulo: "",
          oQueMudou: "",
          oQueMudouDe: null,
          conferida: null,
          tentativa: 0,
          etapa: { nome: "CONFERINDO", naFila: false },
        }),
      );
      return pedirConferencia({ ...lote, linhas: [...lote.linhas, ...novas] });
    }
    case "CORRIGIDA":
      return corrigir(lote, evento);
    case "REMOVIDA":
      return manter(lote, (linha) => linha.id !== evento.id || !podeRemover(linha));
    case "LIMPADAS":
      return limpar(lote);
    case "CONFERIDAS":
      return receberConferidas(lote, evento);
    case "CONFERENCIA_FALHOU":
      return receberResposta(lote, evento.pedido, (linha) => {
        if (linha.etapa.nome !== "CONFERINDO") return linha;
        const retomada = { de: "CONFERENCIA", naFila: linha.etapa.naFila } as const;
        return { ...linha, etapa: { nome: "COM_FALHA", mensagem: evento.mensagem, retomada } };
      });
    case "ENVIO_PEDIDO": {
      const parada = (linha: LinhaDoLote) => linha.etapa.nome === "PRONTA" && !naFila(linha);
      if (!lote.linhas.some(parada)) return lote;
      const etapa = { nome: "PRONTA", naFila: true } as const;
      return { ...lote, linhas: lote.linhas.map((linha) => (parada(linha) ? { ...linha, etapa } : linha)) };
    }
    case "INICIADA":
      return mudarLinha(lote, evento.id, (linha) =>
        linha.etapa.nome === "PRONTA" && naFila(linha) && vagas(lote) > 0
          ? { tentativa: linha.tentativa + 1, etapa: { nome: "CALCULANDO_HASH" } }
          : null,
      );
    case "AUTORIZADA":
      return avancar(lote, evento, ({ nome }) =>
        nome === "CALCULANDO_HASH" ? { nome: "ENVIANDO", envioId: evento.envioId, percentual: 0 } : null,
      );
    case "PROGREDIU":
      return avancar(lote, evento, (etapa) =>
        etapa.nome === "ENVIANDO" && etapa.percentual !== evento.percentual
          ? { ...etapa, percentual: evento.percentual }
          : null,
      );
    case "TRANSFERIDA":
      return avancar(lote, evento, (etapa) =>
        etapa.nome === "ENVIANDO" ? { nome: "CONFIRMANDO", envioId: etapa.envioId } : null,
      );
    case "CONFIRMADA": {
      const concluido = avancar(lote, evento, ({ nome }) =>
        nome === "CONFIRMANDO" ? { nome: "CONCLUIDA", confirmado: evento.confirmado } : null,
      );
      // As linhas são as mesmas, e a resposta a caminho ainda serve. Descartá-la a cada arquivo concluído deixaria uma
      // correção esperando pelo fim do lote.
      return depoisDe(concluido, lote, (mudado) => {
        const recebida = mudado.linhas.find(({ id }) => id === evento.id)!;
        const comPedido = registrarNoPedido(mudado, recebida, evento.confirmado);
        return precisaReconferir(comPedido) || algumEsperaPorConcluido(comPedido)
          ? pedirConferencia(comPedido, comPedido.alteradoEm)
          : comPedido;
      });
    }
    case "FALHOU":
      return avancar(lote, evento, (etapa) => {
        if (etapa.nome !== "CALCULANDO_HASH" && etapa.nome !== "ENVIANDO" && etapa.nome !== "CONFIRMANDO") return null;
        const retomada: Retomada =
          etapa.nome === "CONFIRMANDO" && evento.soFaltaConfirmar
            ? { de: "CONFIRMACAO", envioId: etapa.envioId }
            : { de: "CONFERENCIA", naFila: true };
        return { nome: "COM_FALHA", mensagem: evento.mensagem, retomada };
      });
    case "TENTADA_DE_NOVO":
      return tentarDeNovo(lote, evento.id);
    case "OPCAO_ESCOLHIDA": {
      const { pedirAprovacao } = evento;
      if (pedirAprovacao === lote.pedirAprovacao || !podeTrocarOpcao(lote)) return lote;
      const trocado = { ...lote, pedirAprovacao };
      return pedirAprovacao ? unificarOQueMudou(trocado, () => false) : trocado;
    }
    case "PEDIDO_INICIADO":
      return pedidosProntos(lote).includes(evento.id)
        ? mudarPedido(lote, evento.id, ({ tentativa }) => ({ tentativa: tentativa + 1, etapa: { nome: "PEDINDO" } }))
        : lote;
    case "PEDIDO_FEITO":
      return concluirPedido(lote, evento, { nome: "FEITO" });
    case "PEDIDO_FALHOU":
      return concluirPedido(lote, evento, { nome: "COM_FALHA", mensagem: evento.mensagem });
    case "PEDIDO_TENTADO_DE_NOVO":
      return mudarPedido(lote, evento.id, ({ etapa }) => (etapa.nome === "COM_FALHA" ? { etapa: { nome: "ESPERANDO" } } : null));
  }
}
