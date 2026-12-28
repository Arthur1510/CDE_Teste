"use client";

import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFocoEmprestado } from "../hooks/use-foco-emprestado";

export interface LinkCriado {
  readonly email: string;
  readonly link: string;
  readonly validadeEmDias: number;
}

/** Quem tem o link entra no projeto: ele vive só aqui, na memória da tela, e some quando ela fecha. */
export function LinkDoConvite({ email, link, validadeEmDias }: LinkCriado) {
  const id = useId();
  const aviso = useFocoEmprestado<HTMLDivElement>();
  const campo = useRef<HTMLInputElement>(null);
  const [falhou, setFalhou] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link);
      setFalhou(false);
      toast.success("Link copiado");
    } catch {
      campo.current?.select();
      setFalhou(true);
    }
  }

  return (
    <div ref={aviso} tabIndex={-1} role="group" aria-labelledby={`${id}-titulo`} className="grid grid-cols-1 gap-3 outline-none">
      <div className="grid gap-1 rounded-lg bg-selected px-3 py-2">
        <p id={`${id}-titulo`} className="font-semibold wrap-anywhere">
          Envie este link a {email}
        </p>
        <p className="text-xs text-muted-foreground">
          Ele aparece só agora e vale por {validadeEmDias === 1 ? "1 dia" : `${validadeEmDias} dias`}. Se o perder, gere
          outro em Membros.
        </p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={id}>Link do convite</Label>
        <Input ref={campo} id={id} readOnly value={link} className="h-11 font-mono md:h-10" />
        {falhou && (
          <p role="alert" className="text-xs text-destructive">
            O navegador não permitiu copiar. O link está selecionado: copie-o você mesmo.
          </p>
        )}
      </div>
      <Button onClick={copiar} className="h-11 md:h-10 md:justify-self-start">
        Copiar link
      </Button>
    </div>
  );
}
