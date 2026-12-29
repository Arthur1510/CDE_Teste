"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { Campo, CampoDeSelecao, GrupoDeCampos } from "@/components/domain/Formulario";
import { Button } from "@/components/ui/button";
import { NativeSelectOption } from "@/components/ui/native-select";
import { OPCOES_DE_FASE } from "@/core/domain/fase";
import {
  DIGITOS_DA_FOLHA,
  LIMITE_DE_CAMPOS_EXTRAS,
  NOMES_DOS_CAMPOS,
  SEPARADORES,
} from "@/core/domain/padrao-nomenclatura";
import { nomeNaLinha } from "../linhas";
import { novaChave, usaTipo, type CampoNaTela, type Rascunho, type TipoNaTela } from "./rascunho";

const NOMES_DOS_SEPARADORES = { "-": "Hífen (-)", _: "Sublinhado (_)" } as const;

/** Recebe o rascunho atual: partir do que foi desenhado desfaria o `id` que um salvamento acabou de trazer. */
type AoMudar<T, Mudanca = T> = (mudar: (atual: T) => Mudanca) => void;

export function CamposDoPadrao({
  rascunho,
  aoMudar: mudarRascunho,
}: {
  rascunho: Rascunho;
  aoMudar: AoMudar<Rascunho, Partial<Rascunho>>;
}) {
  const aoMudar = (mudanca: Partial<Rascunho>) => mudarRascunho(() => mudanca);
  const { separador, fases, folha } = rascunho;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <OrdemDosCampos campos={rascunho.campos} aoMudar={(mudar) => mudarRascunho(({ campos }) => ({ campos: mudar(campos) }))} />

      <GrupoDeCampos emCartao nome="separador" rotulo="Separador">
        <div className="flex flex-wrap gap-x-6">
          {SEPARADORES.map((opcao) => (
            <label key={opcao} className="flex min-h-11 items-center gap-2 md:min-h-8">
              <input
                type="radio"
                name="opcao-de-separador"
                checked={separador === opcao}
                onChange={() => aoMudar({ separador: opcao })}
                className="size-4.5 shrink-0 accent-primary"
              />
              {NOMES_DOS_SEPARADORES[opcao]}
            </label>
          ))}
        </div>
      </GrupoDeCampos>

      <GrupoDeCampos emCartao nome="fases" rotulo="Código de cada fase" ajuda="De 1 a 6 letras maiúsculas ou números.">
        <div className="grid grid-cols-2 items-start gap-3 md:grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))]">
          {OPCOES_DE_FASE.map(({ valor, nome }) => (
            <Campo
              key={valor}
              nome={`fases.${valor}`}
              rotulo={nome}
              autoComplete="off"
              maxLength={6}
              value={fases[valor]}
              onChange={({ target }) => aoMudar({ fases: { ...fases, [valor]: target.value } })}
            />
          ))}
        </div>
      </GrupoDeCampos>

      <GrupoDeCampos emCartao nome="folha" rotulo="Folha">
        <div className="grid max-w-100 grid-cols-2 items-start gap-3">
          <Campo
            nome="folha.prefixo"
            rotulo="Letras antes do número"
            ajuda="Até 2, ou em branco."
            autoComplete="off"
            maxLength={2}
            value={folha.prefixo}
            onChange={({ target }) => aoMudar({ folha: { ...folha, prefixo: target.value } })}
          />
          <CampoDeSelecao
            nome="folha.digitos"
            rotulo="Quantidade de dígitos"
            value={folha.digitos}
            onChange={({ target }) => aoMudar({ folha: { ...folha, digitos: Number(target.value) } })}
          >
            {DIGITOS_DA_FOLHA.map((digitos) => (
              <NativeSelectOption key={digitos} value={digitos}>
                {digitos}
              </NativeSelectOption>
            ))}
          </CampoDeSelecao>
        </div>
      </GrupoDeCampos>

      {usaTipo(rascunho) && (
        <TiposDeDocumento tipos={rascunho.tipos} aoMudar={(tipos) => aoMudar({ tipos })} />
      )}
    </div>
  );
}

const AVISO_SEM_TIPO = "Sem o tipo, planta e corte não podem ter o mesmo número de folha na mesma disciplina.";

/** Podem sair do padrão e, ao contrário dos campos extras, entram uma só vez. */
const OPCIONAIS = [
  {
    tipo: "TIPO",
    adicionar: "Adicionar campo tipo",
    explicacao: `Opcional. ${AVISO_SEM_TIPO}`,
  },
  {
    tipo: "EMPRESA",
    adicionar: "Adicionar empresa",
    explicacao: "A contratante dos projetos. É a mesma em todos os arquivos.",
    rotuloDoCodigo: "Código da empresa",
    ajudaDoCodigo: "De 2 a 10 letras maiúsculas ou números.",
  },
  {
    tipo: "CENTRO_DE_CUSTO",
    adicionar: "Adicionar centro de custo",
    explicacao: "O número do empreendimento. É o mesmo em todos os arquivos.",
    rotuloDoCodigo: "Número do centro de custo",
    ajudaDoCodigo: "Só números, até 12.",
  },
  {
    tipo: "DESCRICAO",
    adicionar: "Adicionar descrição",
    explicacao: "Texto livre e opcional. Não identifica o documento e pode mudar de uma revisão para outra.",
  },
] as const;
type TipoRemovivel = "EXTRA" | (typeof OPCIONAIS)[number]["tipo"];

/** Onde cada um costuma ficar no nome: empresa e centro de custo antes da obra, o tipo depois da fase, o resto no fim. */
function posicaoHabitual(novo: TipoRemovivel, campos: readonly CampoNaTela[]): number {
  switch (novo) {
    case "EMPRESA":
    case "CENTRO_DE_CUSTO":
      return campos.findIndex(({ tipo }) => tipo === "OBRA");
    case "TIPO":
      return campos.findIndex(({ tipo }) => tipo === "FASE") + 1;
    default:
      return campos.length;
  }
}

function OrdemDosCampos({
  campos,
  aoMudar,
}: {
  campos: readonly CampoNaTela[];
  aoMudar: AoMudar<readonly CampoNaTela[]>;
}) {
  const botoesDeAdicionar = useRef<Partial<Record<TipoRemovivel, HTMLButtonElement | null>>>({});
  const presente = (opcional: TipoRemovivel) => campos.some(({ tipo }) => tipo === opcional);
  const cheio = campos.filter(({ tipo }) => tipo === "EXTRA").length >= LIMITE_DE_CAMPOS_EXTRAS;
  const mudar = (chave: number, mudanca: Partial<CampoNaTela>) =>
    aoMudar((atuais) => atuais.map((campo) => (campo.chave === chave ? { ...campo, ...mudanca } : campo)));
  const trocar = (indice: number, outro: number) =>
    aoMudar((atuais) => atuais.with(indice, atuais[outro]).with(outro, atuais[indice]));
  const acrescentar = (tipo: TipoRemovivel) => {
    const novo = { chave: novaChave(), tipo, nome: "", codigos: "", codigo: "" };
    aoMudar((atuais) => atuais.toSpliced(posicaoHabitual(tipo, atuais), 0, novo));
  };

  return (
    <GrupoDeCampos
      emCartao
      nome="campos"
      rotulo="Ordem dos campos"
      ajuda="A obra é o código do projeto, e a revisão é sempre R com dois dígitos."
    >
      <ol className="divide-y divide-divider border-y border-divider">
        {campos.map((campo, indice) => {
          const extra = campo.tipo === "EXTRA";
          const opcional = OPCIONAIS.find(({ tipo }) => tipo === campo.tipo);
          const removivel = opcional?.tipo ?? (extra ? "EXTRA" : null);
          const nome = campo.tipo === "EXTRA" ? campo.nome.trim() || "Campo extra" : NOMES_DOS_CAMPOS[campo.tipo];
          return (
            <li key={campo.chave} className="grid gap-2 px-1 py-0.5 md:px-3">
              <div className="flex items-center gap-1">
                <span className="w-6 text-xs text-muted-foreground">{indice + 1}</span>
                <span className="min-w-0 flex-1 wrap-anywhere">{nome}</span>
                <BotaoDaLinha rotulo={`Subir ${nome}`} desabilitado={indice === 0} aoAcionar={() => trocar(indice, indice - 1)}>
                  <ArrowUp />
                </BotaoDaLinha>
                <BotaoDaLinha
                  rotulo={`Descer ${nome}`}
                  desabilitado={indice === campos.length - 1}
                  aoAcionar={() => trocar(indice, indice + 1)}
                >
                  <ArrowDown />
                </BotaoDaLinha>
                {removivel && (
                  <BotaoDaLinha
                    rotulo={`Remover ${nome}`}
                    aoAcionar={() => {
                      aoMudar((atuais) => atuais.filter(({ chave }) => chave !== campo.chave));
                      // O botão some junto com a linha, e o foco se perderia com ele.
                      botoesDeAdicionar.current[removivel]?.focus();
                    }}
                  >
                    <Trash2 />
                  </BotaoDaLinha>
                )}
              </div>
              {opcional && <p className="pb-2 pl-7 text-xs text-muted-foreground">{opcional.explicacao}</p>}
              {opcional && "ajudaDoCodigo" in opcional && (
                <div className="max-w-65 pb-2 pl-7">
                  <Campo
                    nome={nomeNaLinha("campos", campo.chave, "codigo")}
                    rotulo={opcional.rotuloDoCodigo}
                    ajuda={opcional.ajudaDoCodigo}
                    autoComplete="off"
                    autoFocus={campo.codigo === ""}
                    // Sem `maxLength`: ele cortaria em silêncio um código colado, e o que sobra pareceria válido.
                    inputMode={opcional.tipo === "CENTRO_DE_CUSTO" ? "numeric" : undefined}
                    value={campo.codigo}
                    onChange={({ target }) => mudar(campo.chave, { codigo: target.value })}
                  />
                </div>
              )}
              {extra && (
                <div className="grid items-start gap-3 pb-2 pl-6 md:grid-cols-2">
                  <Campo
                    nome={nomeNaLinha("campos", campo.chave, "nome")}
                    rotulo="Nome do campo"
                    ajuda="Por exemplo, Bloco."
                    autoComplete="off"
                    // Só o recém-acrescentado está em branco ao aparecer.
                    autoFocus={campo.nome === ""}
                    value={campo.nome}
                    onChange={({ target }) => mudar(campo.chave, { nome: target.value })}
                  />
                  <Campo
                    nome={nomeNaLinha("campos", campo.chave, "codigos")}
                    rotulo="Códigos aceitos"
                    ajuda="Separados por vírgula, como A, B."
                    autoComplete="off"
                    value={campo.codigos}
                    onChange={({ target }) => mudar(campo.chave, { codigos: target.value })}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap gap-x-2 gap-y-1">
        <BotaoDeAcrescentar
          ref={(botao) => {
            botoesDeAdicionar.current.EXTRA = botao;
          }}
          desabilitado={cheio}
          aoAcionar={() => acrescentar("EXTRA")}
        >
          Adicionar campo extra
        </BotaoDeAcrescentar>
        {OPCIONAIS.map(({ tipo, adicionar }) => (
          <BotaoDeAcrescentar
            key={tipo}
            ref={(botao) => {
              botoesDeAdicionar.current[tipo] = botao;
            }}
            desabilitado={presente(tipo)}
            aoAcionar={() => acrescentar(tipo)}
          >
            {adicionar}
          </BotaoDeAcrescentar>
        ))}
      </div>
      {!presente("TIPO") && <p className="text-xs text-muted-foreground">{AVISO_SEM_TIPO}</p>}
      {cheio && <p className="text-xs text-muted-foreground">Limite de {LIMITE_DE_CAMPOS_EXTRAS} campos extras.</p>}
      {OPCIONAIS.some(({ tipo }) => presente(tipo)) && (
        <p className="text-xs text-muted-foreground">Tipo, empresa, centro de custo e descrição entram uma só vez.</p>
      )}
    </GrupoDeCampos>
  );
}

function TiposDeDocumento({
  tipos,
  aoMudar,
}: {
  tipos: readonly TipoNaTela[];
  aoMudar: (tipos: readonly TipoNaTela[]) => void;
}) {
  const adicionar = useRef<HTMLButtonElement>(null);
  const mudar = (chave: number, mudanca: Partial<TipoNaTela>) =>
    aoMudar(tipos.map((tipo) => (tipo.chave === chave ? { ...tipo, ...mudanca } : tipo)));

  return (
    <GrupoDeCampos emCartao nome="tipos" rotulo="Tipos de documento" ajuda="Códigos de 1 a 6 letras maiúsculas ou números.">
      <ul className="grid gap-2">
        {tipos.map(({ chave, codigo, nome }, indice) => (
          <li key={chave} className="grid max-w-130 grid-cols-[6rem_1fr_auto] items-start gap-2">
            <Campo
              nome={nomeNaLinha("tipos", chave, "codigo")}
              rotulo={`Código ${indice + 1}`}
              autoComplete="off"
              maxLength={6}
              value={codigo}
              onChange={({ target }) => mudar(chave, { codigo: target.value })}
            />
            <Campo
              nome={nomeNaLinha("tipos", chave, "nome")}
              rotulo={`Tipo ${indice + 1}`}
              autoComplete="off"
              value={nome}
              onChange={({ target }) => mudar(chave, { nome: target.value })}
            />
            <div className="pt-5">
              <BotaoDaLinha
                rotulo={`Remover o tipo ${nome.trim() || indice + 1}`}
                aoAcionar={() => {
                  aoMudar(tipos.filter((tipo) => tipo.chave !== chave));
                  adicionar.current?.focus();
                }}
              >
                <Trash2 />
              </BotaoDaLinha>
            </div>
          </li>
        ))}
      </ul>
      <BotaoDeAcrescentar
        ref={adicionar}
        aoAcionar={() => aoMudar([...tipos, { chave: novaChave(), codigo: "", nome: "" }])}
      >
        Adicionar tipo
      </BotaoDeAcrescentar>
    </GrupoDeCampos>
  );
}

const BotaoDaLinha = ({
  rotulo,
  desabilitado,
  aoAcionar,
  children,
}: {
  rotulo: string;
  desabilitado?: boolean;
  aoAcionar: () => void;
  children: ReactNode;
}) => (
  <Button
    variant="ghost"
    size="icon"
    aria-label={rotulo}
    disabled={desabilitado}
    focusableWhenDisabled
    onClick={aoAcionar}
    className="size-11 data-disabled:opacity-50 md:size-10"
  >
    {children}
  </Button>
);

const BotaoDeAcrescentar = ({
  ref,
  desabilitado,
  aoAcionar,
  children,
}: {
  ref: React.Ref<HTMLButtonElement>;
  desabilitado?: boolean;
  aoAcionar: () => void;
  children: ReactNode;
}) => (
  <Button
    ref={ref}
    variant="outline"
    disabled={desabilitado}
    focusableWhenDisabled
    onClick={aoAcionar}
    className="mt-1 h-11 justify-self-start data-disabled:opacity-50 md:h-10"
  >
    {children}
  </Button>
);
