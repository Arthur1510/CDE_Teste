"use client";

import { cn } from "cn";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { semInverterDirecao } from "../lib/texto-exibido";

async function copiar(codigo: string) {
  try {
    await navigator.clipboard.writeText(codigo);
    toast.success("Código copiado");
  } catch {
    toast.error("O navegador não permitiu copiar. Selecione o código e copie-o você mesmo.");
  }
}

/** Sem espaço, corta no início: é o final que distingue uma prancha da outra. */
export function CodigoDocumento({
  codigo,
  copiavel,
  compacto = false,
  className,
}: {
  codigo: string;
  copiavel?: boolean;
  compacto?: boolean;
  className?: string;
}) {
  const texto = (
    <span dir="rtl" title={semInverterDirecao(codigo)} className={cn("block min-w-0 truncate text-left font-mono text-xs", className)}>
      <bdi dir="ltr">{semInverterDirecao(codigo)}</bdi>
    </span>
  );
  if (!copiavel) return texto;
  return (
    <span className="flex min-w-0 items-center gap-1">
      {texto}
      <Button
        variant="ghost"
        size={compacto ? "icon-xs" : "icon-sm"}
        aria-label="Copiar código"
        onClick={() => void copiar(codigo)}
        className={cn("shrink-0 text-primary max-md:size-11", compacto && "max-md:[&_svg]:size-4")}
      >
        <Copy />
      </Button>
    </span>
  );
}
