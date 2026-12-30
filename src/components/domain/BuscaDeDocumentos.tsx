"use client";

import { cn } from "cn";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { confirmarSaida } from "../hooks/use-aviso-ao-sair";

export interface BuscaNaTela {
  readonly texto: string;
  /** Os outros parâmetros da URL que a busca preserva. Em branco, não vão. */
  readonly manter: Readonly<Record<string, string>>;
}

export function BuscaDeDocumentos({
  projetoId,
  busca,
  className,
}: {
  projetoId: string;
  /** Só na tela Documentos: nas outras, a busca começa vazia e em todo o projeto. */
  busca?: BuscaNaTela;
  className?: string;
}) {
  const router = useRouter();
  const daTela = busca?.texto ?? "";
  const [visto, setVisto] = useState(daTela);
  const [texto, setTexto] = useState(daTela);
  // Voltar no histórico ou limpar a busca muda a tela sem passar pelo campo.
  if (daTela !== visto) {
    setVisto(daTela);
    setTexto(daTela);
  }

  const endereco = `/p/${projetoId}/documentos`;
  const parametros = Object.entries(busca?.manter ?? {}).filter(([, valor]) => valor !== "");

  function buscar(evento: FormEvent) {
    evento.preventDefault();
    if (!confirmarSaida()) return;
    const procurado = texto.trim();
    const consulta = new URLSearchParams([...parametros, ...(procurado ? [["q", procurado]] : [])]);
    router.push(consulta.size > 0 ? `${endereco}?${consulta}` : endereco);
  }

  return (
    <form role="search" action={endereco} onSubmit={buscar} className={cn("relative min-w-0", className)}>
      {parametros.map(([nome, valor]) => (
        <input key={nome} type="hidden" name={nome} value={valor} />
      ))}
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        name="q"
        aria-label="Buscar documentos"
        placeholder="Buscar código ou título"
        enterKeyHint="search"
        autoComplete="off"
        maxLength={200}
        value={texto}
        onChange={({ target }) => setTexto(target.value)}
        className="pl-9 max-md:h-11"
      />
    </form>
  );
}
