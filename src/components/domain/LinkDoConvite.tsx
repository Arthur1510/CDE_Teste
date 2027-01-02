"use client";

import { cn } from "cn";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFocoEmprestado } from "../hooks/use-foco-emprestado";

export interface ConviteEntregue {
  readonly email: string;
  /** Nulo se a pessoa já tinha conta com e-mail confirmado e entrou no projeto na hora. */
  readonly link: string | null;
  readonly validadeEmDias: number;
  /** Nulo se não havia e-mail a enviar. */
  readonly emailEnviado: boolean | null;
}

function dizerDoLink({ email, validadeEmDias, emailEnviado }: ConviteEntregue) {
  const validade = `vale por ${validadeEmDias === 1 ? "1 dia" : `${validadeEmDias} dias`}`;
  const seOPerder = "Se o perder, gere outro em Membros.";
  if (emailEnviado) {
    return {
      titulo: `E-mail enviado a ${email}`,
      texto: `Ele leva o link abaixo, que aparece só agora e ${validade}. Se a pessoa não o receber, copie o link e envie você mesmo. ${seOPerder}`,
    };
  }
  return {
    titulo: emailEnviado === null ? `Envie este link a ${email}` : `O e-mail não foi enviado. Copie este link e envie a ${email}`,
    texto: `Ele aparece só agora e ${validade}. ${seOPerder}`,
  };
}

function dizerDaEntrada({ email, emailEnviado }: ConviteEntregue) {
  const doAviso = {
    true: "Enviamos um e-mail para avisar. ",
    false: "O e-mail de aviso não foi enviado: avise a pessoa. ",
    null: "",
  }[`${emailEnviado}`];
  return { titulo: `${email} já tem conta e entrou no projeto`, texto: `${doAviso}Não é preciso enviar um link.` };
}

/** Quem tem o link entra no projeto: ele vive só aqui, na memória da tela, e some quando ela fecha. */
export function ResultadoDoConvite(entregue: ConviteEntregue) {
  const id = useId();
  const aviso = useFocoEmprestado<HTMLDivElement>();
  const { link, emailEnviado } = entregue;
  const { titulo, texto } = link ? dizerDoLink(entregue) : dizerDaEntrada(entregue);
  const falhou = emailEnviado === false;

  return (
    <div
      ref={aviso}
      tabIndex={-1}
      role="group"
      aria-labelledby={`${id}-titulo`}
      aria-describedby={`${id}-texto`}
      className="grid grid-cols-1 gap-3 outline-none"
    >
      <div className={cn("grid gap-1 rounded-lg px-3 py-2", falhou ? "bg-status-wip-bg text-status-wip-fg" : "bg-selected")}>
        <p id={`${id}-titulo`} className="font-semibold wrap-anywhere">
          {titulo}
        </p>
        <p id={`${id}-texto`} className={cn("text-xs", !falhou && "text-muted-foreground")}>
          {texto}
        </p>
      </div>
      {link && <CopiarLink link={link} />}
    </div>
  );
}

function CopiarLink({ link }: { link: string }) {
  const id = useId();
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
    <>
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
    </>
  );
}
