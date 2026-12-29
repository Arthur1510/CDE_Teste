"use client";

import { Cartao } from "@/components/domain/Cartao";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { Button } from "@/components/ui/button";

export default function FalhaAoAbrir({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-160 px-4 py-12">
      <Cartao className="grid gap-4">
        <TituloDaPagina>Não foi possível abrir esta página</TituloDaPagina>
        <p>Pode ser uma falha passageira. Tente de novo em instantes.</p>
        <Button onClick={() => retry()} className="h-11 justify-self-start md:h-10">
          Tentar de novo
        </Button>
      </Cartao>
    </main>
  );
}
