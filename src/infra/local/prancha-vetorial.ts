import { deflateSync } from "node:zlib";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import type { Fase } from "@/core/domain/fase";
import type { Formato } from "@/core/domain/formato";

export interface DadosDaPranchaVetorial {
  readonly obra: string;
  readonly codigo: string;
  readonly titulo: string;
  readonly disciplina: string;
  readonly fase: Fase;
  readonly tipo: string;
  readonly rxx: string;
  readonly versaoInterna: number;
  readonly estado: EstadoDaRevisao;
  readonly equipe: string;
  readonly escala?: string;
  readonly revisoesHistorico?: readonly { readonly rxx: string; readonly nota: string; readonly data: string }[];
}

const NOME_FASE: Record<Fase, string> = {
  ESTUDO_PRELIMINAR: "ESTUDO PRELIMINAR",
  ANTEPROJETO: "ANTEPROJETO",
  LEGAL: "PROJETO LEGAL",
  PRE_EXECUTIVO: "PRE-EXECUTIVO",
  EXECUTIVO: "EXECUTIVO",
};

const NOME_DISCIPLINA: Record<string, string> = {
  ARQ: "ARQUITETURA",
  EST: "ESTRUTURA",
  HID: "HIDROSSANITARIO",
  ELE: "ELETRICA",
  PAI: "PAISAGISMO",
};

/** Converte texto para ASCII seguro para fontes Type1 (Helvetica) em PDF 1.4. */
function ascii(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, " ")
    .replace(/[\\()]/g, "\\$&");
}

function truncar(texto: string, max: number): string {
  return texto.length <= max ? texto : `${texto.slice(0, max - 3)}...`;
}

class ConstrutorDeDesenho {
  private readonly ops: string[] = [];

  corTraço(r: number, g: number, b: number) {
    this.ops.push(`${r.toFixed(2)} ${g.toFixed(2)} ${b.toFixed(2)} RG`);
  }

  corPreenchimento(r: number, g: number, b: number) {
    this.ops.push(`${r.toFixed(2)} ${g.toFixed(2)} ${b.toFixed(2)} rg`);
  }

  espessura(w: number) {
    this.ops.push(`${w.toFixed(2)} w`);
  }

  tracejado(padrao: number[] = []) {
    this.ops.push(`[${padrao.join(" ")}] 0 d`);
  }

  linha(x1: number, y1: number, x2: number, y2: number) {
    this.ops.push(`${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`);
  }

  retangulo(x: number, y: number, w: number, h: number, modo: "S" | "f" | "B" = "S") {
    this.ops.push(`${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re ${modo}`);
  }

  circulo(cx: number, cy: number, r: number, modo: "S" | "f" | "B" = "S") {
    const k = r * 0.55228475;
    this.ops.push(
      `${(cx + r).toFixed(1)} ${cy.toFixed(1)} m ` +
        `${(cx + r).toFixed(1)} ${(cy + k).toFixed(1)} ${(cx + k).toFixed(1)} ${(cy + r).toFixed(1)} ${cx.toFixed(1)} ${(cy + r).toFixed(1)} c ` +
        `${(cx - k).toFixed(1)} ${(cy + r).toFixed(1)} ${(cx - r).toFixed(1)} ${(cy + k).toFixed(1)} ${(cx - r).toFixed(1)} ${cy.toFixed(1)} c ` +
        `${(cx - r).toFixed(1)} ${(cy - k).toFixed(1)} ${(cx - k).toFixed(1)} ${(cy - r).toFixed(1)} ${cx.toFixed(1)} ${(cy - r).toFixed(1)} c ` +
        `${(cx + k).toFixed(1)} ${(cy - r).toFixed(1)} ${(cx + r).toFixed(1)} ${(cy - k).toFixed(1)} ${(cx + r).toFixed(1)} ${cy.toFixed(1)} c ${modo}`,
    );
  }

  /** Arco de 90 graus para abertura de porta. */
  arcoPorta(x: number, y: number, r: number) {
    const k = r * 0.55228475;
    this.ops.push(
      `${x.toFixed(1)} ${(y + r).toFixed(1)} m ${(x + k).toFixed(1)} ${(y + r).toFixed(1)} ${(x + r).toFixed(1)} ${(y + k).toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)} c S`,
    );
  }

  texto(x: number, y: number, conteudo: string, tamanho = 10, fonte: "F1" | "F2" = "F1") {
    this.ops.push(`BT /${fonte} ${tamanho} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${ascii(conteudo)}) Tj ET`);
  }

  gerar(): string {
    return this.ops.join("\n");
  }
}

const EIXOS_X = [
  { rotulo: "A", x: 140 },
  { rotulo: "B", x: 315 },
  { rotulo: "C", x: 495 },
  { rotulo: "D", x: 675 },
  { rotulo: "E", x: 830 },
];

const EIXOS_Y = [
  { rotulo: "1", y: 690 },
  { rotulo: "2", y: 525 },
  { rotulo: "3", y: 365 },
  { rotulo: "4", y: 185 },
];

function desenharMolduraECarimbo(d: ConstrutorDeDesenho, dados: DadosDaPranchaVetorial) {
  // Fundo branco limpo e moldura ABNT A3 (1191 x 842 pt)
  d.corPreenchimento(1, 1, 1);
  d.retangulo(0, 0, 1191, 842, "f");

  d.corTraço(0.12, 0.14, 0.18);
  d.espessura(0.6);
  d.retangulo(18, 18, 1155, 806, "S");
  d.espessura(1.8);
  d.retangulo(42, 28, 1121, 786, "S");

  // Marcas de dobra no topo/base
  d.espessura(0.5);
  for (const x of [290, 580, 870]) {
    d.linha(x, 814, x, 824);
    d.linha(x, 18, x, 28);
  }

  // Carimbo técnico no canto inferior direito (x=885..1163, y=28..268)
  const cx = 885;
  const cw = 278;
  d.corPreenchimento(0.97, 0.98, 0.99);
  d.retangulo(cx, 28, cw, 240, "f");
  d.corTraço(0.12, 0.14, 0.18);
  d.espessura(1.4);
  d.retangulo(cx, 28, cw, 240, "S");

  // Faixa superior do carimbo (cor por disciplina)
  const corDisciplina: Record<string, [number, number, number]> = {
    ARQ: [0.0, 0.39, 0.64],
    EST: [0.22, 0.28, 0.36],
    HID: [0.05, 0.48, 0.52],
    ELE: [0.72, 0.42, 0.04],
    PAI: [0.1, 0.48, 0.28],
  };
  const [cr, cg, cb] = corDisciplina[dados.disciplina] ?? [0.0, 0.39, 0.64];
  d.corPreenchimento(cr, cg, cb);
  d.retangulo(cx, 232, cw, 36, "f");
  d.corPreenchimento(1, 1, 1);
  d.texto(cx + 10, 253, truncar(dados.obra.toUpperCase(), 32), 9, "F2");
  d.texto(cx + 10, 239, `${NOME_DISCIPLINA[dados.disciplina] ?? dados.disciplina}  |  ${NOME_FASE[dados.fase]}`, 8, "F1");

  // Divisórias internas do carimbo
  d.espessura(0.7);
  d.corTraço(0.25, 0.28, 0.34);
  for (const y of [190, 146, 108, 66]) {
    d.linha(cx, y, cx + cw, y);
  }
  d.linha(cx + 188, 108, cx + 188, 146);
  d.linha(cx + 138, 66, cx + 138, 108);

  // Campos do carimbo
  d.corPreenchimento(0.42, 0.45, 0.5);
  d.texto(cx + 10, 220, "CONTEUDO DA PRANCHA", 7, "F2");
  d.corPreenchimento(0.09, 0.11, 0.14);
  d.texto(cx + 10, 203, truncar(dados.titulo, 36), 10, "F2");

  d.corPreenchimento(0.42, 0.45, 0.5);
  d.texto(cx + 10, 178, "CODIGO DO DOCUMENTO", 7, "F2");
  d.corPreenchimento(0.0, 0.39, 0.64);
  d.texto(cx + 10, 159, dados.codigo, 11, "F2");

  d.corPreenchimento(0.42, 0.45, 0.5);
  d.texto(cx + 10, 134, "RESPONSAVEL TECNICO / EQUIPE", 7, "F2");
  d.texto(cx + 196, 134, "REVISAO", 7, "F2");
  d.corPreenchimento(0.09, 0.11, 0.14);
  d.texto(cx + 10, 118, truncar(dados.equipe, 24), 9, "F1");
  d.texto(cx + 196, 118, `${dados.rxx} (v${dados.versaoInterna})`, 11, "F2");

  d.corPreenchimento(0.42, 0.45, 0.5);
  d.texto(cx + 10, 96, "ESCALA", 7, "F2");
  d.texto(cx + 148, 96, "ESTADO NO CDE", 7, "F2");
  d.corPreenchimento(0.09, 0.11, 0.14);
  d.texto(cx + 10, 78, dados.escala ?? "1 : 50", 9, "F1");
  d.texto(cx + 148, 78, dados.estado, 9, "F2");

  // Mini tabela de revisões no rodapé do carimbo
  d.corPreenchimento(0.42, 0.45, 0.5);
  d.texto(cx + 10, 56, "HISTORICO DE REVISOES", 6.5, "F2");
  const historico = dados.revisoesHistorico ?? [
    { rxx: "R00", nota: "Emissao inicial para compatibilizacao", data: "10/11/2026" },
    { rxx: dados.rxx, nota: "Ajustes de coordenacao e cotas", data: "22/12/2026" },
  ];
  d.corPreenchimento(0.18, 0.2, 0.24);
  historico.slice(-2).forEach((rev, i) => {
    const ry = 44 - i * 11;
    d.texto(cx + 10, ry, `${rev.rxx}  ${rev.data}  ${truncar(rev.nota, 30)}`, 6.5, "F1");
  });

  // Painel de notas técnicas acima do carimbo (x=885..1163, y=280..490)
  d.corTraço(0.75, 0.78, 0.82);
  d.espessura(0.7);
  d.retangulo(cx, 280, cw, 210, "S");
  d.corPreenchimento(0.09, 0.11, 0.14);
  d.texto(cx + 10, 472, "NOTAS GERAIS DE PROJETO", 8, "F2");
  const notas = [
    "1. Cotas em centimetros; niveis em metros.",
    "2. Conferir todas as medidas em obra antes",
    "   da execucao de alvenarias e esquadrias.",
    "3. Compatibilizar furos em vigas com EST",
    "   antes da concretagem das lajes.",
    "4. Shafts hidraulicos e eletricos devem",
    "   manter acesso livre para manutencao.",
    "5. Documento controlado via CDE. Verificar",
    "   vigencia antes de utilizar no canteiro.",
  ];
  d.corPreenchimento(0.28, 0.31, 0.36);
  notas.forEach((linha, idx) => d.texto(cx + 10, 454 - idx * 14, linha, 7.5, "F1"));

  // Símbolo Norte + Escala gráfica acima das notas (y=510..620)
  d.corTraço(0.15, 0.18, 0.22);
  d.espessura(1.1);
  d.circulo(cx + 42, 562, 22, "S");
  d.linha(cx + 42, 535, cx + 42, 594);
  d.linha(cx + 35, 578, cx + 42, 594);
  d.linha(cx + 49, 578, cx + 42, 594);
  d.corPreenchimento(0.09, 0.11, 0.14);
  d.texto(cx + 38, 598, "N", 10, "F2");

  // Escala gráfica
  d.texto(cx + 95, 576, `ESCALA GRAFICA (${dados.escala ?? "1:50"})`, 7.5, "F2");
  for (let i = 0; i < 4; i += 1) {
    d.corPreenchimento(i % 2 === 0 ? 0.12 : 0.95, i % 2 === 0 ? 0.14 : 0.95, i % 2 === 0 ? 0.18 : 0.96);
    d.retangulo(cx + 95 + i * 36, 558, 36, 8, "B");
  }
  d.corPreenchimento(0.2, 0.22, 0.26);
  d.texto(cx + 93, 546, "0m       2m       4m       6m       8m", 7, "F1");
}

function desenharEixos(d: ConstrutorDeDesenho) {
  d.corTraço(0.68, 0.72, 0.78);
  d.espessura(0.5);
  d.tracejado([6, 4]);
  for (const { x } of EIXOS_X) d.linha(x, 120, x, 745);
  for (const { y } of EIXOS_Y) d.linha(88, y, 862, y);
  d.tracejado([]);

  d.corTraço(0.2, 0.24, 0.3);
  d.espessura(0.9);
  for (const { rotulo, x } of EIXOS_X) {
    d.corPreenchimento(1, 1, 1);
    d.circulo(x, 760, 12, "B");
    d.corPreenchimento(0.09, 0.11, 0.14);
    d.texto(x - 3.5, 756.5, rotulo, 9.5, "F2");
  }
  for (const { rotulo, y } of EIXOS_Y) {
    d.corPreenchimento(1, 1, 1);
    d.circulo(74, y, 12, "B");
    d.corPreenchimento(0.09, 0.11, 0.14);
    d.texto(70.5, y - 3.5, rotulo, 9.5, "F2");
  }
}

function desenharBaseArquitetonica(d: ConstrutorDeDesenho, suave: boolean) {
  const cor = suave ? 0.72 : 0.12;
  d.corTraço(cor, cor + 0.02, cor + 0.05);
  d.espessura(suave ? 0.7 : 2.2);

  // Perímetro externo do edifício (paredes duplas)
  d.retangulo(140, 185, 690, 505, "S");
  d.espessura(suave ? 0.5 : 1.1);
  d.retangulo(149, 194, 672, 487, "S");

  // Paredes internas definindo ambientes
  d.espessura(suave ? 0.6 : 1.5);
  // Divisória vertical eixo B (hall / sala / cozinha)
  d.linha(315, 194, 315, 445);
  d.linha(315, 488, 315, 681);
  // Divisória vertical eixo C (circulação / suítes)
  d.linha(495, 194, 495, 330);
  d.linha(495, 395, 495, 681);
  // Divisória vertical eixo D (banhos / shaft)
  d.linha(675, 194, 675, 525);
  d.linha(675, 565, 675, 681);
  // Divisórias horizontais
  d.linha(149, 525, 495, 525);
  d.linha(495, 525, 640, 525);
  d.linha(675, 525, 821, 525);
  d.linha(149, 365, 315, 365);
  d.linha(495, 365, 821, 365);

  // Escada no bloco central-inferior (x=345..475, y=210..340)
  d.espessura(suave ? 0.5 : 0.9);
  d.retangulo(345, 210, 130, 130, "S");
  for (let i = 1; i <= 9; i += 1) {
    d.linha(345 + i * 13, 210, 345 + i * 13, 340);
  }
  d.linha(345, 275, 475, 275);

  // Shaft hidráulico (x=615..670, y=535..595)
  d.retangulo(615, 535, 55, 60, "S");
  d.linha(615, 535, 670, 595);
  d.linha(670, 535, 615, 595);

  if (!suave) {
    // Arcos de portas
    d.espessura(0.75);
    d.corTraço(0.25, 0.35, 0.5);
    d.arcoPorta(315, 445, 42);
    d.arcoPorta(495, 330, 40);
    d.arcoPorta(675, 525, 38);
    d.arcoPorta(210, 194, 48); // Porta principal hall social

    // Pilares no cruzamento dos eixos
    d.corPreenchimento(0.2, 0.22, 0.26);
    for (const { x } of EIXOS_X) {
      for (const { y } of EIXOS_Y) {
        d.retangulo(x - 7, y - 7, 14, 14, "f");
      }
    }

    // Cotas externas
    d.corTraço(0.32, 0.36, 0.42);
    d.espessura(0.6);
    d.linha(140, 148, 830, 148);
    d.corPreenchimento(0.18, 0.2, 0.25);
    const cotasX = [
      { x: 215, t: "4.80 m" },
      { x: 392, t: "5.20 m" },
      { x: 572, t: "5.20 m" },
      { x: 740, t: "4.40 m" },
    ];
    for (const { x, t } of cotasX) d.texto(x, 154, t, 8, "F1");
    d.texto(455, 134, "LARGURA TOTAL: 19.60 m", 8.5, "F2");

    // Rótulos de ambientes
    d.corPreenchimento(0.1, 0.14, 0.2);
    d.texto(172, 608, "SALA DE ESTAR / JANTAR", 9.5, "F2");
    d.texto(196, 594, "A = 34.20 m2  |  +0.00", 7.5, "F1");
    d.texto(355, 608, "COZINHA / SERVICO", 9, "F2");
    d.texto(365, 594, "A = 18.40 m2  |  -0.02", 7.5, "F1");
    d.texto(520, 622, "BANHO SOCIAL", 8.5, "F2");
    d.texto(616, 600, "SHAFT", 7.5, "F2");
    d.texto(700, 608, "SUITE MASTER", 9.5, "F2");
    d.texto(708, 594, "A = 22.80 m2", 7.5, "F1");
    d.texto(178, 445, "HALL SOCIAL", 9.5, "F2");
    d.texto(186, 431, "PORTA 1.50 m", 7.5, "F1");
    d.texto(362, 445, "CIRCULACAO", 9, "F2");
    d.texto(532, 445, "DORMITORIO 02", 9, "F2");
    d.texto(700, 445, "VARANDA TECNICA", 9, "F2");
    d.texto(175, 275, "RECEPCAO / ACESSO", 9, "F2");
    d.texto(375, 198, "ESCADA ENCLAUSURADA", 7.5, "F2");
    d.texto(532, 275, "DORMITORIO 03", 9, "F2");
    d.texto(702, 275, "AREA TECNICA HVAC", 8.5, "F2");
  }
}

function desenharCorte(d: ConstrutorDeDesenho) {
  d.corTraço(0.12, 0.14, 0.18);
  d.espessura(1.6);
  // 5 pavimentos empilhados (Subsolo + Térreo + 3 tipos + Cobertura)
  const pavimentos = [
    { nome: "SUBSOLO", cota: "-2.80", y: 170 },
    { nome: "TERREO", cota: "+0.00", y: 265 },
    { nome: "1o PAVIMENTO TIPO", cota: "+3.20", y: 360 },
    { nome: "2o PAVIMENTO TIPO", cota: "+6.20", y: 455 },
    { nome: "3o PAVIMENTO TIPO", cota: "+9.20", y: 550 },
    { nome: "COBERTURA / BARRILETE", cota: "+12.20", y: 645 },
  ];
  d.retangulo(150, 170, 660, 520, "S");
  for (const pav of pavimentos) {
    d.corPreenchimento(0.84, 0.86, 0.9);
    d.retangulo(150, pav.y, 660, 14, "B");
    d.corPreenchimento(0.1, 0.14, 0.2);
    d.texto(170, pav.y + 34, pav.nome, 9.5, "F2");
    d.texto(84, pav.y + 4, pav.cota, 8.5, "F2");
    d.corTraço(0.55, 0.6, 0.66);
    d.espessura(0.6);
    d.linha(122, pav.y + 7, 150, pav.y + 7);
    d.corTraço(0.12, 0.14, 0.18);
    d.espessura(1.2);
  }
  // Caixa de escada e reservatório superior
  d.corPreenchimento(0.92, 0.94, 0.97);
  d.retangulo(410, 659, 170, 62, "B");
  d.corPreenchimento(0.1, 0.14, 0.2);
  d.texto(432, 686, "RESERVATORIO SUPERIOR", 8.5, "F2");
  d.texto(456, 672, "CAP. 32.000 L", 7.5, "F1");
}

function desenharEstrutura(d: ConstrutorDeDesenho) {
  desenharBaseArquitetonica(d, true);

  // Vigas horizontais e verticais entre eixos
  d.corTraço(0.15, 0.22, 0.34);
  d.espessura(2.0);
  for (const { y } of EIXOS_Y) {
    d.retangulo(140, y - 5, 690, 10, "S");
  }
  for (const { x } of EIXOS_X) {
    d.retangulo(x - 5, 185, 10, 505, "S");
  }

  // Pilares numerados P1..P20
  let p = 1;
  for (const { y } of EIXOS_Y) {
    for (const { x } of EIXOS_X) {
      d.corPreenchimento(0.16, 0.22, 0.32);
      d.retangulo(x - 10, y - 10, 20, 20, "f");
      d.corPreenchimento(0.0, 0.32, 0.56);
      d.texto(x + 13, y + 11, `P${p} (25x50)`, 7.5, "F2");
      p += 1;
    }
  }

  // Rótulos de vigas e lajes
  d.corPreenchimento(0.12, 0.16, 0.22);
  d.texto(200, 699, "V101 20x50", 8, "F2");
  d.texto(375, 699, "V102 20x55", 8, "F2");
  d.texto(555, 699, "V103 20x55", 8, "F2");
  d.texto(200, 534, "V104 20x60", 8, "F2");
  d.texto(375, 534, "V105 20x60", 8, "F2");
  d.texto(375, 374, "V112 20x65 (FURO 100mm)", 8, "F2");

  const lajes = [
    { nome: "L101 h=14", x: 205, y: 605 },
    { nome: "L102 h=14", x: 382, y: 605 },
    { nome: "L103 h=16", x: 562, y: 605 },
    { nome: "L104 h=14", x: 730, y: 605 },
    { nome: "L105 h=14", x: 205, y: 440 },
    { nome: "L106 h=16", x: 562, y: 440 },
    { nome: "L107 h=14", x: 205, y: 270 },
    { nome: "L108 h=14", x: 562, y: 270 },
  ];
  for (const laje of lajes) {
    d.corTraço(0.5, 0.56, 0.64);
    d.espessura(0.6);
    d.linha(laje.x - 18, laje.y - 12, laje.x + 18, laje.y + 12);
    d.linha(laje.x - 18, laje.y + 12, laje.x + 18, laje.y - 12);
    d.corPreenchimento(0.15, 0.22, 0.34);
    d.texto(laje.x - 24, laje.y - 24, laje.nome, 8.5, "F2");
  }
}

function desenharHidrossanitario(d: ConstrutorDeDesenho) {
  desenharBaseArquitetonica(d, true);

  // Água fria (azul)
  d.corTraço(0.0, 0.42, 0.78);
  d.espessura(2.0);
  d.linha(642, 565, 642, 645);
  d.linha(642, 645, 385, 645);
  d.linha(385, 645, 385, 550);
  d.linha(642, 565, 760, 565);
  d.linha(760, 565, 760, 445);

  // Água quente (vermelho)
  d.corTraço(0.76, 0.14, 0.18);
  d.espessura(1.6);
  d.tracejado([8, 3]);
  d.linha(632, 565, 632, 635);
  d.linha(632, 635, 395, 635);
  d.linha(632, 565, 748, 565);
  d.tracejado([]);

  // Esgoto / drenagem (verde)
  d.corTraço(0.08, 0.54, 0.28);
  d.espessura(2.4);
  d.linha(655, 560, 655, 375);
  d.linha(655, 375, 420, 375);
  d.linha(655, 560, 540, 560);

  // Colunas e legendas
  d.corPreenchimento(0.0, 0.42, 0.78);
  d.circulo(642, 565, 6, "f");
  d.texto(410, 654, "AF-01 PVC 32mm (AGUA FRIA)", 8, "F2");
  d.corPreenchimento(0.76, 0.14, 0.18);
  d.texto(410, 622, "AQ-01 CPVC 22mm (AGUA QUENTE)", 8, "F2");
  d.corPreenchimento(0.08, 0.54, 0.28);
  d.circulo(655, 560, 7, "f");
  d.texto(432, 384, "ES-01 PVC 100mm  i=2% (ESGOTO)", 8, "F2");
  d.texto(668, 578, "PRUMADA AF/AQ/ES", 8, "F2");
}

function desenharEletrica(d: ConstrutorDeDesenho) {
  desenharBaseArquitetonica(d, true);

  // Quadro de distribuição QDL-01
  d.corPreenchimento(0.84, 0.46, 0.04);
  d.retangulo(322, 495, 22, 16, "f");
  d.texto(348, 500, "QDL-01 (380/220V)", 8.5, "F2");

  // Circuitos e pontos de iluminação
  const pontos = [
    { x: 230, y: 605, label: "L1 (C1) 18W" },
    { x: 405, y: 605, label: "L2 (C1) 18W" },
    { x: 580, y: 605, label: "L3 (C2) 12W" },
    { x: 750, y: 605, label: "L4 (C2) 18W" },
    { x: 230, y: 440, label: "L5 (C3) 24W" },
    { x: 580, y: 440, label: "L6 (C3) 18W" },
    { x: 750, y: 440, label: "L7 (C4) 12W" },
    { x: 230, y: 270, label: "L8 (C4) 24W" },
  ];
  d.corTraço(0.8, 0.44, 0.05);
  d.espessura(1.3);
  for (const pt of pontos) {
    d.linha(333, 503, pt.x, pt.y);
    d.corPreenchimento(1, 0.96, 0.88);
    d.circulo(pt.x, pt.y, 11, "B");
    d.corPreenchimento(0.55, 0.28, 0.02);
    d.texto(pt.x - 24, pt.y - 22, pt.label, 7.5, "F2");
  }
}

function desenharPaisagismo(d: ConstrutorDeDesenho) {
  desenharBaseArquitetonica(d, true);

  // Áreas verdes e copas de árvores ao redor da praça de acesso
  const arvores = [
    { x: 195, y: 150, r: 28, nome: "IPE AMARELO" },
    { x: 290, y: 150, r: 22, nome: "PALMEIRA" },
    { x: 740, y: 150, r: 30, nome: "QUARESMEIRA" },
    { x: 825, y: 245, r: 24, nome: "JARDIM" },
    { x: 825, y: 635, r: 26, nome: "PERGOLADO" },
  ];
  for (const arv of arvores) {
    d.corPreenchimento(0.86, 0.94, 0.86);
    d.corTraço(0.12, 0.52, 0.28);
    d.espessura(1.2);
    d.circulo(arv.x, arv.y, arv.r, "B");
    d.circulo(arv.x, arv.y, arv.r * 0.55, "S");
    d.corPreenchimento(0.08, 0.36, 0.2);
    d.texto(arv.x - 24, arv.y - arv.r - 11, arv.nome, 7.5, "F2");
  }

  // Praça de entrada com piso drenante
  d.corPreenchimento(0.93, 0.95, 0.92);
  d.corTraço(0.24, 0.5, 0.32);
  d.retangulo(350, 125, 320, 52, "B");
  d.corPreenchimento(0.1, 0.34, 0.2);
  d.texto(435, 148, "PRACA DE ACESSO - PISO DRENANTE", 8.5, "F2");
}

function empacotarPdf(stream: string): Buffer {
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1191 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
  ];
  let pdf = "%PDF-1.4\n";
  const posicoes = objetos.map((objeto, indice) => {
    const posicao = pdf.length;
    pdf += `${indice + 1} 0 obj\n${objeto}\nendobj\n`;
    return `${String(posicao).padStart(10, "0")} 00000 n \n`;
  });
  const inicioDaTabela = pdf.length;
  const total = objetos.length + 1;
  pdf += `xref\n0 ${total}\n0000000000 65535 f \n${posicoes.join("")}`;
  pdf += `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${inicioDaTabela}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

/** Gera prancha vetorial A3 realista por disciplina/tipo em TypeScript puro (sem dependências). */
export function gerarPranchaVetorialPdf(dados: DadosDaPranchaVetorial): Buffer {
  const d = new ConstrutorDeDesenho();
  desenharMolduraECarimbo(d, dados);

  if (dados.tipo === "CT") {
    desenharCorte(d);
  } else {
    desenharEixos(d);
    switch (dados.disciplina) {
      case "EST":
        desenharEstrutura(d);
        break;
      case "HID":
        desenharHidrossanitario(d);
        break;
      case "ELE":
        desenharEletrica(d);
        break;
      case "PAI":
        desenharPaisagismo(d);
        break;
      default:
        desenharBaseArquitetonica(d, false);
        break;
    }
  }

  return empacotarPdf(d.gerar());
}

/** Gera arquivo realista para o seed demo: PDF vetorial completo ou stub técnico para DWG/IFC/RVT. */
export function gerarArquivoDemo(dados: DadosDaPranchaVetorial, formato: Formato): Buffer {
  if (formato === "PDF") return gerarPranchaVetorialPdf(dados);
  return Buffer.from(
    `Arquivo demo ${formato}: ${dados.codigo} ${dados.rxx} v${dados.versaoInterna} (${dados.titulo})\n`,
  );
}

// ============================================================================
// Gerador de imagens PNG técnicas (640x400) para apontamentos do ambiente demo
// ============================================================================

const TABELA_CRC = (() => {
  const tabela = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabela[n] = c >>> 0;
  }
  return tabela;
})();

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = TABELA_CRC[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function blocoPng(tipo: string, dados: Buffer): Buffer {
  const tipoBuf = Buffer.from(tipo, "ascii");
  const tamanho = Buffer.alloc(4);
  tamanho.writeUInt32BE(dados.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tipoBuf, dados])), 0);
  return Buffer.concat([tamanho, tipoBuf, dados, crc]);
}

type Rgb = readonly [number, number, number];

/**
 * Gera captura técnica 640x400 (PNG válido) simulando recorte de planta/BIM com grid,
 * elementos estruturais/tubulações e círculo vermelho destacando o ponto do apontamento.
 */
export function gerarCapturaTecnicaPng(sementeTexto: string, disciplina: string): Buffer {
  const largura = 640;
  const altura = 400;
  const pixels = Buffer.alloc(largura * altura * 3);

  let hash = 0;
  for (let i = 0; i < sementeTexto.length; i += 1) {
    hash = (hash * 31 + sementeTexto.charCodeAt(i)) >>> 0;
  }

  const corDisciplina: Record<string, Rgb> = {
    ARQ: [18, 92, 148],
    EST: [52, 68, 92],
    HID: [14, 128, 138],
    ELE: [196, 112, 14],
    PAI: [28, 126, 72],
  };
  const corTema = corDisciplina[disciplina] ?? [18, 92, 148];

  const pintar = (x: number, y: number, [r, g, b]: Rgb) => {
    if (x < 0 || y < 0 || x >= largura || y >= altura) return;
    const i = (y * largura + x) * 3;
    pixels[i] = r;
    pixels[i + 1] = g;
    pixels[i + 2] = b;
  };

  const ret = (x0: number, y0: number, w: number, h: number, cor: Rgb) => {
    const x1 = Math.min(largura, x0 + w);
    const y1 = Math.min(altura, y0 + h);
    for (let y = Math.max(0, y0); y < y1; y += 1) {
      for (let x = Math.max(0, x0); x < x1; x += 1) pintar(x, y, cor);
    }
  };

  const contorno = (x0: number, y0: number, w: number, h: number, esp: number, cor: Rgb) => {
    ret(x0, y0, w, esp, cor);
    ret(x0, y0 + h - esp, w, esp, cor);
    ret(x0, y0, esp, h, cor);
    ret(x0 + w - esp, y0, esp, h, cor);
  };

  // 1. Fundo de prancha técnica branco-gelo com grade CAD sutil
  ret(0, 0, largura, altura, [248, 249, 252]);
  for (let x = 0; x < largura; x += 32) ret(x, 0, 1, altura, [232, 236, 243]);
  for (let y = 0; y < altura; y += 32) ret(0, y, largura, 1, [232, 236, 243]);

  // 2. Paredes / ambientes esquemáticos
  const deslocX = (hash % 40) - 20;
  const deslocY = ((hash >>> 6) % 30) - 15;
  contorno(60 + deslocX, 52 + deslocY, 520, 276, 6, [38, 44, 54]);
  ret(240 + deslocX, 52 + deslocY, 5, 190, [48, 54, 64]);
  ret(430 + deslocX, 118 + deslocY, 5, 210, [48, 54, 64]);
  ret(60 + deslocX, 196 + deslocY, 370, 5, [48, 54, 64]);

  // 3. Pilares preenchidos nos encontros
  for (const px of [56 + deslocX, 236 + deslocX, 426 + deslocX, 574 + deslocX]) {
    for (const py of [48 + deslocY, 192 + deslocY, 322 + deslocY]) {
      ret(px, py, 14, 14, [30, 36, 46]);
    }
  }

  // 4. Traçado técnico colorido da disciplina (tubulações / vigas / eletrodutos / paisagismo)
  ret(92 + deslocX, 124 + deslocY, 445, 5, corTema);
  ret(330 + deslocX, 82 + deslocY, 5, 220, corTema);
  ret(150 + deslocX, 256 + deslocY, 340, 4, corTema);
  contorno(456 + deslocX, 74 + deslocY, 90, 90, 3, corTema);

  // 5. Círculo vermelho de destaque (nuvem de revisão / interferência)
  const alvoX = 250 + (hash % 180);
  const alvoY = 120 + ((hash >>> 10) % 140);
  const raio = 44;
  for (let y = alvoY - raio - 4; y <= alvoY + raio + 4; y += 1) {
    for (let x = alvoX - raio - 4; x <= alvoX + raio + 4; x += 1) {
      const dist = Math.hypot(x - alvoX, y - alvoY);
      if (Math.abs(dist - raio) <= 2.5) {
        pintar(x, y, [196, 30, 38]);
      } else if (dist < raio - 2.5 && (x + y) % 14 === 0) {
        pintar(x, y, [246, 214, 216]);
      }
    }
  }
  // Mira no centro do conflito
  ret(alvoX - 12, alvoY - 1, 24, 3, [196, 30, 38]);
  ret(alvoX - 1, alvoY - 12, 3, 24, [196, 30, 38]);

  // 6. Faixa inferior discreta estilo captura de compatibilização
  ret(0, altura - 34, largura, 34, [24, 30, 38]);
  ret(14, altura - 22, 10, 10, corTema);
  ret(34, altura - 19, 140, 4, [220, 226, 236]);
  ret(largura - 96, altura - 21, 80, 8, [196, 30, 38]);

  // Monta scanlines PNG (filtro 0 por linha)
  const linhas: Buffer[] = [];
  for (let y = 0; y < altura; y += 1) {
    const inicio = y * largura * 3;
    const linha = Buffer.alloc(1 + largura * 3);
    linha[0] = 0;
    pixels.copy(linha, 1, inicio, inicio + largura * 3);
    linhas.push(linha);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largura, 0);
  ihdr.writeUInt32BE(altura, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // RGB
  const idat = deflateSync(Buffer.concat(linhas));
  const texto = Buffer.from(`Comment\0${sementeTexto}`, "latin1");

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    blocoPng("IHDR", ihdr),
    blocoPng("tEXt", texto),
    blocoPng("IDAT", idat),
    blocoPng("IEND", Buffer.alloc(0)),
  ]);
}
