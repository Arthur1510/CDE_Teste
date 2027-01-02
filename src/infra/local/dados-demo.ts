import type { EstadoDaRevisao } from "@/core/domain/documento";
import type { Fase } from "@/core/domain/fase";
import type { Formato } from "@/core/domain/formato";
import type { SituacaoDaSubmissao } from "@/core/domain/submissao";
import type { ApontamentoDeTeste } from "./apontamentos-de-teste";

export const PROJETO_DEMO = {
  codigo: "EHP",
  nome: "Edifício Horizonte Paulista",
} as const;

export interface DestinoDemoNoPedido {
  readonly tituloDoApontamento: string;
  readonly destino: "RESOLVER" | "LIBERAR_VISIBILIDADE";
  readonly novaVisibilidade?: "EQUIPES_SELECIONADAS" | "TODAS_EQUIPES";
  readonly novasEquipesNomes?: readonly string[];
  readonly novoResponsavelEmail?: string;
}

export interface RevisaoDemo {
  readonly estado: EstadoDaRevisao;
  readonly versoes: readonly (readonly Formato[])[];
  readonly diasAtras: number;
  readonly pedido?: {
    readonly situacao: Exclude<SituacaoDaSubmissao, "APROVADA">;
    readonly oQueMudou?: string;
    readonly motivo?: string;
    readonly destinos?: readonly DestinoDemoNoPedido[];
  };
  readonly ressalvas?: string;
}

export interface DocumentoDemo {
  readonly disciplina: "ARQ" | "EST" | "HID" | "ELE" | "PAI";
  readonly fase: Fase;
  readonly tipo: "PL" | "CT" | "DT" | "MO";
  readonly folha: string;
  readonly titulo: string;
  readonly escala?: string;
  readonly caminho?: readonly string[];
  readonly revisoes: readonly RevisaoDemo[];
}

const rev = (
  estado: EstadoDaRevisao,
  diasAtras: number,
  versoes: RevisaoDemo["versoes"] = [["PDF"]],
  outros: Pick<RevisaoDemo, "pedido" | "ressalvas"> = {},
): RevisaoDemo => ({ estado, diasAtras, versoes, ...outros });

/**
 * Massa realista para demonstração em `npm run dev` (`npm run db:semear:demo`):
 * cobre todas as 5 disciplinas, 4 fases, subpastas aninhadas, revisões publicadas/compartilhadas/WIP/arquivadas,
 * validações concluídas, fila ativa de aprovações (inclusive com destinos de apontamentos) e devoluções.
 */
export const DOCUMENTOS_DEMO: readonly DocumentoDemo[] = [
  // ==================== ARQUITETURA (ARQ) ====================
  {
    disciplina: "ARQ",
    fase: "ESTUDO_PRELIMINAR",
    tipo: "PL",
    folha: "F001",
    titulo: "Planta baixa do térreo e implantação",
    escala: "1 : 100",
    caminho: ["Plantas"],
    revisoes: [rev("ARQUIVADO", 140), rev("PUBLICADO", 125)],
  },
  {
    disciplina: "ARQ",
    fase: "ANTEPROJETO",
    tipo: "PL",
    folha: "F001",
    titulo: "Planta baixa do térreo",
    escala: "1 : 75",
    caminho: ["Plantas", "Térreo"],
    revisoes: [rev("ARQUIVADO", 98), rev("PUBLICADO", 82, [["PDF", "DWG"]])],
  },
  {
    disciplina: "ARQ",
    fase: "PRE_EXECUTIVO",
    tipo: "PL",
    folha: "F001",
    titulo: "Planta baixa do térreo",
    escala: "1 : 50",
    caminho: ["Plantas", "Térreo"],
    revisoes: [rev("PUBLICADO", 52, [["PDF", "DWG"]])],
  },
  {
    disciplina: "ARQ",
    fase: "EXECUTIVO",
    tipo: "PL",
    folha: "F001",
    titulo: "Planta baixa do térreo — Hall e recepção",
    escala: "1 : 50",
    caminho: ["Plantas", "Térreo"],
    revisoes: [
      rev("ARQUIVADO", 36, [["PDF", "DWG"]]),
      rev("PUBLICADO", 21, [["PDF", "DWG"]]),
      rev("WIP", 1, [["PDF", "DWG"], ["PDF"]], {
        pedido: {
          situacao: "PENDENTE",
          oQueMudou: "Porta do hall social ampliada para 1,60 m e compatibilização do pilar P4 no eixo B.",
          destinos: [
            {
              tituloDoApontamento: "Ampliar vão livre da porta do hall social (NBR 9050)",
              destino: "RESOLVER",
            },
            {
              tituloDoApontamento: "Compatibilizar recuo de alvenaria no eixo B com Estrutura",
              destino: "LIBERAR_VISIBILIDADE",
              novaVisibilidade: "EQUIPES_SELECIONADAS",
              novasEquipesNomes: ["Estrutura"],
              novoResponsavelEmail: "projetista.est@teste.local",
            },
          ],
        },
      }),
    ],
  },
  {
    disciplina: "ARQ",
    fase: "EXECUTIVO",
    tipo: "PL",
    folha: "F002",
    titulo: "Planta baixa do pavimento tipo (1º ao 8º)",
    escala: "1 : 50",
    caminho: ["Plantas", "Pavimento Tipo"],
    revisoes: [
      rev("ARQUIVADO", 40, [["PDF"]]),
      rev("PUBLICADO", 24, [["PDF", "DWG"]], {
        ressalvas:
          "Conferir na obra a abertura final dos shafts dos banhos antes da alvenaria de vedação.\nDetalhe da porta corta-fogo sai na R02.",
      }),
      rev("COMPARTILHADO", 4, [["PDF", "DWG"]]),
    ],
  },
  {
    disciplina: "ARQ",
    fase: "EXECUTIVO",
    tipo: "PL",
    folha: "F003",
    titulo: "Planta da cobertura, casa de máquinas e barrilete",
    escala: "1 : 50",
    caminho: ["Plantas", "Cobertura"],
    revisoes: [
      rev("COMPARTILHADO", 9, [["PDF", "DWG"]]),
      rev("WIP", 2, [["PDF"]]),
    ],
  },
  {
    disciplina: "ARQ",
    fase: "EXECUTIVO",
    tipo: "CT",
    folha: "F001",
    titulo: "Corte longitudinal AA — Escada e reservatório",
    escala: "1 : 50",
    caminho: ["Cortes e Fachadas"],
    revisoes: [
      rev("PUBLICADO", 18, [["PDF", "DWG"]]),
      rev("WIP", 2, [["PDF"]], {
        pedido: { situacao: "PENDENTE", oQueMudou: "Atualizado pé-direito do subsolo após revisão estrutural." },
      }),
    ],
  },
  {
    disciplina: "ARQ",
    fase: "EXECUTIVO",
    tipo: "DT",
    folha: "F001",
    titulo: "Detalhamento de esquadrias da fachada norte",
    escala: "1 : 20",
    caminho: ["Detalhamentos"],
    revisoes: [
      rev("WIP", 3, [["PDF"], ["PDF"]], {
        pedido: {
          situacao: "DEVOLVIDA",
          motivo: "Faltou especificar vidro laminado 8 mm no peitoril das varandas e pingadeira em granito.",
        },
      }),
    ],
  },

  // ==================== ESTRUTURA (EST) ====================
  {
    disciplina: "EST",
    fase: "ANTEPROJETO",
    tipo: "PL",
    folha: "F001",
    titulo: "Lançamento estrutural do térreo",
    escala: "1 : 75",
    caminho: ["Formas"],
    revisoes: [rev("PUBLICADO", 78, [["PDF", "DWG"]])],
  },
  {
    disciplina: "EST",
    fase: "PRE_EXECUTIVO",
    tipo: "PL",
    folha: "F001",
    titulo: "Formas e locação de pilares do térreo",
    escala: "1 : 50",
    caminho: ["Formas"],
    revisoes: [rev("PUBLICADO", 46, [["PDF", "DWG"]])],
  },
  {
    disciplina: "EST",
    fase: "EXECUTIVO",
    tipo: "PL",
    folha: "F001",
    titulo: "Formas do térreo — Eixos A a E",
    escala: "1 : 50",
    caminho: ["Formas"],
    revisoes: [
      rev("ARQUIVADO", 32, [["PDF"]]),
      rev("PUBLICADO", 16, [["PDF", "DWG"]]),
      rev("COMPARTILHADO", 3, [["PDF", "DWG"]]),
    ],
  },
  {
    disciplina: "EST",
    fase: "EXECUTIVO",
    tipo: "PL",
    folha: "F002",
    titulo: "Formas do pavimento tipo e furos em vigas",
    escala: "1 : 50",
    caminho: ["Formas"],
    revisoes: [
      rev("PUBLICADO", 19, [["PDF", "DWG"]]),
      rev("WIP", 1, [["PDF", "DWG"]], {
        pedido: {
          situacao: "PENDENTE",
          oQueMudou: "Incluídos furos Ø100 mm na viga V112 conforme locação de Hidrossanitário.",
          destinos: [
            {
              tituloDoApontamento: "Confirmar furos Ø100 mm na viga V112 para drenagem",
              destino: "RESOLVER",
            },
          ],
        },
      }),
    ],
  },
  {
    disciplina: "EST",
    fase: "EXECUTIVO",
    tipo: "DT",
    folha: "F001",
    titulo: "Armação positiva e negativa das lajes L101 a L108",
    escala: "1 : 25",
    caminho: ["Armações"],
    revisoes: [rev("PUBLICADO", 12, [["PDF", "DWG"]])],
  },
  {
    disciplina: "EST",
    fase: "EXECUTIVO",
    tipo: "MO",
    folha: "F001",
    titulo: "Modelo BIM federado da superestrutura",
    caminho: ["Modelos BIM"],
    revisoes: [rev("COMPARTILHADO", 7, [["IFC", "RVT"]])],
  },

  // ==================== HIDROSSANITÁRIO (HID) ====================
  {
    disciplina: "HID",
    fase: "PRE_EXECUTIVO",
    tipo: "PL",
    folha: "F001",
    titulo: "Distribuição geral de água fria e esgoto — Térreo",
    escala: "1 : 50",
    caminho: ["Prumadas"],
    revisoes: [rev("PUBLICADO", 42, [["PDF"]])],
  },
  {
    disciplina: "HID",
    fase: "EXECUTIVO",
    tipo: "PL",
    folha: "F001",
    titulo: "Água fria, água quente e esgoto — Pavimento tipo",
    escala: "1 : 50",
    caminho: ["Prumadas"],
    revisoes: [
      rev("PUBLICADO", 15, [["PDF", "DWG"]]),
      rev("WIP", 2, [["PDF"], ["PDF"], ["PDF", "DWG"]], {
        pedido: {
          situacao: "DEVOLVIDA",
          motivo: "Verificar interferência da prumada ES-01 com a viga V105 e detalhar registro geral de gaveta.",
        },
      }),
    ],
  },
  {
    disciplina: "HID",
    fase: "EXECUTIVO",
    tipo: "PL",
    folha: "F002",
    titulo: "Barrilete, pressurização e reservatório superior",
    escala: "1 : 50",
    caminho: ["Barrilete"],
    revisoes: [rev("COMPARTILHADO", 5, [["PDF", "DWG"]])],
  },

  // ==================== ELÉTRICA (ELE) ====================
  {
    disciplina: "ELE",
    fase: "PRE_EXECUTIVO",
    tipo: "PL",
    folha: "F001",
    titulo: "Pontos de iluminação, tomadas e QDL — Pavimento tipo",
    escala: "1 : 50",
    caminho: ["Plantas"],
    revisoes: [rev("PUBLICADO", 38, [["PDF"]])],
  },
  {
    disciplina: "ELE",
    fase: "EXECUTIVO",
    tipo: "PL",
    folha: "F001",
    titulo: "Iluminação, força e circuitos do pavimento tipo",
    escala: "1 : 50",
    caminho: ["Plantas"],
    revisoes: [
      rev("PUBLICADO", 14, [["PDF", "DWG"]]),
      rev("WIP", 1, [["PDF", "DWG"]], {
        pedido: {
          situacao: "PENDENTE",
          oQueMudou: "Reposicionado QDL-01 fora da área de abertura da porta do hall e separado circuito do ar-condicionado.",
        },
      }),
    ],
  },
  {
    disciplina: "ELE",
    fase: "EXECUTIVO",
    tipo: "DT",
    folha: "F001",
    titulo: "Diagrama unifilar geral e quadro QDG",
    escala: "S/ ESC",
    caminho: ["Diagramas"],
    revisoes: [rev("COMPARTILHADO", 6, [["PDF"]])],
  },

  // ==================== PAISAGISMO (PAI) ====================
  {
    disciplina: "PAI",
    fase: "PRE_EXECUTIVO",
    tipo: "PL",
    folha: "F001",
    titulo: "Implantação de áreas externas e praça de acesso",
    escala: "1 : 100",
    caminho: ["Áreas Externas"],
    revisoes: [rev("PUBLICADO", 30, [["PDF"]])],
  },
  {
    disciplina: "PAI",
    fase: "EXECUTIVO",
    tipo: "PL",
    folha: "F001",
    titulo: "Paginação de piso drenante e plantio do térreo",
    escala: "1 : 50",
    caminho: ["Áreas Externas"],
    revisoes: [
      rev("PUBLICADO", 10, [["PDF", "DWG"]]),
      rev("WIP", 2, [["PDF"]]),
    ],
  },

  // ==================== PARA A ATIVIDADE SIMULADA (atividade-demo.ts) ====================
  {
    disciplina: "ARQ",
    fase: "EXECUTIVO",
    tipo: "DT",
    folha: "F002",
    titulo: "Detalhamento dos banhos do pavimento tipo",
    escala: "1 : 20",
    caminho: ["Detalhamentos"],
    revisoes: [rev("WIP", 3, [["PDF", "DWG"]])],
  },
  {
    disciplina: "ARQ",
    fase: "EXECUTIVO",
    tipo: "DT",
    folha: "F003",
    titulo: "Detalhamento da escada enclausurada",
    escala: "1 : 20",
    caminho: ["Detalhamentos"],
    revisoes: [rev("WIP", 3, [["PDF", "DWG"]])],
  },
  {
    disciplina: "ARQ",
    fase: "EXECUTIVO",
    tipo: "DT",
    folha: "F004",
    titulo: "Detalhamento de bancadas e soleiras",
    escala: "1 : 20",
    caminho: ["Detalhamentos"],
    revisoes: [rev("WIP", 3, [["PDF", "DWG"]])],
  },
  {
    disciplina: "HID",
    fase: "EXECUTIVO",
    tipo: "DT",
    folha: "F001",
    titulo: "Detalhes de registros e hidrômetros individuais",
    escala: "1 : 20",
    caminho: ["Prumadas"],
    revisoes: [rev("WIP", 2, [["PDF", "DWG"]])],
  },
  {
    disciplina: "ELE",
    fase: "EXECUTIVO",
    tipo: "PL",
    folha: "F002",
    titulo: "Iluminação e força da garagem",
    escala: "1 : 50",
    caminho: ["Plantas"],
    revisoes: [rev("WIP", 2, [["PDF", "DWG"]])],
  },
];

/**
 * 14 apontamentos realistas cobrindo todos os fluxos da F04:
 * avulsos, na prancha com pinos posicionados sobre os elementos do PDF, 3 visibilidades,
 * 4 status, prazos vencidos/futuros, comentários, documentos relacionados e imagens 640x400.
 */
export const APONTAMENTOS_DEMO: readonly ApontamentoDeTeste[] = [
  {
    disciplina: "ARQ",
    prancha: {
      codigo: "EHP-ARQ-EX-PL-F001",
      fase: "EXECUTIVO",
      revisaoNumero: 2,
      pino: { pagina: 1, x: 0.21, y: 0.72 },
    },
    visibilidade: "INTERNO",
    titulo: "Ampliar vão livre da porta do hall social (NBR 9050)",
    descricao: "Revisar folha dupla no acesso principal para garantir 1,60 m livres com maçaneta tipo alavanca.",
    pavimento: "Térreo",
    local: "Hall social / acesso",
    prioridade: "ALTA",
    status: "ABERTO",
    autorEmail: "projetista.arq@teste.local",
    responsavelEmail: "projetista.arq@teste.local",
    prazoEmDias: -2,
    criadoDiasAtras: 5,
    comentarios: [
      {
        autorEmail: "coordenador@teste.local",
        texto: "Ajuste conferido na R02 v2; marcado para resolver assim que o pedido for aprovado.",
        diasAtras: 1,
      },
    ],
    imagens: [{ autorEmail: "projetista.arq@teste.local", nomeOriginal: "hall-porta-acesso-terreo.png" }],
  },
  {
    disciplina: "ARQ",
    prancha: {
      codigo: "EHP-ARQ-EX-PL-F001",
      fase: "EXECUTIVO",
      revisaoNumero: 2,
      pino: { pagina: 1, x: 0.27, y: 0.37 },
    },
    documentoRelacionado: { codigo: "EHP-EST-EX-PL-F001", fase: "EXECUTIVO" },
    visibilidade: "INTERNO",
    titulo: "Compatibilizar recuo de alvenaria no eixo B com Estrutura",
    descricao: "A face do pilar P4 avança 5 cm sobre o alinhamento da parede da sala; avaliar engrossamento do reboco ou giro do pilar.",
    pavimento: "Térreo",
    local: "Eixo B / pilar P4",
    prioridade: "ALTA",
    status: "EM_ANDAMENTO",
    autorEmail: "projetista.arq@teste.local",
    responsavelEmail: "projetista.arq@teste.local",
    prazoEmDias: 4,
    criadoDiasAtras: 4,
    imagens: [{ autorEmail: "projetista.arq@teste.local", nomeOriginal: "eixo-b-pilar-p4.png" }],
  },
  {
    disciplina: "ARQ",
    prancha: {
      codigo: "EHP-ARQ-EX-PL-F001",
      fase: "EXECUTIVO",
      revisaoNumero: 1,
      pino: { pagina: 1, x: 0.54, y: 0.32 },
    },
    documentoRelacionado: { codigo: "EHP-HID-EX-PL-F001", fase: "EXECUTIVO" },
    visibilidade: "TODAS_EQUIPES",
    titulo: "Dimensão do shaft hidráulico junto ao banho social",
    descricao: "Confirmar se o vão de 55x60 cm comporta as prumadas de água fria, água quente e esgoto com espaço para registro.",
    pavimento: "Térreo",
    local: "Shaft banho social",
    prioridade: "ALTA",
    status: "EM_ANDAMENTO",
    autorEmail: "coordenador@teste.local",
    responsavelEmail: "projetista.hid@teste.local",
    prazoEmDias: 3,
    criadoDiasAtras: 9,
    comentarios: [
      {
        autorEmail: "projetista.hid@teste.local",
        texto: "Com 60x65 cm fica confortável para manutenção sem invadir o box.",
        diasAtras: 6,
      },
      {
        autorEmail: "projetista.arq@teste.local",
        texto: "Conseguimos ampliar 5 cm para o lado do corredor sem perda na circulação.",
        diasAtras: 4,
      },
    ],
    imagens: [
      { autorEmail: "coordenador@teste.local", nomeOriginal: "shaft-banho-social-corte.png" },
      { autorEmail: "projetista.hid@teste.local", nomeOriginal: "prumadas-shaft-detalhe.png" },
    ],
  },
  {
    disciplina: "ARQ",
    prancha: {
      codigo: "EHP-ARQ-EX-PL-F002",
      fase: "EXECUTIVO",
      revisaoNumero: 2,
      pino: { pagina: 1, x: 0.62, y: 0.48 },
    },
    visibilidade: "EQUIPES_SELECIONADAS",
    equipesVisiveis: ["Estrutura", "Elétrica"],
    titulo: "Rebaixo de forro na varanda técnica para passagem de dreno e eletrocalha",
    descricao: "Forro em gesso precisa descer para cota 2,45 m para acomodar bandeja de infraestrutura e dreno do VRF.",
    pavimento: "Pavimento tipo",
    local: "Varanda técnica",
    prioridade: "MEDIA",
    status: "ABERTO",
    autorEmail: "coordenador@teste.local",
    responsavelEmail: "projetista.ele@teste.local",
    prazoEmDias: 6,
    criadoDiasAtras: 5,
    imagens: [{ autorEmail: "coordenador@teste.local", nomeOriginal: "varanda-tecnica-forro.png" }],
  },
  {
    disciplina: "ARQ",
    prancha: {
      codigo: "EHP-ARQ-PE-PL-F001",
      fase: "PRE_EXECUTIVO",
      revisaoNumero: 0,
      pino: { pagina: 1, x: 0.34, y: 0.68 },
    },
    visibilidade: "TODAS_EQUIPES",
    titulo: "Conferir degrau compensado no patamar da escada enclausurada",
    descricao: "Validar fórmula de Blondel (2e + p entre 63 e 64 cm) na chegada do térreo para a fase executiva.",
    pavimento: "Térreo",
    local: "Escada enclausurada",
    prioridade: "MEDIA",
    status: "EM_ANDAMENTO",
    autorEmail: "coordenador@teste.local",
    responsavelEmail: "projetista.arq@teste.local",
    prazoEmDias: 8,
    criadoDiasAtras: 22,
    comentarios: [
      {
        autorEmail: "projetista.arq@teste.local",
        texto: "Ajuste sendo incorporado na prancha executiva F001 e no corte AA.",
        diasAtras: 3,
      },
    ],
  },
  {
    disciplina: "EST",
    prancha: {
      codigo: "EHP-EST-EX-PL-F002",
      fase: "EXECUTIVO",
      revisaoNumero: 1,
      pino: { pagina: 1, x: 0.36, y: 0.56 },
    },
    documentoRelacionado: { codigo: "EHP-HID-EX-PL-F001", fase: "EXECUTIVO" },
    visibilidade: "EQUIPES_SELECIONADAS",
    equipesVisiveis: ["Hidrossanitário"],
    titulo: "Confirmar furos Ø100 mm na viga V112 para drenagem",
    descricao: "Locar centro dos furos a 22 cm da face inferior da viga V112 mantendo armadura de reforço lateral.",
    pavimento: "Pavimento tipo",
    local: "Viga V112 / eixo 3",
    prioridade: "ALTA",
    status: "EM_ANDAMENTO",
    autorEmail: "projetista.hid@teste.local",
    responsavelEmail: "projetista.est@teste.local",
    prazoEmDias: 2,
    criadoDiasAtras: 7,
    comentarios: [
      {
        autorEmail: "projetista.est@teste.local",
        texto: "Furos e estribos de reforço já lançados na R01 enviada para aprovação.",
        diasAtras: 1,
      },
    ],
    imagens: [{ autorEmail: "projetista.est@teste.local", nomeOriginal: "furos-viga-v112.png" }],
  },
  {
    disciplina: "EST",
    prancha: {
      codigo: "EHP-EST-EX-PL-F001",
      fase: "EXECUTIVO",
      revisaoNumero: 2,
      pino: { pagina: 1, x: 0.42, y: 0.25 },
    },
    visibilidade: "TODAS_EQUIPES",
    titulo: "Sobrecarga da laje L102 na área de gerador e subestação",
    descricao: "Confirmar sobrecarga de 750 kgf/m² junto à Elétrica antes da publicação definitiva da R02.",
    pavimento: "Térreo",
    local: "Laje L102 / eixo B-C",
    prioridade: "MEDIA",
    status: "RESOLVIDO",
    resolvidoNaRevisaoNumero: 2,
    autorEmail: "coordenador@teste.local",
    responsavelEmail: "projetista.est@teste.local",
    prazoEmDias: 1,
    criadoDiasAtras: 11,
    comentarios: [
      {
        autorEmail: "projetista.ele@teste.local",
        texto: "Equipamento confirmado em 620 kgf/m², dentro da margem de projeto.",
        diasAtras: 5,
      },
    ],
  },
  {
    disciplina: "HID",
    prancha: {
      codigo: "EHP-HID-EX-PL-F002",
      fase: "EXECUTIVO",
      revisaoNumero: 0,
      pino: { pagina: 1, x: 0.54, y: 0.34 },
    },
    visibilidade: "EQUIPES_SELECIONADAS",
    equipesVisiveis: ["Arquitetura", "Elétrica"],
    titulo: "Ponto de força dedicado para bombas de pressurização do barrilete",
    descricao: "Prever ponto trifásico 220 V com quadro de comando alternado junto ao reservatório superior.",
    pavimento: "Cobertura",
    local: "Barrilete / casa de bombas",
    prioridade: "ALTA",
    status: "ABERTO",
    autorEmail: "projetista.hid@teste.local",
    responsavelEmail: "projetista.ele@teste.local",
    prazoEmDias: -1,
    criadoDiasAtras: 8,
    imagens: [{ autorEmail: "projetista.hid@teste.local", nomeOriginal: "barrilete-bombas-pressurizacao.png" }],
  },
  {
    disciplina: "HID",
    visibilidade: "INTERNO",
    titulo: "Revisar dimensionamento da linha de recalque da cisterna",
    descricao: "Validar perda de carga considerando curva longa de 90° na saída da casa de bombas do subsolo.",
    pavimento: "Subsolo",
    local: "Casa de bombas",
    prioridade: "MEDIA",
    status: "EM_ANDAMENTO",
    autorEmail: "projetista.hid@teste.local",
    responsavelEmail: "projetista.hid@teste.local",
    prazoEmDias: 5,
    criadoDiasAtras: 4,
  },
  {
    disciplina: "ELE",
    prancha: {
      codigo: "EHP-ELE-EX-PL-F001",
      fase: "EXECUTIVO",
      revisaoNumero: 0,
      pino: { pagina: 1, x: 0.28, y: 0.4 },
    },
    documentoRelacionado: { codigo: "EHP-ARQ-EX-PL-F002", fase: "EXECUTIVO" },
    visibilidade: "EQUIPES_SELECIONADAS",
    equipesVisiveis: ["Arquitetura"],
    titulo: "Conflito do quadro QDL-01 com folha aberta da porta de acesso",
    descricao: "Mover o quadro 35 cm para a direita ou espelhar sentido de abertura da porta do hall.",
    pavimento: "Pavimento tipo",
    local: "Circulação / QDL-01",
    prioridade: "ALTA",
    status: "RESOLVIDO",
    resolvidoNaRevisaoNumero: 1,
    autorEmail: "coordenador@teste.local",
    responsavelEmail: "projetista.ele@teste.local",
    prazoEmDias: 0,
    criadoDiasAtras: 10,
    comentarios: [
      {
        autorEmail: "projetista.ele@teste.local",
        texto: "QDL-01 deslocado na R01 enviada para aprovação.",
        diasAtras: 1,
      },
    ],
    imagens: [{ autorEmail: "coordenador@teste.local", nomeOriginal: "qdl-01-conflito-porta.png" }],
  },
  {
    disciplina: "ELE",
    visibilidade: "TODAS_EQUIPES",
    titulo: "Definir rota de fibra óptica e interfonia entre portaria e prumada",
    descricao: "Apontamento avulso de compatibilização: validar tubulação seca Ø40 mm sob a praça de entrada.",
    pavimento: "Térreo",
    local: "Portaria / praça de acesso",
    prioridade: "BAIXA",
    status: "ABERTO",
    autorEmail: "coordenador@teste.local",
    responsavelEmail: "projetista.ele@teste.local",
    prazoEmDias: 12,
    criadoDiasAtras: 3,
  },
  {
    disciplina: "PAI",
    prancha: {
      codigo: "EHP-PAI-EX-PL-F001",
      fase: "EXECUTIVO",
      revisaoNumero: 0,
      pino: { pagina: 1, x: 0.43, y: 0.82 },
    },
    documentoRelacionado: { codigo: "EHP-HID-EX-PL-F001", fase: "EXECUTIVO" },
    visibilidade: "EQUIPES_SELECIONADAS",
    equipesVisiveis: ["Hidrossanitário"],
    titulo: "Prever ponto de irrigação e ralo linear na praça de acesso",
    descricao: "Garantir drenagem sob o piso drenante e ponto de água Ø25 mm junto aos canteiros de ipê amarelo.",
    pavimento: "Térreo",
    local: "Praça de acesso",
    prioridade: "MEDIA",
    status: "ABERTO",
    autorEmail: "projetista.pai@teste.local",
    responsavelEmail: "projetista.hid@teste.local",
    prazoEmDias: 9,
    criadoDiasAtras: 6,
    imagens: [{ autorEmail: "projetista.pai@teste.local", nomeOriginal: "praca-acesso-drenagem.png" }],
  },
  {
    disciplina: "ARQ",
    prancha: {
      codigo: "EHP-ARQ-EX-CT-F001",
      fase: "EXECUTIVO",
      revisaoNumero: 0,
      pino: { pagina: 1, x: 0.41, y: 0.21 },
    },
    visibilidade: "TODAS_EQUIPES",
    titulo: "Altura livre mínima de 2,30 m sob vigas da garagem validada",
    descricao: "Conferido pé-direito útil no corte longitudinal AA com Estrutura e Hidrossanitário.",
    pavimento: "Subsolo",
    local: "Garagem / rampa",
    prioridade: "MEDIA",
    status: "ENCERRADO",
    autorEmail: "coordenador@teste.local",
    responsavelEmail: "projetista.arq@teste.local",
    prazoEmDias: -8,
    criadoDiasAtras: 16,
    comentarios: [
      {
        autorEmail: "coordenador@teste.local",
        texto: "Validado na R00 publicada. Apontamento encerrado.",
        diasAtras: 10,
      },
    ],
  },
  {
    disciplina: "EST",
    visibilidade: "TODAS_EQUIPES",
    titulo: "Relatório de sondagem SPT incorporado ao memorial de fundações",
    descricao: "Cota de apoio dos blocos validada conforme boletim final de sondagem.",
    pavimento: "Subsolo",
    local: "Fundações",
    prioridade: "BAIXA",
    status: "ENCERRADO",
    autorEmail: "coordenador@teste.local",
    responsavelEmail: "projetista.est@teste.local",
    prazoEmDias: -14,
    criadoDiasAtras: 20,
  },
];
