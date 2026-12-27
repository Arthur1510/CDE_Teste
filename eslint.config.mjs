import { builtinModules } from "node:module";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/**
 * Fronteiras da seção 8 de docs/ARCHITECTURE.md, provadas em tests/estatico/fronteiras.test.ts.
 *
 * No flat config, um bloco posterior que configura a mesma regra substitui o anterior, sem somar.
 * Por isso cada camada tem um único bloco, com todas as suas restrições.
 */
const arquivosDe = (pasta) => `src/${pasta}/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}`;

const importaCamada = (caminho) => `^(@|\\.{1,2})/(.*/)?${caminho}(/|$)`;
const importaPacote = (...nomes) => `^(${nomes.join("|")})(/|$)`;

const modulosDoNode = [...new Set(builtinModules.map((nome) => nome.split("/")[0]))].filter(
  (nome) => !nome.startsWith("_") && !nome.startsWith("node:"),
);

const SDKS_DE_INFRA = importaPacote(
  "@supabase",
  "@prisma",
  "drizzle-orm",
  "postgres",
  "@electric-sql",
  "@aws-sdk",
  "resend",
);

/** `no-restricted-imports` não enxerga `import()` nem `typeof import()`; estes seletores cobrem os dois. */
const importacaoDinamica = ({ regex, message, allowTypeImports }) => {
  const caminho = `Literal[value=/${regex.replaceAll("/", "\\u002F")}/i]`;
  return [
    { selector: `ImportExpression > ${caminho}`, message },
    ...(allowTypeImports ? [] : [{ selector: `TSImportType ${caminho}`, message }]),
  ];
};

const fronteira = ({ files, importacoes, sintaxe = [], regras = {} }) => ({
  files,
  rules: {
    "@typescript-eslint/no-restricted-imports": ["error", { patterns: importacoes }],
    "no-restricted-syntax": ["error", ...importacoes.flatMap(importacaoDinamica), ...sintaxe],
    ...regras,
  },
});

const ACESSO_AO_PAPEL =
  ":matches(Identifier[name=/^(papel|role)$/], MemberExpression[property.name=/^(papel|role)$/], MemberExpression[property.value=/^(papel|role)$/])";
const COM_INVOLUCRO = ":matches(ChainExpression, TSNonNullExpression, TSAsExpression)";

const comparacaoDePapel = [
  `BinaryExpression[operator=/^[!=]==?$/] > ${ACESSO_AO_PAPEL}`,
  `BinaryExpression[operator=/^[!=]==?$/] > ${COM_INVOLUCRO} > ${ACESSO_AO_PAPEL}`,
  `SwitchStatement > ${ACESSO_AO_PAPEL}.discriminant`,
  `SwitchStatement > ${COM_INVOLUCRO}.discriminant > ${ACESSO_AO_PAPEL}`,
  `CallExpression[callee.property.name=/^(includes|has)$/] > ${ACESSO_AO_PAPEL}.arguments`,
].map((selector) => ({
  selector,
  message:
    "Permissão não se decide na interface: use `allowedActions`, calculado no servidor por src/core/domain/policies.ts.",
}));

const CORES_DO_TAILWIND =
  "slate|gray|zinc|neutral|stone|mauve|olive|mist|taupe|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const UTILITARIOS_DE_COR =
  "bg|text|decoration|border(-[a-z]{1,2})?|divide|outline|ring|ring-offset|inset-ring|shadow|inset-shadow|drop-shadow|text-shadow|fill|stroke|caret|accent|placeholder|from|via|to";
const CLASSE_DA_PALETA = [
  `[a-z]-(${CORES_DO_TAILWIND})-(50|[1-9]00|950)(?![\\w-])`,
  `(^|[^\\w-])(${UTILITARIOS_DE_COR})-(black|white)(?![\\w-])`,
].join("|");

const corDaPaleta = [
  `Literal[value=/${CLASSE_DA_PALETA}/]`,
  `TemplateElement[value.raw=/${CLASSE_DA_PALETA}/]`,
].map((selector) => ({
  selector,
  message:
    "Cor da paleta padrão do Tailwind: use os tokens de src/app/globals.css (docs/design-system.md, seção 2).",
}));

const fronteiras = [
  fronteira({
    files: [arquivosDe("core")],
    importacoes: [
      {
        regex: `${importaPacote("next", "react", "react-dom")}|${SDKS_DE_INFRA}|${importaCamada("(infra|app|components)")}`,
        message:
          "Violação de Clean Architecture: src/core/ deve ser TypeScript puro. Crie uma interface em src/core/ports/ e injete o adapter via src/infra/.",
      },
      {
        regex: `^node:|${importaPacote(...modulosDoNode)}`,
        message: "src/core/ não usa módulos do Node: prefira APIs da Web (ex.: Web Crypto) ou uma porta.",
      },
    ],
    regras: {
      "no-restricted-globals": [
        "error",
        {
          globals: [
            {
              name: "process",
              message: "src/core/ não lê o ambiente: receba o valor por argumento, a partir de src/infra/config.ts.",
            },
          ],
          checkGlobalObject: true,
        },
      ],
    },
  }),
  fronteira({
    files: [arquivosDe("infra")],
    importacoes: [
      {
        regex: importaCamada("(app|components)"),
        message: "src/infra/ implementa as portas de src/core/ e não conhece a interface.",
      },
    ],
  }),
  fronteira({
    files: [arquivosDe("components")],
    importacoes: [
      {
        regex: `${SDKS_DE_INFRA}|${importaCamada("infra")}`,
        message:
          "Violação de Fronteira: componentes de UI não podem importar infraestrutura ou SDKs de banco/storage. Chame Server Actions ou API Routes.",
      },
      {
        regex: importaCamada("core/(use-cases|ports)"),
        message: "Componentes não executam casos de uso nem conhecem portas: receba dados e actions por props.",
      },
      {
        regex: importaCamada("core/domain"),
        allowTypeImports: true,
        message: "De src/core/domain/, componentes importam apenas tipos (`import type`).",
      },
    ],
    sintaxe: [...comparacaoDePapel, ...corDaPaleta],
  }),
  fronteira({
    files: [arquivosDe("app"), "src/*.{ts,tsx}"],
    importacoes: [
      {
        regex: importaCamada("infra(?!/container$)"),
        message: "Da infraestrutura, a aplicação só conhece `@/infra/container`.",
      },
    ],
    sintaxe: [...comparacaoDePapel, ...corDaPaleta],
  }),
];

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  ...fronteiras,
  globalIgnores([
    ".next/**",
    ".local/**",
    "out/**",
    "build/**",
    "coverage/**",
    "docs/**",
    "playwright-report/**",
    "test-results/**",
    "next-env.d.ts",
  ]),
]);
