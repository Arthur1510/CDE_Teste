"use client";

import { ArrowLeft, ArrowRight, Trash2 } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { Cartao, TituloDoCartao } from "@/components/domain/Cartao";
import { Campo, CampoDeSelecao, GrupoDeCampos } from "@/components/domain/Formulario";
import { Button } from "@/components/ui/button";
import { NativeSelectOption } from "@/components/ui/native-select";
import { OPCOES_DE_FASE } from "@/core/domain/fase";
import { DIGITOS_DA_FOLHA, type TravasDoPadrao } from "@/core/domain/padrao-nomenclatura";
import { nomeNaLinha } from "../linhas";
import { ehRemovivel, EXPLICACOES, ID_DE_ADICIONAR, idDosAjustes, type MudarRascunho } from "./campos";
import { nomeDoCampo, novaChave, type CampoNaTela, type Rascunho, type TipoNaTela } from "./rascunho";
import {
  motivoParaManterFolha,
  motivoParaManterTipo,
  motivoParaNaoTirar,
  type SituacaoDasTravas,
} from "./travas-na-tela";

/** Tudo o que se pode mudar no campo aberto: ordem, códigos e, se for opcional, tirá-lo do nome. */
export function AjustesDoCampo({
  situacao,
  aberto,
  exemplo,
  aoAbrir,
  aoMudar,
}: {
  situacao: SituacaoDasTravas;
  aberto: CampoNaTela;
  /** O mesmo valor do bloco escolhido acima, para ligar um ao outro. */
  exemplo: string;
  aoAbrir: (chave: number) => void;
  aoMudar: MudarRascunho;
}) {
  const { campos } = situacao.rascunho;
  const indice = campos.indexOf(aberto);
  const nome = nomeDoCampo(aberto);
  const motivoParaFicar = motivoParaNaoTirar(aberto, situacao);
  const titulo = useRef<HTMLHeadingElement>(null);
  const naTela = useRef(aberto.chave);

  useEffect(() => {
    if (naTela.current === aberto.chave) return;
    naTela.current = aberto.chave;
    // Em telas baixas, os ajustes ficam depois da dobra, e escolher um campo pareceria não fazer nada.
    titulo.current?.scrollIntoView({ block: "nearest" });
  }, [aberto.chave]);

  const mover = (passo: -1 | 1) =>
    aoMudar(({ campos: atuais }) => ({
      campos: atuais.with(indice, atuais[indice + passo]).with(indice + passo, atuais[indice]),
    }));
  const tirar = () => {
    aoAbrir((campos[indice - 1] ?? campos[indice + 1]).chave);
    aoMudar(({ campos: atuais }) => ({ campos: atuais.filter(({ chave }) => chave !== aberto.chave) }));
    // O campo vizinho pode ser obrigatório, sem este botão, e o foco se perderia com ele.
    document.getElementById(ID_DE_ADICIONAR)?.focus();
  };

  return (
    <Cartao role="region" aria-labelledby="campo-aberto" className="grid grid-cols-1 gap-4">
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <div className="flex min-w-0 items-center gap-2 max-md:basis-full md:flex-1">
            {exemplo && (
              <span aria-hidden className="max-w-40 truncate rounded bg-selected px-2 py-0.5 font-mono text-primary-strong">
                {exemplo}
              </span>
            )}
            <TituloDoCartao ref={titulo} id="campo-aberto" className="min-w-0 scroll-mb-60 wrap-anywhere">
              {nome}
            </TituloDoCartao>
          </div>
          <div className="flex items-center gap-1">
            <span className="mr-1">Ordem no nome</span>
            <BotaoDeIcone rotulo={`Mover ${nome} para antes`} desabilitado={indice === 0} aoAcionar={() => mover(-1)}>
              <ArrowLeft />
            </BotaoDeIcone>
            <span aria-live="polite" className="tabular-nums">
              {indice + 1} de {campos.length}
            </span>
            <BotaoDeIcone
              rotulo={`Mover ${nome} para depois`}
              desabilitado={indice === campos.length - 1}
              aoAcionar={() => mover(1)}
            >
              <ArrowRight />
            </BotaoDeIcone>
          </div>
        </div>
        <p className="text-muted-foreground">{EXPLICACOES[aberto.tipo]}</p>
      </div>
      {/* Os fechados continuam no formulário: é por elas que ele encontra o controle do erro. */}
      {campos.map((campo) => (
        <div key={campo.chave} id={idDosAjustes(campo.chave)} hidden={campo !== aberto} className="empty:hidden">
          <Ajustes campo={campo} situacao={situacao} aoMudar={aoMudar} />
        </div>
      ))}
      <div className="border-t border-divider pt-4">
        {ehRemovivel(aberto.tipo) ? (
          <div className="grid justify-items-start gap-2">
            <Button
              variant="destructive"
              disabled={motivoParaFicar !== null}
              focusableWhenDisabled
              aria-describedby={motivoParaFicar === null ? undefined : "motivo-para-ficar"}
              onClick={tirar}
              className="h-11 data-disabled:opacity-50 md:h-10"
            >
              <Trash2 /> Tirar do nome
            </Button>
            {motivoParaFicar && (
              <p id="motivo-para-ficar" className="text-xs text-muted-foreground">
                {motivoParaFicar}
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Obrigatório: pode mudar de lugar, mas não sair do nome.</p>
        )}
      </div>
    </Cartao>
  );
}

function Ajustes({
  campo,
  situacao,
  aoMudar,
}: {
  campo: CampoNaTela;
  situacao: SituacaoDasTravas;
  aoMudar: MudarRascunho;
}) {
  const { rascunho, travas } = situacao;
  const mudarCampo = (mudanca: Partial<CampoNaTela>) =>
    aoMudar(({ campos }) => ({
      campos: campos.map((atual) => (atual.chave === campo.chave ? { ...atual, ...mudanca } : atual)),
    }));

  switch (campo.tipo) {
    case "OBRA":
    case "DISCIPLINA":
    case "REVISAO":
    case "DESCRICAO":
      return null;
    case "FASE":
      return <CodigosDasFases fases={rascunho.fases} travas={travas.fases} aoMudar={aoMudar} />;
    case "TIPO":
      return <TiposDeDocumento situacao={situacao} aoMudar={(tipos) => aoMudar(() => ({ tipos }))} />;
    case "FOLHA":
      return <FormatoDaFolha folha={rascunho.folha} motivo={motivoParaManterFolha(situacao)} aoMudar={aoMudar} />;
    case "EMPRESA":
    case "CENTRO_DE_CUSTO": {
      const empresa = campo.tipo === "EMPRESA";
      return (
        <div className="max-w-65">
          <Campo
            nome={nomeNaLinha("campos", campo.chave, "codigo")}
            rotulo={empresa ? "Código da empresa" : "Número do centro de custo"}
            ajuda={empresa ? "De 2 a 10 letras maiúsculas ou números." : "Só números, até 12."}
            autoComplete="off"
            // Sem `maxLength`: ele cortaria em silêncio um código colado, e o que sobra pareceria válido.
            inputMode={empresa ? undefined : "numeric"}
            value={campo.codigo}
            onChange={({ target }) => mudarCampo({ codigo: target.value })}
          />
        </div>
      );
    }
    case "EXTRA": {
      const emUso = travas.extras.filter(({ id }) => id === campo.id).map(({ codigo }) => codigo);
      return (
        <div className="grid items-start gap-3 md:grid-cols-2">
          <Campo
            nome={nomeNaLinha("campos", campo.chave, "nome")}
            rotulo="Nome do campo"
            ajuda="Por exemplo, Bloco."
            autoComplete="off"
            value={campo.nome}
            onChange={({ target }) => mudarCampo({ nome: target.value })}
          />
          <Campo
            nome={nomeNaLinha("campos", campo.chave, "codigos")}
            rotulo="Códigos aceitos"
            ajuda={`Separados por vírgula, como A, B.${emUso.length > 0 ? ` Em documentos já enviados, não podem sair: ${emUso.join(", ")}.` : ""}`}
            autoComplete="off"
            value={campo.codigos}
            onChange={({ target }) => mudarCampo({ codigos: target.value })}
          />
        </div>
      );
    }
  }
}

const CodigosDasFases = ({
  fases,
  travas,
  aoMudar,
}: {
  fases: Rascunho["fases"];
  travas: TravasDoPadrao["fases"];
  aoMudar: MudarRascunho;
}) => (
  <GrupoDeCampos
    nome="fases"
    rotulo="Código de cada fase"
    ajuda={`De 1 a 6 letras maiúsculas ou números.${travas.length > 0 ? " Como já há documentos enviados, o código que foi de uma fase não pode passar para outra." : ""}`}
  >
    <div className="mt-2 grid grid-cols-2 items-start gap-3 md:grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))]">
      {OPCOES_DE_FASE.map(({ valor, nome }) => (
        <Campo
          key={valor}
          nome={`fases.${valor}`}
          rotulo={nome}
          ajuda={travas.find(({ fase, codigo }) => fase === valor && codigo === fases[valor])?.motivo}
          autoComplete="off"
          maxLength={6}
          value={fases[valor]}
          onChange={({ target }) => aoMudar((atual) => ({ fases: { ...atual.fases, [valor]: target.value } }))}
        />
      ))}
    </div>
  </GrupoDeCampos>
);

const ID_DO_MOTIVO_DA_FOLHA = "motivo-da-folha";

const FormatoDaFolha = ({
  folha,
  motivo,
  aoMudar,
}: {
  folha: Rascunho["folha"];
  /** Preenchido: o formato não muda. */
  motivo: string | null;
  aoMudar: MudarRascunho;
}) => (
  <GrupoDeCampos nome="folha" rotulo="Formato do número">
    <div className="mt-2 grid max-w-100 grid-cols-2 items-start gap-3">
      <Campo
        nome="folha.prefixo"
        rotulo="Letras antes do número"
        ajuda={motivo ? undefined : "Até 2, ou em branco."}
        descritoPor={motivo ? ID_DO_MOTIVO_DA_FOLHA : undefined}
        readOnly={motivo !== null}
        autoComplete="off"
        maxLength={2}
        value={folha.prefixo}
        onChange={({ target }) => aoMudar((atual) => ({ folha: { ...atual.folha, prefixo: target.value } }))}
      />
      {motivo ? (
        // Um seletor não tem somente leitura, e desabilitado sairia do alcance do teclado, com o motivo junto.
        <Campo
          nome="folha.digitos"
          rotulo="Quantidade de dígitos"
          descritoPor={ID_DO_MOTIVO_DA_FOLHA}
          value={folha.digitos}
          readOnly
        />
      ) : (
        <CampoDeSelecao
          nome="folha.digitos"
          rotulo="Quantidade de dígitos"
          value={folha.digitos}
          onChange={({ target }) => aoMudar((atual) => ({ folha: { ...atual.folha, digitos: Number(target.value) } }))}
        >
          {DIGITOS_DA_FOLHA.map((digitos) => (
            <NativeSelectOption key={digitos} value={digitos}>
              {digitos}
            </NativeSelectOption>
          ))}
        </CampoDeSelecao>
      )}
    </div>
    {motivo && (
      <p id={ID_DO_MOTIVO_DA_FOLHA} className="text-xs text-muted-foreground">
        {motivo}
      </p>
    )}
  </GrupoDeCampos>
);

const COLUNAS_DOS_TIPOS = "grid max-w-130 grid-cols-[6rem_1fr_2.75rem] gap-2 md:grid-cols-[6rem_1fr_2.5rem]";

function TiposDeDocumento({
  situacao,
  aoMudar,
}: {
  situacao: SituacaoDasTravas;
  aoMudar: (tipos: readonly TipoNaTela[]) => void;
}) {
  const { tipos } = situacao.rascunho;
  const adicionar = useRef<HTMLButtonElement>(null);
  const mudar = (chave: number, mudanca: Partial<TipoNaTela>) =>
    aoMudar(tipos.map((tipo) => (tipo.chave === chave ? { ...tipo, ...mudanca } : tipo)));

  return (
    <GrupoDeCampos nome="tipos" rotulo="Tipos de documento" ajuda="Códigos de 1 a 6 letras maiúsculas ou números.">
      <div aria-hidden className={`${COLUNAS_DOS_TIPOS} text-xs text-muted-foreground`}>
        <span>Código</span>
        <span>Nome</span>
      </div>
      <ul className="grid gap-2">
        {tipos.map((tipo, indice) => {
          const { chave, codigo, nome } = tipo;
          const motivo = motivoParaManterTipo(tipo, situacao);
          const idDoMotivo = motivo ? `motivo-do-tipo-${chave}` : undefined;
          return (
            <li key={chave} className={`${COLUNAS_DOS_TIPOS} items-start`}>
              <Campo
                nome={nomeNaLinha("tipos", chave, "codigo")}
                rotulo={`Código ${indice + 1}`}
                rotuloOculto
                descritoPor={idDoMotivo}
                readOnly={motivo !== null}
                autoComplete="off"
                // Só o recém-adicionado aparece em branco.
                autoFocus={codigo === "" && nome === ""}
                maxLength={6}
                value={codigo}
                onChange={({ target }) => mudar(chave, { codigo: target.value })}
              />
              <Campo
                nome={nomeNaLinha("tipos", chave, "nome")}
                rotulo={`Tipo ${indice + 1}`}
                rotuloOculto
                autoComplete="off"
                value={nome}
                onChange={({ target }) => mudar(chave, { nome: target.value })}
              />
              <BotaoDeIcone
                rotulo={`Remover o tipo ${nome.trim() || indice + 1}`}
                desabilitado={motivo !== null}
                descritoPor={idDoMotivo}
                aoAcionar={() => {
                  aoMudar(tipos.filter((outro) => outro.chave !== chave));
                  adicionar.current?.focus();
                }}
              >
                <Trash2 />
              </BotaoDeIcone>
              {motivo && (
                <p id={idDoMotivo} className="col-span-full -mt-1 text-xs text-muted-foreground">
                  {motivo}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <Button
        ref={adicionar}
        variant="outline"
        onClick={() => aoMudar([...tipos, { chave: novaChave(), codigo: "", nome: "" }])}
        className="mt-1 h-11 justify-self-start md:h-10"
      >
        Adicionar tipo
      </Button>
    </GrupoDeCampos>
  );
}

const BotaoDeIcone = ({
  rotulo,
  desabilitado,
  descritoPor,
  aoAcionar,
  children,
}: {
  rotulo: string;
  desabilitado?: boolean;
  /** O `id` do motivo. */
  descritoPor?: string;
  aoAcionar: () => void;
  children: ReactNode;
}) => (
  <Button
    variant="ghost"
    size="icon"
    aria-label={rotulo}
    aria-describedby={descritoPor}
    disabled={desabilitado}
    focusableWhenDisabled
    onClick={aoAcionar}
    className="size-11 data-disabled:opacity-50 md:size-10"
  >
    {children}
  </Button>
);
