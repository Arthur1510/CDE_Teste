import { expect, test } from "@playwright/test";

const PORTA = process.env.E2E_FILES_PORT ?? String(Number(process.env.E2E_PORT ?? "3100") + 1);

test("o servidor de arquivos sobe junto com a aplicação e só atende endereço assinado (C35)", async ({ request }) => {
  const url = `http://127.0.0.1:${PORTA}/pendentes/qualquer`;
  expect((await request.get(url)).status()).toBe(403);
  expect((await request.put(url, { data: "prancha" })).status()).toBe(403);
});
