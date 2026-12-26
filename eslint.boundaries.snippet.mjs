/**
 * Sensor Determinístico de Clean Architecture
 * Incorpore estes blocos no array principal do seu `eslint.config.mjs`.
 * Sempre que um agente tentar acoplar o core à infra/Next.js, o ESLint bloqueia.
 */
export const cleanArchitectureBoundaries = [
  {
    files: ["src/core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "next",
                "next/*",
                "react",
                "react/*",
                "@supabase/*",
                "@prisma/*",
                "drizzle-orm",
                "drizzle-orm/*",
                "@/infra/*",
                "@/app/*",
                "@/components/*",
                "**/infra/**",
                "**/app/**",
                "**/components/**"
              ],
              message:
                "Violação de Clean Architecture: src/core/ deve ser TypeScript puro. Crie uma interface em src/core/ports/ e injete o adapter via src/infra/."
            }
          ]
        }
      ]
    }
  },
  {
    files: ["src/components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@supabase/*",
                "@prisma/*",
                "drizzle-orm",
                "drizzle-orm/*",
                "@/infra/*",
                "**/infra/**"
              ],
              message:
                "Violação de Fronteira: componentes de UI não podem importar infraestrutura ou SDKs de banco/storage. Chame Server Actions ou API Routes."
            }
          ]
        }
      ]
    }
  }
];
