"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Campo, CampoDeSelecao, Formulario } from "@/components/domain/Formulario";
import { InspectorPanel } from "@/components/domain/InspectorPanel";
import { Button } from "@/components/ui/button";
import { NativeSelectOption } from "@/components/ui/native-select";
import { cadastrarDisciplinas } from "../actions";
import { localizarErro, nomeNaLinha, type LinhaDaTela } from "../linhas";

interface Sugestao {
  readonly codigo: string;
  readonly nome: string;
}

export interface OpcoesDoCadastro {
  readonly projetoId: string;
  readonly equipes: readonly { readonly id: string; readonly nome: string }[];
  readonly sugestoes: readonly Sugestao[];
  /** Linhas por envio. */
  readonly limite: number;
}

interface Linha extends LinhaDaTela {
  readonly codigo: string;
  readonly nome: string;
  readonly equipeId: string;
}

const linhaVazia = (chave: number): Linha => ({ chave, codigo: "", nome: "", equipeId: "" });
const campoDaLinha = ({ chave }: Linha, campo: string) => nomeNaLinha("disciplinas", chave, campo);

export function PainelDeCadastro({
  projetoId,
  equipes,
  sugestoes,
  limite,
  aoFechar,
}: OpcoesDoCadastro & { aoFechar: () => void }) {
  const router = useRouter();
  const adicionar = useRef<HTMLButtonElement>(null);
  const proximaChave = useRef(1);
  const [linhas, setLinhas] = useState<readonly Linha[]>([linhaVazia(0)]);
  const [emFoco, setEmFoco] = useState<number | null>(null);
  const cheio = linhas.length >= limite;

  const mudar = (chave: number, mudanca: Partial<Linha>) =>
    setLinhas((atuais) => atuais.map((linha) => (linha.chave === chave ? { ...linha, ...mudanca } : linha)));

  function acrescentar() {
    const nova = linhaVazia(proximaChave.current++);
    setLinhas([...linhas, nova]);
    setEmFoco(nova.chave);
  }

  function usarSugestao({ codigo, nome }: Sugestao) {
    const vazia = linhas.find((linha) => linha.codigo.trim() === "" && linha.nome.trim() === "");
    if (vazia) return mudar(vazia.chave, { codigo, nome });
    setLinhas([...linhas, { ...linhaVazia(proximaChave.current++), codigo, nome }]);
  }

  return (
    <InspectorPanel titulo="Cadastrar disciplinas" aoFechar={aoFechar}>
      {sugestoes.length > 0 && (
        <div role="group" aria-label="Sugestões" className="grid gap-2">
          <p className="text-xs text-muted-foreground">Sugestões: escolha para preencher uma linha.</p>
          <div className="flex flex-wrap gap-1.5">
            {sugestoes.map((sugestao) => (
              <Button
                key={sugestao.codigo}
                variant="outline"
                focusableWhenDisabled
                disabled={cheio || linhas.some(({ codigo }) => codigo === sugestao.codigo)}
                onClick={() => usarSugestao(sugestao)}
                className="h-11 data-disabled:opacity-50 md:h-8 md:px-3"
              >
                {sugestao.nome}
              </Button>
            ))}
          </div>
        </div>
      )}
      <Formulario
        rotulo={linhas.length === 1 ? "Cadastrar disciplina" : `Cadastrar ${linhas.length} disciplinas`}
        enviar={async () => {
          const disciplinas = linhas.map(({ codigo, nome, equipeId }) => ({ codigo, nome, equipeId }));
          return localizarErro(await cadastrarDisciplinas({ projetoId, disciplinas }), { disciplinas: linhas });
        }}
        aoConcluir={() => {
          toast.success(linhas.length === 1 ? "Disciplina cadastrada" : `${linhas.length} disciplinas cadastradas`);
          router.refresh();
          aoFechar();
        }}
      >
        {linhas.map((linha, indice) => (
          <fieldset key={linha.chave} className="grid gap-3 rounded-lg border p-3">
            <legend className="px-1 text-xs font-semibold text-muted-foreground">Linha {indice + 1}</legend>
            <div className="grid grid-cols-[6rem_1fr] items-start gap-2">
              <Campo
                nome={campoDaLinha(linha, "codigo")}
                rotulo="Código"
                autoComplete="off"
                autoFocus={linha.chave === emFoco}
                maxLength={6}
                value={linha.codigo}
                onChange={({ target }) => mudar(linha.chave, { codigo: target.value })}
              />
              <Campo
                nome={campoDaLinha(linha, "nome")}
                rotulo="Nome"
                autoComplete="off"
                value={linha.nome}
                onChange={({ target }) => mudar(linha.chave, { nome: target.value })}
              />
            </div>
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <CampoDeSelecao
                nome={campoDaLinha(linha, "equipeId")}
                rotulo="Equipe (opcional)"
                value={linha.equipeId}
                onChange={({ target }) => mudar(linha.chave, { equipeId: target.value })}
              >
                <NativeSelectOption value="">Sem equipe</NativeSelectOption>
                {equipes.map(({ id, nome }) => (
                  <NativeSelectOption key={id} value={id}>
                    {nome}
                  </NativeSelectOption>
                ))}
              </CampoDeSelecao>
              {linhas.length > 1 && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remover a linha ${indice + 1}`}
                  onClick={() => {
                    setLinhas(linhas.filter(({ chave }) => chave !== linha.chave));
                    // O botão some junto com a linha, e o foco se perderia com ele.
                    adicionar.current?.focus();
                  }}
                  className="size-11 md:size-10"
                >
                  <Trash2 />
                </Button>
              )}
            </div>
          </fieldset>
        ))}
        <p className="text-xs text-muted-foreground">
          Código de 2 a 6 letras maiúsculas ou números. Todas entram com as fases marcadas, menos Legal; ajuste em
          Pastas.
        </p>
        <Button
          ref={adicionar}
          variant="outline"
          disabled={cheio}
          focusableWhenDisabled
          onClick={acrescentar}
          className="h-11 data-disabled:opacity-50 md:h-10 md:justify-self-start"
        >
          Adicionar linha
        </Button>
        {cheio && <p className="text-xs text-muted-foreground">Limite de {limite} disciplinas por vez.</p>}
      </Formulario>
    </InspectorPanel>
  );
}
