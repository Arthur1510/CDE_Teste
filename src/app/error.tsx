"use client";

import { Button } from "@/components/ui/button";

export default function FalhaAoAbrir({ retry }: { retry: () => void }) {
  return (
    <main className="grid max-w-100 gap-4 p-4">
      <h1 className="text-lg font-semibold">Não foi possível abrir esta página</h1>
      <p>Pode ser uma falha passageira. Tente de novo em instantes.</p>
      <Button onClick={() => retry()} className="justify-self-start">
        Tentar de novo
      </Button>
    </main>
  );
}
