"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { focoDeReserva, podeReceberDeVolta } from "../hooks/use-foco-emprestado";
import { Falha } from "./ActionBar";

/**
 * Só para publicar e decidir em lote. Monte-o para abrir. Fica à vista, com o botão ocupado, até a resposta e o que
 * `aoResponder` fizer com ela: a recusa do servidor aparece no painel, ao lado do que a pessoa escreveu. Aqui fica só a
 * falha de conexão, que se resolve tentando de novo.
 */
export function ConfirmacaoEmDialogo<T>({
  titulo,
  children,
  rotulo,
  destrutiva,
  confirmar,
  aoResponder,
  aoFechar,
}: {
  titulo: string;
  /** O que acontece depois. */
  children: ReactNode;
  rotulo: string;
  destrutiva?: boolean;
  confirmar: () => Promise<ResultadoDaAction<T>>;
  aoResponder: (resultado: ResultadoDaAction<T>) => void;
  aoFechar: () => void;
}) {
  const [anterior] = useState(() => document.activeElement);
  const [ocupada, iniciar] = useTransition();
  const [semResposta, setSemResposta] = useState(false);

  // Quem o abriu pode ter saído da tela com a decisão.
  useEffect(
    () => () => {
      if (document.activeElement === document.body) focoDeReserva()?.focus();
    },
    [],
  );

  const enviar = () => {
    setSemResposta(false);
    iniciar(async () => {
      const resultado = await confirmar().catch(() => null);
      iniciar(() => (resultado ? aoResponder(resultado) : setSemResposta(true)));
    });
  };

  return (
    <AlertDialog open onOpenChange={(aberto) => !aberto && !ocupada && aoFechar()}>
      <AlertDialogContent
        finalFocus={() => podeReceberDeVolta(anterior) && anterior}
        className="max-h-[calc(100dvh-2rem)] gap-0 overflow-auto p-0 shadow-lg data-[size=default]:max-w-[calc(100%-2rem)] data-[size=default]:sm:max-w-110"
      >
        <AlertDialogHeader className="flex flex-col items-stretch gap-3 p-5 text-left">
          <AlertDialogTitle className="text-lg font-bold wrap-anywhere">{titulo}</AlertDialogTitle>
          {semResposta && <Falha mensagem="Não foi possível concluir. Confira a sua conexão e tente de novo." />}
          <AlertDialogDescription render={<div />} className="grid gap-3 text-left text-sm text-pretty text-foreground">
            {children}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="m-0 rounded-none border-divider bg-card px-5 py-4">
          <Button
            variant="outline"
            disabled={ocupada}
            focusableWhenDisabled
            onClick={aoFechar}
            className="h-11 data-disabled:opacity-50 md:h-10"
          >
            Voltar
          </Button>
          <Button
            variant={destrutiva ? "destructive" : "default"}
            disabled={ocupada}
            focusableWhenDisabled
            onClick={enviar}
            className="h-11 data-disabled:opacity-50 md:h-10"
          >
            {rotulo}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
