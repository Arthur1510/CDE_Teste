import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

/**
 * Cada caso passa pelo eslint.config.mjs real, com o caminho que o arquivo teria no projeto.
 * Assim, uma regra substituída por outro bloco do flat config também derruba o teste.
 */
const eslint = new ESLint();

const IMPORTACAO = "@typescript-eslint/no-restricted-imports";
const SINTAXE = "no-restricted-syntax";
const GLOBAL = "no-restricted-globals";

const NUCLEO_PURO = "src/core/ deve ser TypeScript puro";
const NUCLEO_SEM_NODE = "src/core/ não usa módulos do Node";
const NUCLEO_SEM_AMBIENTE = "src/core/ não lê o ambiente";
const INFRA_SEM_INTERFACE = "não conhece a interface";
const COMPONENTE_SEM_INFRA = "não podem importar infraestrutura";
const COMPONENTE_SEM_CASO_DE_USO = "não executam casos de uso";
const COMPONENTE_SO_TIPOS = "importam apenas tipos";
const APP_SO_CONTAINER = "só conhece `@/infra/container`";
const PAPEL = "Permissão não se decide na interface";
const PALETA = "Cor da paleta padrão do Tailwind";
const SO_NO_LEITOR = "`pdfjs-dist` só entra em src/components/lib/leitor-de-pdf.ts";
const SO_NO_WORKER = "`hash-wasm` só entra em src/app/(sessao)/p/[projetoId]/enviar/worker-de-hash.ts";
const SO_NO_SMTP = "`nodemailer` só entra em src/infra/cloud/email-smtp.ts";

const NUCLEO = "src/core/use-cases/exemplo.ts";
const INFRA = "src/infra/db/exemplo.ts";
const COMPONENTE = "src/components/domain/Exemplo.tsx";
const APP = "src/app/exemplo/page.tsx";
const LEITOR_DE_PDF = "src/components/lib/leitor-de-pdf.ts";
const WORKER_DE_HASH = "src/app/(sessao)/p/[projetoId]/enviar/worker-de-hash.ts";
const EMAIL_SMTP = "src/infra/cloud/email-smtp.ts";

async function errosDe(arquivo: string, codigo: string) {
  const [resultado] = await eslint.lintText(codigo, { filePath: arquivo });
  expect(resultado.messages.filter(({ fatal }) => fatal)).toEqual([]);
  return resultado.messages.map(({ ruleId, message }) => ({ regra: ruleId, mensagem: message }));
}

const importar = (origem: string) => `import { x } from "${origem}";\nexport const y = x;\n`;

type Violacao = [arquivo: string, codigo: string, regra: string, mensagem: string];

const violacoes: Violacao[] = [
  ...[
    "next",
    "next/headers",
    "react",
    "react/jsx-runtime",
    "react-dom",
    "@supabase/supabase-js",
    "@prisma/client",
    "drizzle-orm",
    "drizzle-orm/pg-core",
    "postgres",
    "@electric-sql/pglite",
    "@aws-sdk/client-s3",
    "resend",
    "@/infra/container",
    "@/app/page",
    "@/components/ui/button",
    "../../infra/config",
    "../../app/page",
    "../../components/ui/button",
  ].map((origem): Violacao => [NUCLEO, importar(origem), IMPORTACAO, NUCLEO_PURO]),
  ...["node:crypto", "node:fs/promises", "crypto", "fs/promises"].map(
    (origem): Violacao => [NUCLEO, importar(origem), IMPORTACAO, NUCLEO_SEM_NODE],
  ),
  [NUCLEO, `import type { PGlite } from "@electric-sql/pglite";\nexport type X = PGlite;\n`, IMPORTACAO, NUCLEO_PURO],
  [NUCLEO, `export { x } from "@/infra/config";\n`, IMPORTACAO, NUCLEO_PURO],
  [NUCLEO, `export const x = () => import("@/infra/config");\n`, SINTAXE, NUCLEO_PURO],
  [NUCLEO, `export type X = import("drizzle-orm").SQL;\n`, SINTAXE, NUCLEO_PURO],
  [NUCLEO, `export const x = process.env.APP_RUNTIME;\n`, GLOBAL, NUCLEO_SEM_AMBIENTE],
  [NUCLEO, `export const x = globalThis.process.env;\n`, GLOBAL, NUCLEO_SEM_AMBIENTE],
  ["src/core/domain/Exemplo.tsx", importar("react"), IMPORTACAO, NUCLEO_PURO],

  ...["@/app/page", "@/components/ui/button", "../../app/page", "../../components/ui/button"].map(
    (origem): Violacao => [INFRA, importar(origem), IMPORTACAO, INFRA_SEM_INTERFACE],
  ),
  [INFRA, `export const x = () => import("@/app/page");\n`, SINTAXE, INFRA_SEM_INTERFACE],

  ...[
    "@supabase/supabase-js",
    "@prisma/client",
    "drizzle-orm",
    "drizzle-orm/pg-core",
    "@/infra/container",
    "../../infra/config",
  ].map((origem): Violacao => [COMPONENTE, importar(origem), IMPORTACAO, COMPONENTE_SEM_INFRA]),
  ...["@/core/use-cases/criarProjeto", "@/core/ports/unit-of-work", "../../core/ports/unit-of-work"].map(
    (origem): Violacao => [COMPONENTE, importar(origem), IMPORTACAO, COMPONENTE_SEM_CASO_DE_USO],
  ),
  [
    COMPONENTE,
    `import type { X } from "@/core/ports/unit-of-work";\nexport type Y = X;\n`,
    IMPORTACAO,
    COMPONENTE_SEM_CASO_DE_USO,
  ],
  [COMPONENTE, importar("@/core/domain/policies"), IMPORTACAO, COMPONENTE_SO_TIPOS],
  [
    COMPONENTE,
    `import { podeVer, type Papel } from "@/core/domain/policies";\nexport const x = (p: Papel) => podeVer(p);\n`,
    IMPORTACAO,
    COMPONENTE_SO_TIPOS,
  ],
  [COMPONENTE, `export const x = () => import("@/core/domain/policies");\n`, SINTAXE, COMPONENTE_SO_TIPOS],

  ...["@/infra/config", "@/infra/db/conexao-local", "@/infra/container-falso", "../../infra/config", "@/infra"].map(
    (origem): Violacao => [APP, importar(origem), IMPORTACAO, APP_SO_CONTAINER],
  ),
  [APP, `export const x = () => import("@/infra/config");\n`, SINTAXE, APP_SO_CONTAINER],
  ["src/proxy.ts", importar("@/infra/config"), IMPORTACAO, APP_SO_CONTAINER],

  ...[COMPONENTE, APP].flatMap((arquivo) => [
    ...[
      `papel === "COORDENADOR"`,
      `"COORDENADOR" !== papel`,
      `role == "admin"`,
      `membro.papel === "OBRA"`,
      `membro?.papel === "OBRA"`,
      `membro!.papel !== "OBRA"`,
      `membro["papel"] === "OBRA"`,
      `user.role === "admin"`,
      `["OBRA", "LEITOR"].includes(papel)`,
      `internos.has(membro.papel)`,
    ].map((expressao): Violacao => [arquivo, `export const x = ${expressao};\n`, SINTAXE, PAPEL]),
    [
      arquivo,
      `export function X({ papel }: { papel: string }) {\n  switch (papel) {\n    default:\n      return null;\n  }\n}\n`,
      SINTAXE,
      PAPEL,
    ] satisfies Violacao,
    ...[
      `<p className="bg-green-500" />`,
      `<p className="p-2 hover:text-slate-700/50" />`,
      `<p className="border-t-red-950" />`,
      `<p className="bg-white" />`,
      `<p className="bg-black/50" />`,
      "<p className={`p-2 ${y} from-blue-50`} />",
      `<p className={cn("p-2", ativo && "ring-amber-300")} />`,
    ].map((jsx): Violacao => [arquivo, `export const X = () => ${jsx};\n`, SINTAXE, PALETA]),
  ]),
];

/** Todas as formas de alcançar um pacote, com a regra que recusa cada uma. */
const formasDeImportar = (pacote: string): [codigo: string, regra: string][] => [
  [importar(pacote), IMPORTACAO],
  [`import "${pacote}";\n`, IMPORTACAO],
  [`import type { X } from "${pacote}";\nexport type Y = X;\n`, IMPORTACAO],
  [`import { type X } from "${pacote}";\nexport type Y = X;\n`, IMPORTACAO],
  [`export * from "${pacote}";\n`, IMPORTACAO],
  [`export type { X } from "${pacote}";\n`, IMPORTACAO],
  [`export const x = () => import("${pacote}");\n`, SINTAXE],
  [`export const x = () => import(\`${pacote}\`);\n`, SINTAXE],
  [`export type X = import("${pacote}").Y;\n`, SINTAXE],
  [`export type X = typeof import("${pacote}");\n`, SINTAXE],
];

const recusarPacote = (arquivos: string[], pacotes: string[], mensagem: string): Violacao[] =>
  arquivos.flatMap((arquivo) =>
    pacotes.flatMap((pacote) =>
      formasDeImportar(pacote).map(([codigo, regra]): Violacao => [arquivo, codigo, regra, mensagem]),
    ),
  );

const EM_TODAS_AS_CAMADAS = [NUCLEO, INFRA, COMPONENTE, APP, "src/proxy.ts"];

const bibliotecasIsoladas: Violacao[] = [
  ...recusarPacote(
    [
      ...EM_TODAS_AS_CAMADAS,
      WORKER_DE_HASH,
      EMAIL_SMTP,
      "src/components/domain/PranchaViewer.tsx",
      "src/components/domain/leitor-de-pdf.ts",
      "src/components/lib/leitor-de-pdf.test.ts",
    ],
    ["pdfjs-dist", "pdfjs-dist/legacy/build/pdf.mjs"],
    SO_NO_LEITOR,
  ),
  ...recusarPacote(
    [
      ...EM_TODAS_AS_CAMADAS,
      LEITOR_DE_PDF,
      EMAIL_SMTP,
      "src/app/(sessao)/p/[projetoId]/enviar/lote.ts",
      "src/app/(sessao)/p/[projetoId]/enviar/partes/worker-de-hash.ts",
      "src/app/(sessao)/p/[projetoId]/documentos/worker-de-hash.ts",
      // Lido como padrão de caminho, `[projetoId]` seria uma só letra, e a exceção cairia na pasta errada.
      "src/app/(sessao)/p/p/enviar/worker-de-hash.ts",
    ],
    ["hash-wasm"],
    SO_NO_WORKER,
  ),
  ...recusarPacote(
    [
      ...EM_TODAS_AS_CAMADAS,
      LEITOR_DE_PDF,
      WORKER_DE_HASH,
      "src/infra/container.ts",
      "src/infra/local/email-local.ts",
      "src/infra/local/email-smtp.ts",
      "src/app/api/rotina-diaria/route.ts",
    ],
    ["nodemailer", "nodemailer/lib/smtp-transport"],
    SO_NO_SMTP,
  ),
  [NUCLEO, importar("../../../node_modules/pdfjs-dist/build/pdf.mjs"), IMPORTACAO, SO_NO_LEITOR],
];

const demaisRestricoesDosModulos: Violacao[] = [
  ...["@/infra/container", "drizzle-orm", "@supabase/supabase-js"].map(
    (origem): Violacao => [LEITOR_DE_PDF, importar(origem), IMPORTACAO, COMPONENTE_SEM_INFRA],
  ),
  [LEITOR_DE_PDF, importar("@/core/use-cases/emitir-download"), IMPORTACAO, COMPONENTE_SEM_CASO_DE_USO],
  [LEITOR_DE_PDF, importar("@/core/domain/policies"), IMPORTACAO, COMPONENTE_SO_TIPOS],
  [LEITOR_DE_PDF, `export const x = () => import("@/infra/config");\n`, SINTAXE, COMPONENTE_SEM_INFRA],
  [WORKER_DE_HASH, importar("@/infra/config"), IMPORTACAO, APP_SO_CONTAINER],
  [WORKER_DE_HASH, `export const x = () => import("@/infra/config");\n`, SINTAXE, APP_SO_CONTAINER],
  [EMAIL_SMTP, importar("@/app/page"), IMPORTACAO, INFRA_SEM_INTERFACE],
  [EMAIL_SMTP, `export const x = () => import("@/app/page");\n`, SINTAXE, INFRA_SEM_INTERFACE],
  ...[LEITOR_DE_PDF, WORKER_DE_HASH].flatMap((arquivo): Violacao[] => [
    [arquivo, `export const x = membro.papel === "OBRA";\n`, SINTAXE, PAPEL],
    [arquivo, `export const x = "bg-green-500";\n`, SINTAXE, PALETA],
  ]),
];

type Permissao = [arquivo: string, codigo: string];

const permitidos: Permissao[] = [
  [NUCLEO, importar("@/core/domain/projeto")],
  [NUCLEO, importar("../ports/unit-of-work")],
  [NUCLEO, `export const x = () => crypto.getRandomValues(new Uint8Array(32));\n`],
  [NUCLEO, `export const ehCoordenador = (papel: string) => papel === "COORDENADOR";\n`],

  [INFRA, importar("drizzle-orm")],
  [INFRA, importar("node:fs/promises")],
  [INFRA, importar("@/core/ports/unit-of-work")],
  [INFRA, `export const x = process.env.APP_RUNTIME;\n`],

  [COMPONENTE, importar("@/components/ui/button")],
  [COMPONENTE, importar("next/link")],
  [COMPONENTE, `import type { Papel } from "@/core/domain/membro";\nexport type X = Papel;\n`],
  [COMPONENTE, `import { type Papel } from "@/core/domain/membro";\nexport type X = Papel;\n`],

  [APP, importar("@/infra/container")],
  [APP, importar("../../infra/container")],
  [APP, `export const x = () => import("@/infra/container");\n`],
  [APP, importar("@/core/use-cases/criarProjeto")],
  [APP, importar("@/components/ui/button")],

  ...[COMPONENTE, APP].flatMap((arquivo): Permissao[] => [
    [arquivo, `export const x = allowedActions.convidar === true;\n`],
    [arquivo, `export const x = nomes[membro.papel];\n`],
    [arquivo, `export const X = () => <p role="status">{papel}</p>;\n`],
    [arquivo, `export const X = () => <p className="bg-primary font-black text-status-wip-fg border-input" />;\n`],
    [arquivo, `export const X = () => <p className="bg-transparent text-current p-2 z-50" />;\n`],
  ]),
];

const permitidosNosModulos: Permissao[] = [
  ...formasDeImportar("pdfjs-dist").map(([codigo]): Permissao => [LEITOR_DE_PDF, codigo]),
  [LEITOR_DE_PDF, importar("pdfjs-dist/legacy/build/pdf.mjs")],
  ...formasDeImportar("hash-wasm").map(([codigo]): Permissao => [WORKER_DE_HASH, codigo]),
  ...formasDeImportar("nodemailer").map(([codigo]): Permissao => [EMAIL_SMTP, codigo]),
  [INFRA, importar("./cloud/email-smtp")],
  [COMPONENTE, `export const x = () => import("@/components/lib/leitor-de-pdf");\n`],
];

const SEM_ESCOPO = "`semEscopo` traz o que a pessoa não pode ver";
const FORMAS_DE_LER_SEM_ESCOPO = [
  `export const x = (r) => r.documentos.semEscopo.pastas("1");\n`,
  `export const x = (r) => r?.documentos?.semEscopo;\n`,
  `export const x = (r) => r.documentos["semEscopo"];\n`,
  `export const x = ({ semEscopo }) => semEscopo.pastas("1");\n`,
  `export const x = ({ documentos: { semEscopo: tudo } }) => tudo;\n`,
];
/** O que serviu para montar o escopo só sai por `mudarDocumentos`, que não é para consultas. */
const FORMAS_DE_LER_O_QUE_MONTA_O_ESCOPO = [
  `import { mudarDocumentos } from "./acessar-documentos";\nexport const x = mudarDocumentos;\n`,
  `import { mudarDocumentos as ler } from "./acessar-documentos";\nexport const x = ler;\n`,
  `export const x = (acessado) => acessado.dadosDaVisibilidade;\n`,
];
const CONSULTAS = ["listar-documentos", "abrir-documento", "obter-historico", "emitir-download", "exemplo"].map(
  (nome) => `src/core/use-cases/${nome}.ts`,
);
const QUE_DECIDEM = ["acessar-documentos", "confirmar-envio", "gerenciar-disciplinas"].map(
  (nome) => `src/core/use-cases/${nome}.ts`,
);

const caso = (arquivo: string, codigo: string) => `${arquivo}: ${codigo.trim().split("\n")[0]}`;

describe("fronteiras do ESLint (C02)", () => {
  it.each(violacoes.map((violacao) => [caso(violacao[0], violacao[1]), violacao] as const))(
    "recusa %s",
    async (_, [arquivo, codigo, regra, mensagem]) => {
      expect(await errosDe(arquivo, codigo)).toContainEqual({ regra, mensagem: expect.stringContaining(mensagem) });
    },
  );

  it.each(permitidos.map((permitido) => [caso(...permitido), permitido] as const))(
    "permite %s",
    async (_, [arquivo, codigo]) => {
      const regrasDeFronteira = [IMPORTACAO, SINTAXE, GLOBAL];
      const erros = await errosDe(arquivo, codigo);
      expect(erros.filter(({ regra }) => regrasDeFronteira.includes(regra ?? ""))).toEqual([]);
    },
  );
});

describe("bibliotecas isoladas (C80 da F02; nodemailer na F05)", () => {
  const nomeado = (casos: Violacao[]) => casos.map((violacao) => [caso(violacao[0], violacao[1]), violacao] as const);

  it.each(nomeado(bibliotecasIsoladas))("fora do seu módulo, recusa %s", async (_, [arquivo, codigo, regra, mensagem]) => {
    expect(await errosDe(arquivo, codigo)).toContainEqual({ regra, mensagem: expect.stringContaining(mensagem) });
  });

  it.each(nomeado(demaisRestricoesDosModulos))(
    "o módulo segue as outras restrições da camada: recusa %s",
    async (_, [arquivo, codigo, regra, mensagem]) => {
      expect(await errosDe(arquivo, codigo)).toContainEqual({ regra, mensagem: expect.stringContaining(mensagem) });
    },
  );

  it.each(permitidosNosModulos.map((permitido) => [caso(...permitido), permitido] as const))(
    "permite %s",
    async (_, [arquivo, codigo]) => {
      const erros = await errosDe(arquivo, codigo);
      expect(erros.filter(({ regra }) => [IMPORTACAO, SINTAXE].includes(regra ?? ""))).toEqual([]);
    },
  );
});

describe("leituras sem escopo nos casos de uso (F02)", () => {
  const casos = (arquivos: string[], codigos: string[]) =>
    arquivos.flatMap((arquivo) => codigos.map((codigo) => [caso(arquivo, codigo), arquivo, codigo] as const));

  it.each(casos(CONSULTAS, FORMAS_DE_LER_SEM_ESCOPO))("recusa %s", async (_, arquivo, codigo) => {
    expect(await errosDe(arquivo, codigo)).toContainEqual({ regra: SINTAXE, mensagem: expect.stringContaining(SEM_ESCOPO) });
  });

  it.each(casos(CONSULTAS, FORMAS_DE_LER_O_QUE_MONTA_O_ESCOPO))("recusa %s", async (_, arquivo, codigo) => {
    const mensagem = expect.stringMatching(/`(mudarDocumentos|dadosDaVisibilidade)` traz o que a pessoa não pode ver/);
    expect(await errosDe(arquivo, codigo)).toContainEqual({ regra: SINTAXE, mensagem });
  });

  it.each(casos(QUE_DECIDEM, [...FORMAS_DE_LER_SEM_ESCOPO, ...FORMAS_DE_LER_O_QUE_MONTA_O_ESCOPO]))("permite %s", async (_, arquivo, codigo) => {
    expect((await errosDe(arquivo, codigo)).filter(({ regra }) => regra === SINTAXE)).toEqual([]);
  });

  it.each([...CONSULTAS, ...QUE_DECIDEM])("%s segue as outras restrições do núcleo", async (arquivo) => {
    for (const [codigo, regra, mensagem] of [
      [importar("@/infra/container"), IMPORTACAO, NUCLEO_PURO],
      [`export const x = () => import("@/infra/config");\n`, SINTAXE, NUCLEO_PURO],
      [`export const x = process.env.APP_RUNTIME;\n`, GLOBAL, NUCLEO_SEM_AMBIENTE],
    ]) {
      expect(await errosDe(arquivo, codigo)).toContainEqual({ regra, mensagem: expect.stringContaining(mensagem) });
    }
  });
});
