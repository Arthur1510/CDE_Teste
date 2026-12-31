"use client";

import { cn } from "cn";
import { createContext, use, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { Cartao } from "./Cartao";

interface ErroExibido {
  readonly mensagem: string;
  /** Só quando há no formulário um campo com este nome; senão, o erro é do formulário todo. */
  readonly campo?: string;
}

const FALHA_IMPREVISTA: ErroExibido = {
  mensagem: "Não foi possível concluir. Confira a sua conexão e tente de novo.",
};

const ContextoDoErro = createContext<ErroExibido | null>(null);

export type Valores = Record<string, string>;

/**
 * Envia os campos à action e mostra o erro junto do campo ou acima deles. Na falha, tudo o que foi digitado
 * permanece; no sucesso, as senhas saem da tela. O botão fica ocupado até `aoConcluir` terminar, inclusive a navegação que ela iniciar.
 */
export function Formulario<T>({
  enviar,
  aoConcluir,
  rotulo,
  destrutivo,
  secundario,
  acaoSempreVisivel,
  aoDesistir,
  children,
}: {
  enviar: (valores: Valores) => Promise<ResultadoDaAction<T>>;
  aoConcluir: (dados: T) => void;
  rotulo: string;
  destrutivo?: boolean;
  /** Quando a ação principal da tela é outra. */
  secundario?: boolean;
  /** Em formulários longos, dentro de `ColunaCentral`: o botão acompanha a rolagem. */
  acaoSempreVisivel?: boolean;
  /** Acrescenta "Voltar" ao lado do botão de enviar. */
  aoDesistir?: () => void;
  children?: ReactNode;
}) {
  const formulario = useRef<HTMLFormElement>(null);
  const aviso = useRef<HTMLParagraphElement>(null);
  const [erro, setErro] = useState<ErroExibido | null>(null);
  const [pendente, iniciar] = useTransition();

  const campoDe = (nome: string) => {
    const campo = formulario.current?.elements.namedItem(nome);
    return campo instanceof HTMLElement ? campo : null;
  };

  function submeter(dados: FormData) {
    iniciar(async () => {
      const valores = Object.fromEntries([...dados].map(([nome, valor]) => [nome, String(valor)]));
      const resultado = await enviar(valores).catch(() => null);
      iniciar(() => {
        if (resultado?.ok) {
          setErro(null);
          for (const senha of formulario.current?.querySelectorAll<HTMLInputElement>("input[type=password]") ?? []) {
            senha.value = "";
          }
          return aoConcluir(resultado.dados);
        }
        if (!resultado) return setErro(FALHA_IMPREVISTA);
        const { mensagem, campo } = resultado.erro;
        setErro({ mensagem, campo: campo && campoDe(campo) ? campo : undefined });
      });
    });
  }

  useEffect(() => {
    if (erro) (erro.campo ? campoDe(erro.campo) : aviso.current)?.focus();
  }, [erro]);

  return (
    <form
      ref={formulario}
      action={submeter}
      // O React limpa o formulário depois de toda action, mesmo a que devolveu um erro.
      onReset={(evento) => evento.preventDefault()}
      noValidate
      className="grid gap-4"
    >
      {erro && !erro.campo && (
        <p
          ref={aviso}
          role="alert"
          tabIndex={-1}
          className="rounded-lg bg-validation-error-bg px-3 py-2 text-validation-error-fg outline-none"
        >
          {erro.mensagem}
        </p>
      )}
      <ContextoDoErro value={erro}>{children}</ContextoDoErro>
      {/* 4 px para cada lado: a sombra dos cartões que passam por baixo também fica encoberta. */}
      <div className={cn(aoDesistir ? "flex flex-wrap gap-2 *:first:max-md:w-auto *:first:max-md:grow" : "grid", acaoSempreVisivel && "md:sticky md:-bottom-6 md:z-10 md:-mx-1 md:border-t md:px-1 md:bg-background md:py-3")}>
        <Button
          type="submit"
          variant={destrutivo ? "destructive" : secundario ? "outline" : "default"}
          disabled={pendente}
          focusableWhenDisabled
          className="h-11 w-full md:h-10 md:not-in-data-[slot=conta]:w-auto md:not-in-data-[slot=conta]:justify-self-start"
        >
          {rotulo}
        </Button>
        {aoDesistir && (
          <Button variant="outline" onClick={aoDesistir} className="h-11 md:h-10">
            Voltar
          </Button>
        )}
      </div>
    </form>
  );
}

/** A mensagem do erro deste campo e o que liga ela e a ajuda ao controle. */
function useAjudaDoCampo(nome: string, ajuda?: string, descritoPor?: string) {
  const id = useId();
  const erro = use(ContextoDoErro);
  const mensagem = erro?.campo === nome ? erro.mensagem : null;
  return {
    atributos: {
      id,
      "aria-invalid": mensagem ? true : undefined,
      "aria-describedby": [mensagem && `${id}-erro`, ajuda && `${id}-ajuda`, descritoPor].filter(Boolean).join(" ") || undefined,
    },
    textos: (
      <>
        {mensagem && (
          <p id={`${id}-erro`} role="alert" className="text-xs text-destructive">
            {mensagem}
          </p>
        )}
        {ajuda && (
          <p id={`${id}-ajuda`} className="text-xs text-muted-foreground">
            {ajuda}
          </p>
        )}
      </>
    ),
  };
}

interface PropriedadesDoCampo {
  readonly nome: string;
  readonly rotulo: string;
  readonly ajuda?: string;
}

export function Campo({
  nome,
  rotulo,
  ajuda,
  rotuloOculto,
  descritoPor,
  className,
  ...entrada
}: PropriedadesDoCampo & {
  /** Em listas com título de coluna: o rótulo fica só para leitores de tela. */
  rotuloOculto?: boolean;
  /** O `id` de um texto fora do campo, como o motivo que ele divide com um botão. */
  descritoPor?: string;
} & Omit<React.ComponentProps<typeof Input>, "id" | "name">) {
  const { atributos, textos } = useAjudaDoCampo(nome, ajuda, descritoPor);
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={atributos.id} className={rotuloOculto ? "sr-only" : undefined}>
        {rotulo}
      </Label>
      <Input name={nome} className={cn("h-11 read-only:bg-background md:h-10", className)} {...atributos} {...entrada} />
      {textos}
    </div>
  );
}

/** Várias linhas. Enter quebra a linha, e não envia. */
export function CampoDeTexto({
  nome,
  rotulo,
  ajuda,
  ...entrada
}: PropriedadesDoCampo & Omit<React.ComponentProps<typeof Textarea>, "id" | "name">) {
  const { atributos, textos } = useAjudaDoCampo(nome, ajuda);
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={atributos.id}>{rotulo}</Label>
      <Textarea name={nome} {...atributos} {...entrada} />
      {textos}
    </div>
  );
}

export function CampoDeSelecao({
  nome,
  rotulo,
  ajuda,
  ...selecao
}: PropriedadesDoCampo & Omit<React.ComponentProps<typeof NativeSelect>, "id" | "name" | "className">) {
  const { atributos, textos } = useAjudaDoCampo(nome, ajuda);
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={atributos.id}>{rotulo}</Label>
      <NativeSelect
        name={nome}
        className="w-full max-md:[&_select]:h-11 max-md:[&_select]:text-base"
        {...atributos}
        {...selecao}
      />
      {textos}
    </div>
  );
}

/** Vários controles sob um só nome, que recebe o foco e a mensagem de erro no lugar deles. */
export function GrupoDeCampos({
  nome,
  rotulo,
  ajuda,
  emCartao,
  children,
}: PropriedadesDoCampo & {
  /** O grupo é uma parte inteira da tela, com cartão e título próprios. */
  emCartao?: boolean;
  children: ReactNode;
}) {
  const { atributos, textos } = useAjudaDoCampo(nome, ajuda);
  const grupo = (
    <fieldset
      name={nome}
      tabIndex={-1}
      className="grid min-w-0 grid-cols-1 gap-1.5 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring"
      {...atributos}
    >
      <legend className={emCartao ? "mb-3 text-base leading-6 font-bold" : "mb-1.5 leading-none font-semibold"}>
        {rotulo}
      </legend>
      {children}
      {textos}
    </fieldset>
  );
  return emCartao ? <Cartao>{grupo}</Cartao> : grupo;
}
