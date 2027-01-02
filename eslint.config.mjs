import { builtinModules } from "node:module";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/**
 * Fronteiras da seção 8 de docs/ARCHITECTURE.md, provadas em tests/estatico/fronteiras.test.ts.
 *
 * No flat config, um bloco posterior que configura a mesma regra substitui o anterior, sem somar.
 * Por isso cada camada tem um único bloco, com todas as suas restrições, e o módulo que isola uma biblioteca tem outro,
 * que repete as da camada e libera só essa biblioteca.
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

/** Trocar uma destas bibliotecas deve ficar restrito ao seu módulo (F02, decisão 13; F05, decisão 5). */
const PDF_JS = { pacote: "pdfjs-dist", modulo: "src/components/lib/leitor-de-pdf.ts" };
const HASH_WASM = { pacote: "hash-wasm", modulo: "src/app/(sessao)/p/[projetoId]/enviar/worker-de-hash.ts" };
const NODEMAILER = { pacote: "nodemailer", modulo: "src/infra/cloud/email-smtp.ts" };
const BIBLIOTECAS_ISOLADAS = [PDF_JS, HASH_WASM, NODEMAILER];

const soNoSeuModulo = ({ pacote, modulo }) => ({
  regex: `(^|/)${pacote}(/|$)`,
  message: `\`${pacote}\` só entra em ${modulo}. Use o que esse módulo exporta.`,
});

const comoCaminhoExato = (caminho) => caminho.replace(/[[\]()]/g, "\\$&");

/** `no-restricted-imports` não enxerga `import()` nem `typeof import()`; estes seletores cobrem os dois. */
const importacaoDinamica = ({ regex, message, allowTypeImports }) => {
  const padrao = `/${regex.replaceAll("/", "\\u002F")}/i`;
  const caminho = `Literal[value=${padrao}]`;
  return [
    { selector: `ImportExpression > ${caminho}`, message },
    { selector: `ImportExpression > TemplateLiteral[quasis.0.value.raw=${padrao}]`, message },
    ...(allowTypeImports ? [] : [{ selector: `TSImportType ${caminho}`, message }]),
  ];
};

/**
 * `isola`: as bibliotecas cujo módulo fica nesta camada. `restringe`: uma parte da camada, `files` menos `ignores`, com
 * `sintaxe` a mais.
 */
const fronteira = ({ files, importacoes, sintaxe = [], regras = {}, isola = [], restringe = [] }) => {
  const bloco = (arquivos, proibidas, parte = {}) => {
    const todas = [...importacoes, ...proibidas.map(soNoSeuModulo)];
    return {
      files: arquivos,
      ...(parte.ignores && { ignores: parte.ignores }),
      rules: {
        "@typescript-eslint/no-restricted-imports": ["error", { patterns: todas }],
        "no-restricted-syntax": ["error", ...todas.flatMap(importacaoDinamica), ...sintaxe, ...(parte.sintaxe ?? [])],
        ...regras,
      },
    };
  };
  return [
    bloco(files, BIBLIOTECAS_ISOLADAS),
    ...isola.map((biblioteca) =>
      bloco(
        [comoCaminhoExato(biblioteca.modulo)],
        BIBLIOTECAS_ISOLADAS.filter((outra) => outra !== biblioteca),
      ),
    ),
    ...restringe.map((parte) => bloco(parte.files, BIBLIOTECAS_ISOLADAS, parte)),
  ];
};

/**
 * Usam o que a pessoa não vê só para decidir: RXX esperado, travas, espaço, ocupação de uma pasta, quem ganha ou perde
 * acesso, liberação repetida e o próprio escopo (ADR-004). Os demais casos de uso montam respostas e só leem documentos pelo escopo.
 */
const CASOS_DE_USO_SEM_ESCOPO = [
  "acessar-apontamentos",
  "acesso-a-pasta",
  "acessar-documentos",
  "acessar-pedido",
  "conferir-lote",
  "confirmar-envio",
  "consultar-armazenamento",
  "consultar-configuracoes",
  "contar-pedidos",
  "decidir-pedido",
  "definir-estrutura-pastas",
  "definir-padrao",
  "enviar-imagem-apontamento",
  "gerenciar-disciplinas",
  "iniciar-envio",
  "mover-documento",
  "notificar",
  "organizar-subpastas",
  "pedir-aprovacao",
  "preparar-decisao",
  "publicar-revisao",
  "retomar-revisao",
].map((nome) => `src/core/use-cases/${nome}.ts`);

// `mudarDocumentos` e `acessarParaPrever` entregam também o que serviu para montar o escopo, e isso a pessoa não pode ver inteiro.
const leituraSemEscopo = ["semEscopo", "mudarDocumentos", "acessarParaPrever", "dadosDaVisibilidade"].flatMap((nome) =>
  [`Identifier[name='${nome}']`, `Literal[value='${nome}']`].map((selector) => ({
    selector,
    message:
      `\`${nome}\` traz o que a pessoa não pode ver. Leia pelo escopo de \`acessarDocumentos\`; se for só para ` +
      "decidir, inclua o arquivo em CASOS_DE_USO_SEM_ESCOPO, no eslint.config.mjs.",
  })),
);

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
  ...fronteira({
    files: [arquivosDe("core")],
    restringe: [
      { files: [arquivosDe("core/use-cases")], ignores: CASOS_DE_USO_SEM_ESCOPO, sintaxe: leituraSemEscopo },
    ],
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
  ...fronteira({
    files: [arquivosDe("infra")],
    isola: [NODEMAILER],
    importacoes: [
      {
        regex: importaCamada("(app|components)"),
        message: "src/infra/ implementa as portas de src/core/ e não conhece a interface.",
      },
    ],
  }),
  ...fronteira({
    files: [arquivosDe("components")],
    isola: [PDF_JS],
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
  ...fronteira({
    files: [arquivosDe("app"), "src/*.{ts,tsx}"],
    isola: [HASH_WASM],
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
    // Cópias de outras branches, que os agentes abrem dentro da pasta.
    ".claude/worktrees/**",
    "out/**",
    "build/**",
    "coverage/**",
    "docs/**",
    "playwright-report/**",
    "test-results/**",
    "next-env.d.ts",
  ]),
]);
