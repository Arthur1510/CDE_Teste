import { deflateSync } from "node:zlib";
import type {
  PrioridadeDoApontamento,
  StatusDoApontamento,
  VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";
import type { Fase } from "@/core/domain/fase";

export interface DocumentoRefDeTeste {
  readonly codigo: string;
  readonly fase: Fase;
}

export interface ApontamentoDeTeste {
  readonly disciplina: string;
  readonly prancha?: DocumentoRefDeTeste & {
    readonly revisaoNumero: number;
    readonly pino?: { readonly pagina: number; readonly x: number; readonly y: number };
  };
  readonly documentoRelacionado?: DocumentoRefDeTeste;
  readonly visibilidade: VisibilidadeDoApontamento;
  /** Nomes das equipes extras quando `visibilidade === "EQUIPES_SELECIONADAS"`. */
  readonly equipesVisiveis?: readonly string[];
  readonly titulo: string;
  readonly descricao: string | null;
  readonly pavimento: string;
  readonly local: string | null;
  readonly prioridade: PrioridadeDoApontamento;
  readonly status: StatusDoApontamento;
  readonly resolvidoNaRevisaoNumero?: number;
  readonly autorEmail: string;
  readonly responsavelEmail: string;
  /** Relativo ao dia atual: negativo gera prazo vencido. */
  readonly prazoEmDias: number;
  readonly criadoDiasAtras: number;
  readonly comentarios?: readonly { readonly autorEmail: string; readonly texto: string; readonly diasAtras: number }[];
  readonly imagens?: readonly { readonly autorEmail: string; readonly nomeOriginal: string }[];
}

export const APONTAMENTOS_DE_TESTE: readonly ApontamentoDeTeste[] = [
  {
    disciplina: "ARQ",
    prancha: {
      codigo: "RIA-ARQ-EX-PL-F001",
      fase: "EXECUTIVO",
      revisaoNumero: 2,
      pino: { pagina: 1, x: 0.34, y: 0.42 },
    },
    visibilidade: "INTERNO",
    titulo: "Conferir largura da porta do hall social",
    descricao: "A folha dupla está com 1,50 m na cota, verificar se atende à rota acessível da NBR 9050.",
    pavimento: "Térreo",
    local: "Hall social",
    prioridade: "ALTA",
    status: "ABERTO",
    autorEmail: "projetista.arq@teste.local",
    responsavelEmail: "projetista.arq@teste.local",
    prazoEmDias: -3,
    criadoDiasAtras: 5,
    comentarios: [
      {
        autorEmail: "coordenador@teste.local",
        texto: "Ajustar antes de pedir aprovação da R02.",
        diasAtras: 4,
      },
    ],
    imagens: [{ autorEmail: "projetista.arq@teste.local", nomeOriginal: "detalhe-hall-terreo.png" }],
  },
  {
    disciplina: "ARQ",
    prancha: {
      codigo: "RIA-ARQ-EX-PL-F001",
      fase: "EXECUTIVO",
      revisaoNumero: 1,
      pino: { pagina: 1, x: 0.62, y: 0.55 },
    },
    documentoRelacionado: { codigo: "RIA-EST-EX-PL-F001", fase: "EXECUTIVO" },
    visibilidade: "TODAS_EQUIPES",
    titulo: "Interferência do pilar P4 com a esquadria da recepção",
    descricao: "O pilar avançou 10 cm sobre o vão da esquadria; compatibilizar eixo B entre Arquitetura e Estrutura.",
    pavimento: "Térreo",
    local: "Eixo B / pilar P4",
    prioridade: "ALTA",
    status: "EM_ANDAMENTO",
    autorEmail: "coordenador@teste.local",
    responsavelEmail: "projetista.est@teste.local",
    prazoEmDias: 5,
    criadoDiasAtras: 8,
    comentarios: [
      {
        autorEmail: "projetista.est@teste.local",
        texto: "Estamos recalculando a seção do P4 para manter o vão livre.",
        diasAtras: 6,
      },
      {
        autorEmail: "projetista.arq@teste.local",
        texto: "Se ficar em 20x50 cm, conseguimos manter a modulação do vidro.",
        diasAtras: 5,
      },
    ],
  },
  {
    disciplina: "ARQ",
    prancha: {
      codigo: "RIA-ARQ-EX-PL-F002",
      fase: "EXECUTIVO",
      revisaoNumero: 1,
      pino: { pagina: 1, x: 0.48, y: 0.3 },
    },
    visibilidade: "EQUIPES_SELECIONADAS",
    equipesVisiveis: ["Estrutura"],
    titulo: "Alinhamento do shaft hidráulico no pavimento tipo",
    descricao: "Confirmar abertura na laje para passagem das prumadas de água fria e esgoto.",
    pavimento: "Pavimento tipo",
    local: "Shaft hidráulico",
    prioridade: "MEDIA",
    status: "RESOLVIDO",
    resolvidoNaRevisaoNumero: 1,
    autorEmail: "coordenador@teste.local",
    responsavelEmail: "projetista.arq@teste.local",
    prazoEmDias: 2,
    criadoDiasAtras: 10,
    imagens: [{ autorEmail: "projetista.arq@teste.local", nomeOriginal: "shaft-pavimento-tipo.png" }],
  },
  {
    disciplina: "EST",
    documentoRelacionado: { codigo: "RIA-EST-EX-PL-F001", fase: "EXECUTIVO" },
    visibilidade: "EQUIPES_SELECIONADAS",
    equipesVisiveis: ["Hidrossanitário"],
    titulo: "Definir furos na viga V12 para tubulação de drenagem",
    descricao: "Necessário confirmar diâmetro e cota inferior antes da emissão das formas do subsolo.",
    pavimento: "Subsolo",
    local: "Viga V12 / garagem",
    prioridade: "MEDIA",
    status: "ABERTO",
    autorEmail: "projetista.est@teste.local",
    responsavelEmail: "projetista.hid@teste.local",
    prazoEmDias: 7,
    criadoDiasAtras: 3,
    comentarios: [
      {
        autorEmail: "projetista.hid@teste.local",
        texto: "Vou enviar a locação dos furos de 100 mm até sexta-feira.",
        diasAtras: 2,
      },
    ],
  },
  {
    disciplina: "HID",
    visibilidade: "INTERNO",
    titulo: "Revisar perda de carga do barrilete superior",
    descricao: "Verificar pressão mínima nos chuveiros do último pavimento.",
    pavimento: "Cobertura",
    local: "Barrilete / reservatório",
    prioridade: "BAIXA",
    status: "EM_ANDAMENTO",
    autorEmail: "projetista.hid@teste.local",
    responsavelEmail: "projetista.hid@teste.local",
    prazoEmDias: -2,
    criadoDiasAtras: 6,
  },
  {
    disciplina: "EST",
    prancha: {
      codigo: "RIA-EST-EX-PL-F001",
      fase: "EXECUTIVO",
      revisaoNumero: 0,
    },
    visibilidade: "TODAS_EQUIPES",
    titulo: "Inclinação da rampa de acesso de veículos conferida",
    descricao: "Transição de 10% no início da rampa ajustada conforme corte longitudinal.",
    pavimento: "Térreo",
    local: "Rampa de acesso",
    prioridade: "BAIXA",
    status: "ENCERRADO",
    autorEmail: "coordenador@teste.local",
    responsavelEmail: "projetista.est@teste.local",
    prazoEmDias: -10,
    criadoDiasAtras: 14,
    comentarios: [
      {
        autorEmail: "coordenador@teste.local",
        texto: "Validado na R00 publicada. Apontamento encerrado.",
        diasAtras: 11,
      },
    ],
  },
];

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

/** Gera um PNG 8x8 válido e determinístico para os dados semeados. */
export function imagemDeTeste(nome: string): Buffer {
  const largura = 8;
  const altura = 8;
  let semente = 0;
  for (let i = 0; i < nome.length; i += 1) semente = (semente * 31 + nome.charCodeAt(i)) >>> 0;
  const r = 60 + (semente % 140);
  const g = 60 + ((semente >>> 8) % 140);
  const b = 60 + ((semente >>> 16) % 140);

  const linhas: Buffer[] = [];
  for (let y = 0; y < altura; y += 1) {
    const linha = Buffer.alloc(1 + largura * 3);
    linha[0] = 0;
    for (let x = 0; x < largura; x += 1) {
      const borda = x === 0 || y === 0 || x === largura - 1 || y === altura - 1;
      linha[1 + x * 3] = borda ? 40 : r;
      linha[2 + x * 3] = borda ? 40 : g;
      linha[3 + x * 3] = borda ? 40 : b;
    }
    linhas.push(linha);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largura, 0);
  ihdr.writeUInt32BE(altura, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const idat = deflateSync(Buffer.concat(linhas));
  const texto = Buffer.from(`Comment\0${nome}`, "latin1");

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    blocoPng("IHDR", ihdr),
    blocoPng("tEXt", texto),
    blocoPng("IDAT", idat),
    blocoPng("IEND", Buffer.alloc(0)),
  ]);
}
