import {
  AnnotationEditorType,
  AnnotationMode,
  getDocument,
  GlobalWorkerOptions,
  InvalidPDFException,
  PasswordException,
} from "pdfjs-dist/legacy/build/pdf.mjs";
// Depois do de cima: este módulo usa o que aquele deixa em `globalThis`.
import { EventBus, LinkTarget, PDFLinkService, PDFViewer } from "pdfjs-dist/legacy/web/pdf_viewer.mjs";
import "pdfjs-dist/legacy/web/pdf_viewer.css";

/** Carregue-o com `import()`, e só com um PDF para mostrar: são cerca de 2 MB, com o Worker. */

export type MotivoDaFalha = "ARQUIVO_INVALIDO" | "COM_SENHA" | "TRANSFERENCIA" | "DESENHO";

export class FalhaDoLeitor extends Error {
  constructor(
    readonly motivo: MotivoDaFalha,
    causa: unknown,
  ) {
    super(`O PDF não abriu: ${motivo}`, { cause: causa });
    this.name = "FalhaDoLeitor";
  }
}

export interface Zoom {
  /** 1 é o tamanho real da folha. */
  readonly escala: number;
  readonly noMinimo: boolean;
  readonly noMaximo: boolean;
}

export interface Leitor {
  aproximar(): void;
  afastar(): void;
  /** A folha inteira à vista, também depois que a área muda de tamanho. */
  ajustar(): void;
  /** Camada HTML ancorada dentro de cada `.page` (1-indexed), acompanhando zoom e rotação. */
  readonly camadasDeMarcas: ReadonlyMap<number, HTMLDivElement>;
  /** Rola a área visível para centralizar a marca `(x, y)` em `[0, 1]` na página indicada. */
  rolarParaMarca(pagina: number, x: number, y: number): void;
}

export interface PedidoDeLeitura {
  /** Com `position: absolute`, rolagem e uma `div` vazia dentro. */
  readonly area: HTMLDivElement;
  readonly url: string;
  /** Interrompe a transferência ou fecha o leitor já aberto e devolve a memória. Use-o também depois de uma falha. */
  readonly sinal: AbortSignal;
  /** De 0 a 1. Não é chamada se o servidor não disser o tamanho. */
  readonly aoTransferir: (fracao: number) => void;
  /** Antes do primeiro desenho, para a área já ter o tamanho certo. `proporcao`: largura dividida pela altura. */
  readonly aoConhecerFolha: (proporcao: number) => void;
  readonly aoMudarZoom: (zoom: Zoom) => void;
}

const AJUSTADO = "page-fit";
const PASSO = 1.5;
/** Até onde a prova da F02 conferiu a nitidez em uma prancha A0. */
const ESCALA_MAXIMA = 8;
/** O valor que o próprio PDF.js usa no celular. Acima disso, só a parte visível é redesenhada com nitidez. */
const PIXELS_EM_TELA_DE_TOQUE = 5_242_880;

/** Imagens JPEG 2000 e JBIG2, comuns em pranchas digitalizadas, e as fontes que nenhum sistema tem com este nome. */
const RECURSOS: Readonly<Record<string, URL>> = {
  "openjpeg.wasm": new URL("pdfjs-dist/wasm/openjpeg.wasm", import.meta.url),
  "jbig2.wasm": new URL("pdfjs-dist/wasm/jbig2.wasm", import.meta.url),
  "FoxitSymbol.pfb": new URL("pdfjs-dist/standard_fonts/FoxitSymbol.pfb", import.meta.url),
  "FoxitDingbats.pfb": new URL("pdfjs-dist/standard_fonts/FoxitDingbats.pfb", import.meta.url),
};

/** O PDF.js espera uma pasta com os nomes originais, e o build dá um nome próprio a cada arquivo. */
class RecursosDoBuild {
  async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
    const endereco = RECURSOS[filename];
    if (!endereco) throw new Error(`O leitor não traz o recurso ${filename}.`);
    const resposta = await fetch(endereco);
    if (!resposta.ok) throw new Error(`O recurso ${filename} respondeu ${resposta.status}.`);
    return new Uint8Array(await resposta.arrayBuffer());
  }
}

/** Sem isto, o PDF.js escreveria em inglês os nomes que o leitor de tela anuncia. */
const SEM_TEXTOS_PROPRIOS = { translate: async () => {}, pause: () => {}, resume: () => {} };

const motivoDe = (erro: unknown): MotivoDaFalha => {
  if (erro instanceof InvalidPDFException) return "ARQUIVO_INVALIDO";
  return erro instanceof PasswordException ? "COM_SENHA" : "TRANSFERENCIA";
};

/** Resolve com a primeira folha já desenhada. Se não der, rejeita com `FalhaDoLeitor`. */
export async function abrirLeitor({
  area,
  url,
  sinal,
  aoTransferir,
  aoConhecerFolha,
  aoMudarZoom,
}: PedidoDeLeitura): Promise<Leitor> {
  GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).href;
  const tarefa = getDocument({
    url,
    // Inteiro, em uma só requisição: por partes, falharia quando a URL vencesse (F02, decisão 7).
    disableRange: true,
    BinaryDataFactory: RecursosDoBuild,
  });
  tarefa.onProgress = ({ loaded, total }: { loaded: number; total: number }) => {
    if (total > 0) aoTransferir(Math.min(loaded / total, 1));
  };
  const fechar = () => void tarefa.destroy().catch(() => undefined);
  if (sinal.aborted) fechar();
  else sinal.addEventListener("abort", fechar, { once: true });

  let documento;
  try {
    documento = await tarefa.promise;
  } catch (erro) {
    throw new FalhaDoLeitor(motivoDe(erro), erro);
  }
  sinal.throwIfAborted();
  const primeira = await documento.getPage(1).catch((erro: unknown) => {
    throw new FalhaDoLeitor("DESENHO", erro);
  });
  sinal.throwIfAborted();
  const { width, height } = primeira.getViewport({ scale: 1 });
  aoConhecerFolha(width / height);

  const eventos = new EventBus();
  const links = new PDFLinkService({ eventBus: eventos, externalLinkTarget: LinkTarget.BLANK, externalLinkRel: "noopener noreferrer" });
  // Sem `scriptingManager`: os scripts do PDF não rodam. Formulários e notas aparecem, mas não são editados.
  const opcoes = {
    container: area,
    eventBus: eventos,
    linkService: links,
    annotationMode: AnnotationMode.ENABLE,
    annotationEditorMode: AnnotationEditorType.DISABLE,
    enableAutoLinking: false,
    l10n: SEM_TEXTOS_PROPRIOS as never,
    ...(window.matchMedia("(pointer: coarse)").matches && { maxCanvasPixels: PIXELS_EM_TELA_DE_TOQUE }),
    // Falta nos tipos da biblioteca: sem ele, os ouvintes de rolagem e de tamanho ficariam.
    abortSignal: sinal,
  };
  const visor = new PDFViewer(opcoes);
  links.setViewer(visor);

  let escalaAjustada = 0;
  const camadasDeMarcas = new Map<number, HTMLDivElement>();
  const garantirCamadas = () => {
    for (let indice = 0; indice < visor.pagesCount; indice += 1) {
      const pagina = indice + 1;
      const folha = visor.getPageView(indice)?.div;
      if (!folha) continue;
      let camada = camadasDeMarcas.get(pagina);
      if (!camada) {
        camada = document.createElement("div");
        camada.dataset.camadaMarcas = String(pagina);
        camada.style.position = "absolute";
        camada.style.inset = "0";
        camada.style.pointerEvents = "none";
        camada.style.zIndex = "5";
        camadasDeMarcas.set(pagina, camada);
      }
      if (!folha.contains(camada)) folha.appendChild(camada);
    }
  };
  const rolarParaMarca = (pagina: number, x: number, y: number) => {
    if (pagina < 1 || pagina > visor.pagesCount) return;
    const folha = visor.getPageView(pagina - 1)?.div;
    if (!folha) return;
    const rectFolha = folha.getBoundingClientRect();
    const rectArea = area.getBoundingClientRect();
    if (rectFolha.width <= 0 || rectFolha.height <= 0) {
      folha.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
      return;
    }
    const alvoX = area.scrollLeft + (rectFolha.left - rectArea.left) + x * rectFolha.width - area.clientWidth / 2;
    const alvoY = area.scrollTop + (rectFolha.top - rectArea.top) + y * rectFolha.height - area.clientHeight / 2;
    area.scrollTo({ left: Math.max(0, alvoX), top: Math.max(0, alvoY), behavior: "smooth" });
  };

  const mudarPara = (escala: number, origem?: [number, number]) => {
    if (escala <= escalaAjustada) {
      visor.currentScaleValue = AJUSTADO;
      return;
    }
    // Com a folha centralizada por flex, a folga vertical some ao ampliar e o PDF.js desloca o foco para baixo.
    const folha = visor.getPageView(visor.currentPageNumber - 1)?.div;
    const antes = folha && origem ? folha.getBoundingClientRect() : null;
    const vista = antes ? area.getBoundingClientRect() : null;
    const fracaoX = antes && vista && antes.width > 0 ? (vista.left + origem![0] - antes.left) / antes.width : null;
    const fracaoY = antes && vista && antes.height > 0 ? (vista.top + origem![1] - antes.top) / antes.height : null;
    visor.updateScale({ scaleFactor: Math.min(escala, ESCALA_MAXIMA) / visor.currentScale, origin: origem });
    if (folha && origem && fracaoX !== null && fracaoY !== null) {
      const depois = folha.getBoundingClientRect();
      const vistaDepois = area.getBoundingClientRect();
      area.scrollLeft += depois.left + fracaoX * depois.width - (vistaDepois.left + origem[0]);
      area.scrollTop += depois.top + fracaoY * depois.height - (vistaDepois.top + origem[1]);
    }
  };
  const noCentro = (): [number, number] => [area.clientWidth / 2, area.clientHeight / 2];

  eventos.on("scalechanging", ({ scale, presetValue }: { scale: number; presetValue?: string }) => {
    if (presetValue === AJUSTADO) escalaAjustada = scale;
    garantirCamadas();
    aoMudarZoom({ escala: scale, noMinimo: scale <= escalaAjustada, noMaximo: scale >= ESCALA_MAXIMA });
  });
  eventos.on("rotationchanging", () => {
    garantirCamadas();
  });
  eventos.on("pagesinit", () => {
    for (let indice = 0; indice < visor.pagesCount; indice += 1) {
      visor.getPageView(indice).div.setAttribute("aria-label", `Folha ${indice + 1} de ${visor.pagesCount}`);
    }
    garantirCamadas();
    visor.currentScaleValue = AJUSTADO;
  });
  // A área inteira já recebe o foco; uma parada a mais por folha não levaria a nada.
  eventos.on("textlayerrendered", ({ source }: { source: { textLayer?: { div: HTMLElement } } }) => {
    if (source.textLayer) source.textLayer.div.tabIndex = -1;
  });

  // O mesmo gesto do navegador, e o de pinça no touchpad: aqui, amplia a prancha, e não a página.
  area.addEventListener(
    "wheel",
    (evento) => {
      if (!evento.ctrlKey) return;
      evento.preventDefault();
      const { left, top } = area.getBoundingClientRect();
      const passo = Math.exp(-Math.max(-50, Math.min(50, evento.deltaY)) / 200);
      mudarPara(visor.currentScale * passo, [evento.clientX - left, evento.clientY - top]);
    },
    { passive: false, signal: sinal },
  );
  const aoMudarDeTamanho = new ResizeObserver(() => {
    if (visor.currentScaleValue === AJUSTADO) visor.currentScaleValue = AJUSTADO;
  });
  aoMudarDeTamanho.observe(area);
  sinal.addEventListener(
    "abort",
    () => {
      aoMudarDeTamanho.disconnect();
      for (const camada of camadasDeMarcas.values()) camada.remove();
      camadasDeMarcas.clear();
      visor.setDocument(null as never);
      links.setDocument(null);
    },
    { once: true },
  );

  await new Promise<void>((resolver, rejeitar) => {
    const falhar = (erro: unknown) => rejeitar(new FalhaDoLeitor("DESENHO", erro));
    eventos.on("pagerendered", ({ error, isDetailView }: { error: unknown; isDetailView: boolean }) => {
      if (isDetailView) return;
      garantirCamadas();
      if (error) falhar(error);
      else resolver();
    });
    sinal.addEventListener("abort", () => falhar(sinal.reason), { once: true });
    links.setDocument(documento);
    visor.setDocument(documento);
  });

  garantirCamadas();
  return {
    aproximar: () => mudarPara(visor.currentScale * PASSO, noCentro()),
    afastar: () => mudarPara(visor.currentScale / PASSO, noCentro()),
    ajustar: () => mudarPara(0),
    camadasDeMarcas,
    rolarParaMarca,
  };
}
