"use client";

import { Button } from "@/components/ui/button";

export default function FalhaAoAbrir({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto grid w-full max-w-160 gap-4 px-4 py-12 md:px-6">
      <h1 className="text-lg font-semibold">Não foi possível abrir esta página</h1>
      <p>Pode ser uma falha passageira. Tente de novo em instantes.</p>
      <Button onClick={() => retry()} className="justify-self-start">
        Tentar de novo
      </Button>
    </main>
  );
}
