import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Empacotado, o PGlite falha no `next start` ao ler o próprio WASM.
  serverExternalPackages: ["@electric-sql/pglite"],
  // As instruções para agentes ficam só no CLAUDE.md; sem isto, `next dev` reescreve o AGENTS.md.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // O endereço destas páginas é um segredo: quem o tem entra. Ele não pode seguir no `Referer`.
  headers: async () =>
    ["/convite/:token*", "/confirmar"].map((source) => ({
      source,
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
    })),
  // Do contrário, `next dev` escreveria no terminal esses endereços e os argumentos das actions, com a senha.
  logging: { serverFunctions: false, incomingRequests: { ignore: [/^\/convite\//, /^\/confirmar/] } },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
