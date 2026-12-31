"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import type { ResultadoDaAction } from "@/core/domain/erros";
import type { EstadoDaAcao } from "@/core/domain/policies";
import { Confirmacao } from "./Confirmacao";
import { Campo, CampoDeSelecao, Formulario, GrupoDeCampos } from "./Formulario";
import { InspectorPanel } from "./InspectorPanel";

export interface LiberacaoNoPainel {
  readonly id: string;
  readonly quem: string;
  /** O que distingue a pessoa de outra com o mesmo nome. */
  readonly detalhe: string;
  readonly estados: string;
  readonly prazo: string;
  readonly vencida: boolean;
  /** Como "a fase Executivo". Nula se foi feita neste lugar. */
  readonly herdadaDe: string | null;
  readonly remover: EstadoDaAcao;
}

export interface DestinatarioNoPainel {
  readonly tipo: "EQUIPE" | "MEMBRO";
  readonly id: string;
  readonly nome: string;
}

export interface AcessoDaPastaNoPainel {
  readonly peloPapel: readonly { readonly quem: string; readonly oQueVe: string }[];
  readonly liberacoes: readonly LiberacaoNoPainel[];
  readonly destinatarios: readonly DestinatarioNoPainel[];
  readonly estados: readonly { readonly valor: string; readonly nome: string }[];
}

export interface NovaLiberacao {
  readonly para: Pick<DestinatarioNoPainel, "tipo" | "id">;
  readonly estados: readonly string[];
  /** Como `2027-01-15`. Nulo: sem prazo. */
  readonly ultimoDia: string | null;
}

const recusar = (campo: string, mensagem: string): ResultadoDaAction<never> => ({
  ok: false,
  erro: { codigo: "INVALIDO", mensagem, campo },
});

const SECAO = "grid gap-3 border-t border-divider pt-4";
const TITULO = "text-base font-bold outline-none";

export function AcessoPastaPanel({
  caminho,
  acesso,
  liberar,
  remover,
  aoLiberar,
  aoRemover,
  aoFechar,
}: {
  caminho: string;
  /** Nulo enquanto o servidor não responde. */
  acesso: AcessoDaPastaNoPainel | null;
  liberar: (nova: NovaLiberacao) => Promise<ResultadoDaAction<unknown>>;
  remover: (liberacaoId: string) => Promise<ResultadoDaAction<unknown>>;
  aoLiberar: () => void;
  aoRemover: () => void;
  aoFechar: () => void;
}) {
  return (
    <InspectorPanel
      titulo="Acesso à pasta"
      aoFechar={aoFechar}
      topo={<p className="text-xs text-muted-foreground wrap-anywhere">{caminho}</p>}
    >
      {acesso ? (
        <Conteudo acesso={acesso} liberar={liberar} remover={remover} aoLiberar={aoLiberar} aoRemover={aoRemover} />
      ) : (
        <div role="status" className="grid gap-3">
          <span className="sr-only">Carregando…</span>
          {["w-2/3", "w-full", "w-3/4", "w-1/2"].map((largura) => (
            <Skeleton key={largura} className={`h-5 ${largura}`} />
          ))}
        </div>
      )}
    </InspectorPanel>
  );
}

function Conteudo({
  acesso: { peloPapel, liberacoes, destinatarios, estados },
  liberar,
  remover,
  aoLiberar,
  aoRemover,
}: { acesso: AcessoDaPastaNoPainel } & Pick<
  Parameters<typeof AcessoPastaPanel>[0],
  "liberar" | "remover" | "aoLiberar" | "aoRemover"
>) {
  const id = useId();
  const [removendo, setRemovendo] = useState<string | null>(null);
  const [feitas, setFeitas] = useState(0);
  const recebidos = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (feitas > 0) recebidos.current?.focus();
  }, [feitas]);

  return (
    <>
      <section aria-labelledby={`${id}-papel`} className="grid gap-3">
        <h3 id={`${id}-papel`} className={TITULO}>
          Pelo papel
        </h3>
        <dl className="grid gap-2">
          {peloPapel.map(({ quem, oQueVe }) => (
            <div key={quem} className="grid grid-cols-[8rem_minmax(0,1fr)] gap-2">
              <dt className="text-muted-foreground wrap-anywhere">{quem}</dt>
              <dd>{oQueVe}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby={`${id}-recebidos`} className={SECAO}>
        {/* Quando o item removido leva o foco com ele, é aqui que a pessoa continua. */}
        <h3 id={`${id}-recebidos`} ref={recebidos} tabIndex={-1} data-foco-reserva className={TITULO}>
          Quem recebeu acesso
        </h3>
        {liberacoes.length === 0 ? (
          <p className="text-muted-foreground">Ninguém recebeu acesso além do que o papel já dá.</p>
        ) : (
          <ul className="grid divide-y divide-divider">
            {liberacoes.map((liberacao) => (
              <li key={liberacao.id} className="grid gap-3 py-3 first:pt-0 last:pb-0">
                <Liberacao liberacao={liberacao} aoRemover={() => setRemovendo(liberacao.id)} />
                {removendo === liberacao.id && (
                  <Confirmacao
                    titulo={`Remover o acesso de ${liberacao.quem}?`}
                    rotulo="Remover acesso"
                    destrutiva
                    confirmar={() => remover(liberacao.id)}
                    aoConcluir={() => {
                      setRemovendo(null);
                      aoRemover();
                    }}
                    aoDesistir={() => setRemovendo(null)}
                  >
                    {liberacao.herdadaDe
                      ? `Ele foi liberado para ${liberacao.herdadaDe}, e deixa de valer lá também, e não só aqui.`
                      : "Continua valendo só o que o papel e as outras liberações mostram."}
                  </Confirmacao>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby={`${id}-nova`} className={SECAO}>
        <h3 id={`${id}-nova`} className={TITULO}>
          Liberar acesso
        </h3>
        <NovaLiberacaoForm
          key={feitas}
          destinatarios={destinatarios}
          estados={estados}
          liberar={liberar}
          aoConcluir={() => {
            setFeitas((antes) => antes + 1);
            aoLiberar();
          }}
        />
      </section>
    </>
  );
}

function Liberacao({ liberacao, aoRemover }: { liberacao: LiberacaoNoPainel; aoRemover: () => void }) {
  const { quem, detalhe, estados, prazo, vencida, herdadaDe, remover } = liberacao;
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="grid min-w-0 gap-0.5">
        <p className="font-semibold wrap-anywhere">{quem}</p>
        {detalhe && <p className="text-xs text-muted-foreground wrap-anywhere">{detalhe}</p>}
        <p>
          {vencida ? "Via também" : "Vê também"}: {estados}, <span className="tabular-nums">{prazo}</span>
        </p>
        {vencida && <p className="text-xs font-semibold text-destructive">Vencido: já não dá acesso</p>}
        {herdadaDe && <p className="text-xs text-muted-foreground wrap-anywhere">Vem de cima: liberado para {herdadaDe}</p>}
      </div>
      {remover.permitida && (
        <Button variant="outline" aria-label={`Remover o acesso de ${quem}: ${estados}, ${prazo}`} onClick={aoRemover} className="max-md:h-11">
          Remover
        </Button>
      )}
    </div>
  );
}

function NovaLiberacaoForm({
  destinatarios,
  estados,
  liberar,
  aoConcluir,
}: Pick<AcessoDaPastaNoPainel, "destinatarios" | "estados"> & {
  liberar: (nova: NovaLiberacao) => Promise<ResultadoDaAction<unknown>>;
  aoConcluir: () => void;
}) {
  const [escolhidos, setEscolhidos] = useState<readonly string[]>([]);
  const data = useRef<HTMLInputElement>(null);
  const grupos = [
    { nome: "Equipes", tipo: "EQUIPE" },
    { nome: "Pessoas", tipo: "MEMBRO" },
  ] as const;
  const valorDe = ({ tipo, id }: Pick<DestinatarioNoPainel, "tipo" | "id">) => `${tipo}:${id}`;

  return (
    <Formulario
      rotulo="Liberar acesso"
      enviar={async ({ para, ultimoDia }) => {
        const escolhido = destinatarios.find((destinatario) => valorDe(destinatario) === para);
        if (!escolhido) return recusar("para", "Escolha uma equipe ou uma pessoa.");
        // O navegador entrega a data pela metade como vazia, e vazia quer dizer sem prazo.
        if (data.current?.validity.badInput) return recusar("ultimoDia", "Complete a data ou apague-a para deixar sem prazo.");
        const { tipo, id } = escolhido;
        return liberar({ para: { tipo, id }, estados: escolhidos, ultimoDia: ultimoDia || null });
      }}
      aoConcluir={aoConcluir}
    >
      <CampoDeSelecao nome="para" rotulo="Equipe ou pessoa" defaultValue="" required>
        <NativeSelectOption value="">Escolha</NativeSelectOption>
        {grupos.map(({ nome, tipo }) => {
          const doGrupo = destinatarios.filter((destinatario) => destinatario.tipo === tipo);
          return (
            doGrupo.length > 0 && (
              <NativeSelectOptGroup key={tipo} label={nome}>
                {doGrupo.map((destinatario) => (
                  <NativeSelectOption key={destinatario.id} value={valorDe(destinatario)}>
                    {destinatario.nome}
                  </NativeSelectOption>
                ))}
              </NativeSelectOptGroup>
            )
          );
        })}
      </CampoDeSelecao>
      <GrupoDeCampos nome="estados" rotulo="Poderá ver também">
        {estados.map(({ valor, nome }) => {
          const marcado = escolhidos.includes(valor);
          return (
            <label key={valor} className="flex min-h-11 items-center gap-2 md:min-h-8">
              <input
                type="checkbox"
                checked={marcado}
                onChange={() => setEscolhidos((atuais) => (marcado ? atuais.filter((outro) => outro !== valor) : [...atuais, valor]))}
                className="size-4.5 shrink-0 accent-primary"
              />
              {nome}
            </label>
          );
        })}
      </GrupoDeCampos>
      <Campo
        ref={data}
        nome="ultimoDia"
        rotulo="Até (opcional)"
        ajuda="Vale até o fim deste dia. Em branco, não tem prazo."
        type="date"
        className="tabular-nums"
      />
      <p className="text-xs text-muted-foreground">
        Vale para ver e baixar, também nas subpastas. Não permite enviar nem aprovar.
      </p>
    </Formulario>
  );
}
