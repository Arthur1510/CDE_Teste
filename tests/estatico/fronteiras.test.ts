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

const NUCLEO = "src/core/use-cases/exemplo.ts";
const INFRA = "src/infra/db/exemplo.ts";
const COMPONENTE = "src/components/domain/Exemplo.tsx";
const APP = "src/app/exemplo/page.tsx";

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
