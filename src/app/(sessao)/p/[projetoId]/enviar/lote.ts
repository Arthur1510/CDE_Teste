import { LIMITE_DO_LOTE, type LinhaConferida, type LinhaInformada } from "@/core/domain/envio";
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
  /** A última leitura do servidor. Continua à vista enquanto outra é feita. */
  readonly conferida: LinhaConferida | null;
  /** Cresce a cada vez que o envio começa. */
  readonly tentativa: number;
  readonly etapa: Etapa;
}

export interface Lote {
  readonly linhas: readonly LinhaDoLote[];
  /** O número da última mudança que exige conferir o lote. */
  readonly pedido: number;
  /** O primeiro pedido que já descreve as linhas de agora: a resposta a um anterior não serve. */
  readonly alteradoEm: number;
  /** O pedido que o servidor está respondendo. Um por vez: os seguintes esperam e viram um só. */
  readonly emConferencia: number | null;
}

export const LOTE_VAZIO: Lote = { linhas: [], pedido: 0, alteradoEm: 0, emConferencia: null };

type CampoCorrigivel = ChaveDoCampo | "TITULO";
interface DeUmaTentativa {
  readonly id: number;
  readonly tentativa: number;
}

export type EventoDoLote =
  | { readonly tipo: "ACRESCENTADOS"; readonly arquivos: readonly Pick<LinhaDoLote, "id" | "nome" | "tamanho">[] }
  | { readonly tipo: "CORRIGIDA"; readonly id: number; readonly campo: CampoCorrigivel; readonly valor: string }
  | { readonly tipo: "REMOVIDA"; readonly id: number }
  /** Os enviados ou, sem eles, tudo o que não está em envio. */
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
  | { readonly tipo: "TENTADA_DE_NOVO"; readonly id: number };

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

/** Uma concluída só guarda o lugar, para os números das outras baterem: o mesmo nome, agora, é uma nova versão. */
const LUGAR_VAGO: LinhaInformada = { nome: "", tamanho: 0 };

/** Na ordem da tela, porque as mensagens do servidor citam as linhas pela posição. */
export const arquivosAConferir = ({ linhas }: Lote): LinhaInformada[] =>
  linhas.map(({ nome, tamanho, correcoes, titulo, etapa }) =>
    etapa.nome === "CONCLUIDA" ? LUGAR_VAGO : { nome, tamanho, correcoes, titulo },
  );

const vagas = ({ linhas }: Lote) => TRANSFERENCIAS_SIMULTANEAS - linhas.filter(transferindo).length;

/** Os `id` que já podem começar. */
export const proximasDaFila = (lote: Lote): number[] =>
  lote.linhas
    .filter((linha) => linha.etapa.nome === "PRONTA" && naFila(linha))
    .slice(0, vagas(lote))
    .map(({ id }) => id);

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
  const corrigido = mudarLinha(lote, id, (linha) => {
    const atual = campo === "TITULO" ? linha.titulo : valorDoCampo(linha, campo);
    if (!podeCorrigir(linha) || atual === valor) return null;
    const correcao = campo === "TITULO" ? { titulo: valor } : { correcoes: { ...linha.correcoes, [campo]: valor } };
    return { ...correcao, etapa: { nome: "CONFERINDO", naFila: false } };
  });
  return depoisDe(corrigido, lote, (mudado) => pedirConferencia(mudado));
}

/** Se as linhas mudaram depois do pedido, elas ficam como estão, e o lote é conferido de novo. */
function receberResposta(lote: Lote, pedido: number, mudar: (linha: LinhaDoLote) => LinhaDoLote): Lote {
  if (pedido !== lote.emConferencia) return lote;
  if (pedido < lote.alteradoEm) return { ...lote, emConferencia: lote.pedido };
  const linhas = lote.linhas.map(mudar);
  // Só houve arquivos concluídos desde o pedido. Sem uma mensagem que possa citá-los, conferir de novo a cada um
  // atrasaria o lote inteiro.
  const repetir = pedido < lote.pedido && linhas.some(podeCitarPosicoes);
  return { ...lote, linhas, emConferencia: repetir ? lote.pedido : null };
}

function receberConferidas(lote: Lote, { pedido, linhas }: Extract<EventoDoLote, { tipo: "CONFERIDAS" }>): Lote {
  const respostas = new Map(linhas.map(({ id, conferida }) => [id, conferida]));
  return receberResposta(lote, pedido, (linha) => {
    const conferida = respostas.get(linha.id);
    if (!conferida || !antesDoEnvio(linha)) return linha;
    const pronta = conferida.problemas.length === 0;
    return { ...linha, conferida, etapa: pronta ? { nome: "PRONTA", naFila: naFila(linha) } : { nome: "COM_PROBLEMA" } };
  });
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
  const menor = { ...lote, linhas };
  return precisaReconferir(menor) ? pedirConferencia(menor) : menor;
}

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
    case "LIMPADAS": {
      const temEnviadas = lote.linhas.some(({ etapa }) => etapa.nome === "CONCLUIDA");
      return manter(lote, (linha) => (temEnviadas ? linha.etapa.nome !== "CONCLUIDA" : emAndamento(linha)));
    }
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
      return depoisDe(concluido, lote, (mudado) =>
        precisaReconferir(mudado) ? pedirConferencia(mudado, mudado.alteradoEm) : mudado,
      );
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
  }
}
