"use client";

import { cn } from "cn";
import {
  Calendar,
  ExternalLink,
  Eye,
  FileSymlink,
  Link2,
  MapPin,
  MessageSquare,
  Pencil,
  User,
} from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type {
  PrioridadeDoApontamento,
  VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { ActionBar, Falha, type AcaoDaBarra } from "./ActionBar";
import { ApontamentoStatusBadge, SeloDeVisibilidade } from "./ApontamentoStatusBadge";
import { CodigoDocumento } from "./CodigoDocumento";
import { GaleriaDeImagens } from "./GaleriaDeImagens";
import { SeletorDeEquipesVisiveis } from "./SeletorDeEquipesVisiveis";
import {
  responsavelEnxergaNaUi,
  type ApontamentoDetalheNaUi,
  type OpcoesParaApontamentoNaUi,
} from "./apontamento-tipos";

type ModoDoPainel = "VER" | "EDITAR" | "VISIBILIDADE" | "VINCULAR_PRANCHA" | "RESOLVER";

export interface AcoesDoDetalhe {
  readonly aoAlterarStatus: (
    acao: "INICIAR" | "RESOLVER" | "ENCERRAR" | "REABRIR",
    resolvidoNaRevisaoId?: string | null,
  ) => Promise<ResultadoDaAction<unknown>>;
  readonly aoAtualizar: (dados: {
    readonly titulo?: string;
    readonly descricao?: string | null;
    readonly pavimento?: string;
    readonly local?: string | null;
    readonly prioridade?: PrioridadeDoApontamento;
    readonly prazo?: string;
    readonly responsavelId?: string;
    readonly posicao?: null;
    readonly documentoRelacionadoId?: string | null;
  }) => Promise<ResultadoDaAction<unknown>>;
  readonly aoVincularPrancha: (dados: {
    readonly documentoId: string;
    readonly revisaoId: string;
  }) => Promise<ResultadoDaAction<unknown>>;
  readonly aoAlterarVisibilidade: (dados: {
    readonly visibilidade: VisibilidadeDoApontamento;
    readonly equipesVisiveisIds: readonly string[];
    readonly novoResponsavelId?: string;
  }) => Promise<ResultadoDaAction<unknown>>;
  readonly aoComentar: (texto: string) => Promise<ResultadoDaAction<unknown>>;
  readonly aoEnviarImagem: (
    arquivo: File,
    sinal: AbortSignal,
    aoProgredir: (percentual: number) => void,
  ) => Promise<void>;
  readonly aoRemoverImagem: (imagemId: string) => Promise<ResultadoDaAction<void>>;
  readonly aoCarregarOpcoes?: () => Promise<OpcoesParaApontamentoNaUi | null>;
  readonly aoAtualizarTela: () => void;
  /** Na página do documento, verdadeiro quando o PDF aberto pertence à revisão de origem deste apontamento. */
  readonly podeMarcarPosicaoNestaPrancha?: boolean;
  readonly marcandoPosicao?: boolean;
  readonly aoIniciarMarcacaoPosicao?: () => void;
  readonly aoCancelarMarcacaoPosicao?: () => void;
  /** Na página do documento, destaca/rola até o pino no PDF sem recarregar a página. */
  readonly aoDestacarNaPrancha?: () => void;
}

export function ApontamentoDetalhe({
  apontamento,
  opcoesIniciais = null,
  acoes,
}: {
  readonly apontamento: ApontamentoDetalheNaUi;
  readonly opcoesIniciais?: OpcoesParaApontamentoNaUi | null;
  readonly acoes: AcoesDoDetalhe;
}) {
  const idBase = useId();
  const [modo, setModo] = useState<ModoDoPainel>("VER");
  const [opcoes, setOpcoes] = useState<OpcoesParaApontamentoNaUi | null>(opcoesIniciais);
  const [carregandoOpcoes, setCarregandoOpcoes] = useState(false);

  const [ocupado, setOcupado] = useState(false);
  const [falhaAcao, setFalhaAcao] = useState<string | null>(null);

  // Estado de comentário
  const [textoComentario, setTextoComentario] = useState("");
  const [erroComentario, setErroComentario] = useState<string | null>(null);
  const [enviandoComentario, setEnviandoComentario] = useState(false);

  // Estado de resolver com revisão opcional
  const [revisaoResolucaoId, setRevisaoResolucaoId] = useState("");

  // Estado de visibilidade
  const [visibilidadeEditada, setVisibilidadeEditada] = useState<VisibilidadeDoApontamento>(apontamento.visibilidade);
  const [equipesEditadas, setEquipesEditadas] = useState<string[]>(
    apontamento.equipesVisiveis.map(({ id }) => id),
  );
  const [novoResponsavelVisibilidade, setNovoResponsavelVisibilidade] = useState("");
  const [erroVisibilidade, setErroVisibilidade] = useState<string | null>(null);

  // Estado de vincular prancha
  const [pranchaDocId, setPranchaDocId] = useState("");
  const [pranchaRevId, setPranchaRevId] = useState("");
  const [erroVinculo, setErroVinculo] = useState<string | null>(null);

  // Estado de edição de campos
  const [tituloEditado, setTituloEditado] = useState(apontamento.titulo);
  const [descricaoEditada, setDescricaoEditada] = useState(apontamento.descricao ?? "");
  const [pavimentoEditado, setPavimentoEditado] = useState(apontamento.pavimento);
  const [localEditado, setLocalEditado] = useState(apontamento.local ?? "");
  const [prioridadeEditada, setPrioridadeEditada] = useState<PrioridadeDoApontamento>(apontamento.prioridade);
  const [prazoEditado, setPrazoEditado] = useState(apontamento.prazo);
  const [responsavelEditado, setResponsavelEditado] = useState(apontamento.responsavel.id);
  const [relacionadoEditado, setRelacionadoEditado] = useState(apontamento.documentoRelacionado?.documentoId ?? "");
  const [erroEdicao, setErroEdicao] = useState<string | null>(null);

  async function garantirOpcoes(): Promise<OpcoesParaApontamentoNaUi | null> {
    if (opcoes) return opcoes;
    if (!acoes.aoCarregarOpcoes) return null;
    setCarregandoOpcoes(true);
    try {
      const carregadas = await acoes.aoCarregarOpcoes();
      if (carregadas) setOpcoes(carregadas);
      return carregadas;
    } finally {
      setCarregandoOpcoes(false);
    }
  }

  async function abrirModo(proximo: ModoDoPainel) {
    setFalhaAcao(null);
    setErroEdicao(null);
    setErroVisibilidade(null);
    setErroVinculo(null);
    if (proximo === "EDITAR") {
      setTituloEditado(apontamento.titulo);
      setDescricaoEditada(apontamento.descricao ?? "");
      setPavimentoEditado(apontamento.pavimento);
      setLocalEditado(apontamento.local ?? "");
      setPrioridadeEditada(apontamento.prioridade);
      setPrazoEditado(apontamento.prazo);
      setResponsavelEditado(apontamento.responsavel.id);
      setRelacionadoEditado(apontamento.documentoRelacionado?.documentoId ?? "");
      await garantirOpcoes();
    } else if (proximo === "VISIBILIDADE") {
      setVisibilidadeEditada(apontamento.visibilidade);
      setEquipesEditadas(apontamento.equipesVisiveis.map(({ id }) => id));
      setNovoResponsavelVisibilidade("");
      await garantirOpcoes();
    } else if (proximo === "VINCULAR_PRANCHA") {
      setPranchaDocId("");
      setPranchaRevId("");
      await garantirOpcoes();
    } else if (proximo === "RESOLVER") {
      setRevisaoResolucaoId("");
      await garantirOpcoes();
    }
    setModo(proximo);
  }

  async function executarStatus(
    acao: "INICIAR" | "RESOLVER" | "ENCERRAR" | "REABRIR",
    resolvidoNaRevisaoId?: string | null,
  ) {
    setFalhaAcao(null);
    setOcupado(true);
    try {
      const resultado = await acoes.aoAlterarStatus(acao, resolvidoNaRevisaoId);
      if (!resultado.ok) {
        setFalhaAcao(resultado.erro.mensagem);
        return;
      }
      const mensagens: Record<typeof acao, string> = {
        INICIAR: "Apontamento iniciado",
        RESOLVER: "Apontamento marcado como resolvido",
        ENCERRAR: "Apontamento encerrado",
        REABRIR: "Apontamento reaberto",
      };
      toast.success(mensagens[acao]);
      setModo("VER");
      acoes.aoAtualizarTela();
    } catch {
      setFalhaAcao("Não foi possível atualizar o status. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  async function salvarEdicao(evento: React.FormEvent) {
    evento.preventDefault();
    setErroEdicao(null);
    setOcupado(true);
    try {
      const resultado = await acoes.aoAtualizar({
        titulo: tituloEditado,
        descricao: descricaoEditada.trim() === "" ? null : descricaoEditada,
        pavimento: pavimentoEditado,
        local: localEditado.trim() === "" ? null : localEditado,
        prioridade: prioridadeEditada,
        prazo: prazoEditado,
        responsavelId: responsavelEditado,
        documentoRelacionadoId: relacionadoEditado === "" ? null : relacionadoEditado,
      });
      if (!resultado.ok) {
        setErroEdicao(resultado.erro.mensagem);
        return;
      }
      toast.success("Apontamento atualizado");
      setModo("VER");
      acoes.aoAtualizarTela();
    } catch {
      setErroEdicao("Não foi possível salvar as alterações. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  async function removerPosicao() {
    setFalhaAcao(null);
    setOcupado(true);
    try {
      const resultado = await acoes.aoAtualizar({ posicao: null });
      if (!resultado.ok) {
        setFalhaAcao(resultado.erro.mensagem);
        return;
      }
      toast.success("Marca removida da prancha");
      acoes.aoAtualizarTela();
    } catch {
      setFalhaAcao("Não foi possível remover a marca. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  async function salvarVisibilidade(evento: React.FormEvent) {
    evento.preventDefault();
    setErroVisibilidade(null);
    setOcupado(true);
    try {
      const resultado = await acoes.aoAlterarVisibilidade({
        visibilidade: visibilidadeEditada,
        equipesVisiveisIds: equipesEditadas,
        ...(novoResponsavelVisibilidade ? { novoResponsavelId: novoResponsavelVisibilidade } : {}),
      });
      if (!resultado.ok) {
        setErroVisibilidade(resultado.erro.mensagem);
        return;
      }
      toast.success("Visibilidade atualizada");
      setModo("VER");
      acoes.aoAtualizarTela();
    } catch {
      setErroVisibilidade("Não foi possível atualizar quem vê. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  async function salvarVinculoPrancha(evento: React.FormEvent) {
    evento.preventDefault();
    setErroVinculo(null);
    if (!pranchaDocId || !pranchaRevId) {
      setErroVinculo("Escolha o documento e a revisão.");
      return;
    }
    setOcupado(true);
    try {
      const resultado = await acoes.aoVincularPrancha({
        documentoId: pranchaDocId,
        revisaoId: pranchaRevId,
      });
      if (!resultado.ok) {
        setErroVinculo(resultado.erro.mensagem);
        return;
      }
      toast.success("Prancha vinculada ao apontamento");
      setModo("VER");
      acoes.aoAtualizarTela();
    } catch {
      setErroVinculo("Não foi possível vincular a prancha. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  async function enviarComentario(evento: React.FormEvent) {
    evento.preventDefault();
    setErroComentario(null);
    if (textoComentario.trim() === "") {
      setErroComentario("Escreva um comentário.");
      return;
    }
    setEnviandoComentario(true);
    try {
      const resultado = await acoes.aoComentar(textoComentario);
      if (!resultado.ok) {
        setErroComentario(resultado.erro.mensagem);
        return;
      }
      setTextoComentario("");
      toast.success("Comentário adicionado");
      acoes.aoAtualizarTela();
    } catch {
      setErroComentario("Não foi possível enviar o comentário. Tente de novo.");
    } finally {
      setEnviandoComentario(false);
    }
  }

  const documentosDaMesmaDisciplina = useMemo(
    () =>
      (opcoes?.documentos ?? []).filter(
        (doc) =>
          doc.disciplinaId === apontamento.disciplina.id &&
          doc.documentoId !== apontamento.documentoRelacionado?.documentoId &&
          doc.revisoesParaPrancha.some((rev) => apontamento.visibilidade === "INTERNO" || rev.estado !== "WIP"),
      ),
    [opcoes?.documentos, apontamento.disciplina.id, apontamento.documentoRelacionado?.documentoId, apontamento.visibilidade],
  );

  const documentoSelecionadoParaVinculo = useMemo(
    () => documentosDaMesmaDisciplina.find((doc) => doc.documentoId === pranchaDocId) ?? null,
    [documentosDaMesmaDisciplina, pranchaDocId],
  );

  const revisoesDoDocumentoAtual = useMemo(() => {
    if (!apontamento.prancha || !opcoes) return [];
    const doc = opcoes.documentos.find((item) => item.documentoId === apontamento.prancha?.documentoId);
    return doc?.revisoesParaPrancha ?? [];
  }, [apontamento.prancha, opcoes]);

  const responsaveisVisiveis = useMemo(() => {
    if (!opcoes) return [];
    const idsVisiveis = apontamento.equipesVisiveis.map(({ id }) => id);
    return opcoes.responsaveisElegiveis.filter((pessoa) =>
      responsavelEnxergaNaUi(pessoa, apontamento.disciplina.equipeId, apontamento.visibilidade, idsVisiveis),
    );
  }, [opcoes, apontamento.disciplina.equipeId, apontamento.visibilidade, apontamento.equipesVisiveis]);

  const documentosRelacionaveis = useMemo(
    () =>
      (opcoes?.documentos ?? []).filter(
        (doc) => doc.podeSerRelacionado && doc.documentoId !== apontamento.prancha?.documentoId,
      ),
    [opcoes?.documentos, apontamento.prancha?.documentoId],
  );

  const responsavelAtualNaLista = useMemo(() => {
    const encontrado = opcoes?.responsaveisElegiveis.find((pessoa) => pessoa.usuarioId === apontamento.responsavel.id);
    return {
      id: apontamento.responsavel.id,
      nome: apontamento.responsavel.nome,
      equipeId: encontrado?.equipeId ?? null,
    };
  }, [opcoes?.responsaveisElegiveis, apontamento.responsavel]);

  const equipeDaDisciplina = apontamento.disciplina.equipeId
    ? { id: apontamento.disciplina.equipeId, nome: apontamento.disciplina.equipeNome ?? "Equipe da disciplina" }
    : null;

  const { allowedActions } = apontamento;
  const acoesPrincipais: AcaoDaBarra[] = [
    {
      rotulo: "Iniciar",
      estado: allowedActions.iniciar,
      tipo: "PRINCIPAL",
      aoAcionar: () => void executarStatus("INICIAR"),
    },
    {
      rotulo: "Resolver",
      estado: allowedActions.resolver,
      tipo: allowedActions.iniciar.permitida ? "COMUM" : "PRINCIPAL",
      aoAcionar: () => {
        if (apontamento.prancha) {
          void abrirModo("RESOLVER");
        } else {
          void executarStatus("RESOLVER", null);
        }
      },
    },
    {
      rotulo: "Encerrar",
      estado: allowedActions.encerrar,
      tipo: "COMUM",
      aoAcionar: () => void executarStatus("ENCERRAR"),
    },
    {
      rotulo: "Reabrir",
      estado: allowedActions.reabrir,
      tipo: "PRINCIPAL",
      aoAcionar: () => void executarStatus("REABRIR"),
    },
    {
      rotulo: "Editar",
      estado: allowedActions.editar,
      tipo: "COMUM",
      abreFormulario: true,
      aoAcionar: () => void abrirModo("EDITAR"),
    },
  ];

  // Formulário inline: Resolver com revisão opcional
  if (modo === "RESOLVER") {
    return (
      <form
        onSubmit={(evento) => {
          evento.preventDefault();
          void executarStatus("RESOLVER", revisaoResolucaoId || null);
        }}
        className="grid gap-4"
      >
        <h3 className="text-base font-bold">Marcar como resolvido</h3>
        {falhaAcao && <Falha mensagem={falhaAcao} />}
        <div className="grid gap-1.5">
          <Label htmlFor={`${idBase}-rev-res`}>Resolvido na revisão (opcional)</Label>
          <NativeSelect
            id={`${idBase}-rev-res`}
            value={revisaoResolucaoId}
            disabled={carregandoOpcoes || ocupado}
            onChange={({ target }) => setRevisaoResolucaoId(target.value)}
            className="w-full max-md:[&_select]:h-11"
          >
            <NativeSelectOption value="">Não informar revisão</NativeSelectOption>
            {revisoesDoDocumentoAtual.map((rev) => (
              <NativeSelectOption key={rev.revisaoId} value={rev.revisaoId}>
                {rev.rxx} ({rev.estado})
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={ocupado} className="h-11 md:h-10">
            {ocupado ? "Salvando…" : "Confirmar resolução"}
          </Button>
          <Button type="button" variant="outline" disabled={ocupado} onClick={() => setModo("VER")} className="h-11 md:h-10">
            Voltar
          </Button>
        </div>
      </form>
    );
  }

  // Formulário inline: Gerir visibilidade (equipes)
  if (modo === "VISIBILIDADE") {
    return (
      <form onSubmit={salvarVisibilidade} className="grid gap-4">
        <h3 className="text-base font-bold">Alterar quem vê</h3>
        {erroVisibilidade && <Falha mensagem={erroVisibilidade} />}
        {carregandoOpcoes || !opcoes ? (
          <p className="text-sm text-muted-foreground">Carregando equipes…</p>
        ) : (
          <SeletorDeEquipesVisiveis
            visibilidade={visibilidadeEditada}
            equipesVisiveisIds={equipesEditadas}
            equipes={opcoes.equipes}
            equipeDaDisciplina={equipeDaDisciplina}
            bloqueadoEmWip={apontamento.prancha?.estadoDaRevisao === "WIP"}
            motivoDoBloqueio={allowedActions.gerirVisibilidade.motivoDoBloqueio}
            desabilitado={ocupado}
            onChange={(novoModo, novasEquipes) => {
              setVisibilidadeEditada(novoModo);
              setEquipesEditadas(novasEquipes);
            }}
            responsavelAtual={responsavelAtualNaLista}
            responsaveisElegiveis={opcoes.responsaveisElegiveis}
            novoResponsavelId={novoResponsavelVisibilidade}
            onNovoResponsavelChange={setNovoResponsavelVisibilidade}
          />
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={ocupado || carregandoOpcoes} className="h-11 md:h-10">
            {ocupado ? "Salvando…" : "Salvar visibilidade"}
          </Button>
          <Button type="button" variant="outline" disabled={ocupado} onClick={() => setModo("VER")} className="h-11 md:h-10">
            Voltar
          </Button>
        </div>
      </form>
    );
  }

  // Formulário inline: Vincular prancha posterior (apontamento avulso)
  if (modo === "VINCULAR_PRANCHA") {
    const revisoesPermitidas = (documentoSelecionadoParaVinculo?.revisoesParaPrancha ?? []).filter(
      (rev) => apontamento.visibilidade === "INTERNO" || rev.estado !== "WIP",
    );
    return (
      <form onSubmit={salvarVinculoPrancha} className="grid gap-4">
        <div className="grid gap-1">
          <h3 className="text-base font-bold">Vincular prancha</h3>
          <p className="text-xs text-muted-foreground">
            Escolha um documento da disciplina{" "}
            <strong className="text-foreground">
              {apontamento.disciplina.codigo} · {apontamento.disciplina.nome}
            </strong>
            . Depois de vincular, você poderá abrir a prancha e marcar o ponto no desenho.
          </p>
        </div>
        {erroVinculo && <Falha mensagem={erroVinculo} />}
        {carregandoOpcoes || !opcoes ? (
          <p className="text-sm text-muted-foreground">Carregando documentos…</p>
        ) : documentosDaMesmaDisciplina.length === 0 ? (
          <p className="rounded-lg bg-surface p-3 text-xs text-muted-foreground">
            Nenhum documento elegível nesta disciplina no momento.
            {apontamento.visibilidade !== "INTERNO" &&
              " Revisões em WIP só podem ser vinculadas a apontamentos internos."}
          </p>
        ) : (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor={`${idBase}-vinc-doc`}>Documento</Label>
              <NativeSelect
                id={`${idBase}-vinc-doc`}
                value={pranchaDocId}
                disabled={ocupado}
                onChange={({ target }) => {
                  const docId = target.value;
                  setPranchaDocId(docId);
                  const doc = documentosDaMesmaDisciplina.find((item) => item.documentoId === docId);
                  const rev = doc?.revisoesParaPrancha.find(
                    (item) => apontamento.visibilidade === "INTERNO" || item.estado !== "WIP",
                  );
                  setPranchaRevId(rev?.revisaoId ?? "");
                }}
                className="w-full max-md:[&_select]:h-11"
              >
                <NativeSelectOption value="">Selecione o documento…</NativeSelectOption>
                {documentosDaMesmaDisciplina.map((doc) => (
                  <NativeSelectOption key={doc.documentoId} value={doc.documentoId}>
                    {doc.codigo} — {doc.titulo}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>

            {documentoSelecionadoParaVinculo && (
              <div className="grid gap-1.5">
                <Label htmlFor={`${idBase}-vinc-rev`}>Revisão</Label>
                <NativeSelect
                  id={`${idBase}-vinc-rev`}
                  value={pranchaRevId}
                  disabled={ocupado}
                  onChange={({ target }) => setPranchaRevId(target.value)}
                  className="w-full max-md:[&_select]:h-11"
                >
                  {revisoesPermitidas.map((rev) => (
                    <NativeSelectOption key={rev.revisaoId} value={rev.revisaoId}>
                      {rev.rxx} ({rev.estado})
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
            )}
          </>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            disabled={ocupado || carregandoOpcoes || !pranchaDocId || !pranchaRevId}
            className="h-11 md:h-10"
          >
            {ocupado ? "Vinculando…" : "Vincular prancha"}
          </Button>
          <Button type="button" variant="outline" disabled={ocupado} onClick={() => setModo("VER")} className="h-11 md:h-10">
            Voltar
          </Button>
        </div>
      </form>
    );
  }

  // Formulário inline: Editar campos
  if (modo === "EDITAR") {
    const pavimentosListId = `${idBase}-edit-pavimentos`;
    return (
      <form onSubmit={salvarEdicao} className="grid gap-4">
        <h3 className="text-base font-bold">Editar apontamento</h3>
        {erroEdicao && <Falha mensagem={erroEdicao} />}

        <div className="grid gap-1.5">
          <Label htmlFor={`${idBase}-edit-titulo`}>Título</Label>
          <Input
            id={`${idBase}-edit-titulo`}
            value={tituloEditado}
            onChange={({ target }) => setTituloEditado(target.value)}
            maxLength={120}
            className="h-11 md:h-10"
            required
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={`${idBase}-edit-desc`}>Descrição</Label>
          <Textarea
            id={`${idBase}-edit-desc`}
            value={descricaoEditada}
            onChange={({ target }) => setDescricaoEditada(target.value)}
            maxLength={1000}
            rows={3}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor={`${idBase}-edit-pav`}>Pavimento</Label>
            <Input
              id={`${idBase}-edit-pav`}
              list={pavimentosListId}
              value={pavimentoEditado}
              onChange={({ target }) => setPavimentoEditado(target.value)}
              maxLength={120}
              className="h-11 md:h-10"
              required
            />
            <datalist id={pavimentosListId}>
              {(opcoes?.pavimentos ?? []).map((sugestao) => (
                <option key={sugestao} value={sugestao} />
              ))}
            </datalist>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${idBase}-edit-loc`}>Local</Label>
            <Input
              id={`${idBase}-edit-loc`}
              value={localEditado}
              onChange={({ target }) => setLocalEditado(target.value)}
              maxLength={120}
              className="h-11 md:h-10"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor={`${idBase}-edit-prazo`}>Prazo</Label>
            <Input
              id={`${idBase}-edit-prazo`}
              type="date"
              value={prazoEditado}
              onChange={({ target }) => setPrazoEditado(target.value)}
              className="h-11 tabular-nums md:h-10"
              required
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${idBase}-edit-prio`}>Prioridade</Label>
            <NativeSelect
              id={`${idBase}-edit-prio`}
              value={prioridadeEditada}
              onChange={({ target }) => setPrioridadeEditada(target.value as PrioridadeDoApontamento)}
              className="w-full max-md:[&_select]:h-11"
            >
              <NativeSelectOption value="BAIXA">Baixa</NativeSelectOption>
              <NativeSelectOption value="MEDIA">Média</NativeSelectOption>
              <NativeSelectOption value="ALTA">Alta</NativeSelectOption>
            </NativeSelect>
          </div>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={`${idBase}-edit-resp`}>Responsável</Label>
          <NativeSelect
            id={`${idBase}-edit-resp`}
            value={responsavelEditado}
            disabled={carregandoOpcoes}
            onChange={({ target }) => setResponsavelEditado(target.value)}
            className="w-full max-md:[&_select]:h-11"
          >
            {responsaveisVisiveis.map((pessoa) => (
              <NativeSelectOption key={pessoa.usuarioId} value={pessoa.usuarioId}>
                {pessoa.nome}
                {pessoa.equipeNome ? ` (${pessoa.equipeNome})` : pessoa.papelNome ? ` (${pessoa.papelNome})` : ""}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={`${idBase}-edit-rel`}>Documento relacionado</Label>
          <NativeSelect
            id={`${idBase}-edit-rel`}
            value={relacionadoEditado}
            disabled={carregandoOpcoes}
            onChange={({ target }) => setRelacionadoEditado(target.value)}
            className="w-full max-md:[&_select]:h-11"
          >
            <NativeSelectOption value="">Nenhum</NativeSelectOption>
            {documentosRelacionaveis.map((doc) => (
              <NativeSelectOption key={doc.documentoId} value={doc.documentoId}>
                {doc.codigo} — {doc.titulo}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={ocupado} className="h-11 md:h-10">
            {ocupado ? "Salvando…" : "Salvar alterações"}
          </Button>
          <Button type="button" variant="outline" disabled={ocupado} onClick={() => setModo("VER")} className="h-11 md:h-10">
            Voltar
          </Button>
        </div>
      </form>
    );
  }

  // Modo VER (padrão)
  return (
    <div className="grid gap-5">
      {/* Status + selo de visibilidade + ActionBar */}
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <ApontamentoStatusBadge status={apontamento.status} />
          <SeloDeVisibilidade
            visibilidade={apontamento.visibilidade}
            quantidadeDeEquipes={apontamento.equipesVisiveis.length}
          />
          <span className="text-xs font-semibold text-foreground">
            Prioridade {apontamento.prioridadeNome}
          </span>
        </div>

        <ActionBar acoes={acoesPrincipais} ocupada={ocupado} falha={falhaAcao} />
      </div>

      {/* Galeria de imagens no topo do inspetor (docs/design-system.md, seção 3) */}
      <div className="border-t border-divider pt-4">
        <GaleriaDeImagens
          imagens={apontamento.imagens}
          podeAnexar={
            allowedActions.anexarImagem.permitida && allowedActions.anexarImagem.motivoDoBloqueio === null
          }
          podeRemover={
            allowedActions.removerImagem.permitida && allowedActions.removerImagem.motivoDoBloqueio === null
          }
          aoEnviarArquivo={acoes.aoEnviarImagem}
          aoRemoverImagem={acoes.aoRemoverImagem}
          aoAtualizar={acoes.aoAtualizarTela}
        />
      </div>

      {/* Linha "Quem vê" + gestão de equipes */}
      <section aria-label="Visibilidade do apontamento" className="grid gap-2 rounded-lg bg-surface p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2 text-xs">
            <Eye aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
            <div className="min-w-0">
              <span className="font-semibold text-foreground">Quem vê: </span>
              <span className="wrap-anywhere text-muted-foreground">{apontamento.quemVeResumo}</span>
            </div>
          </div>
          {allowedActions.gerirVisibilidade.permitida && (
            <Button
              type="button"
              variant="outline"
              disabled={ocupado || allowedActions.gerirVisibilidade.motivoDoBloqueio !== null}
              focusableWhenDisabled
              onClick={() => void abrirModo("VISIBILIDADE")}
              className="shrink-0 max-md:h-11"
            >
              Alterar
            </Button>
          )}
        </div>
        {allowedActions.gerirVisibilidade.permitida &&
          allowedActions.gerirVisibilidade.motivoDoBloqueio && (
            <p className="text-xs text-muted-foreground">
              {allowedActions.gerirVisibilidade.motivoDoBloqueio}
            </p>
          )}
      </section>

      {/* Origem: Disciplina e Prancha (ou Avulso com opção de vincular) */}
      <section aria-label="Disciplina e prancha" className="grid gap-2 border-t border-divider pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-muted-foreground">Disciplina</span>
          <span className="font-semibold text-foreground">
            <span className="font-mono">{apontamento.disciplina.codigo}</span> · {apontamento.disciplina.nome}
          </span>
        </div>

        {apontamento.prancha ? (
          <div className="grid gap-1.5 rounded-lg bg-surface p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-muted-foreground">Prancha vinculada</span>
              <span className="font-mono font-semibold text-foreground">{apontamento.prancha.rxx}</span>
            </div>
            <CodigoDocumento codigo={apontamento.prancha.codigo} copiavel compacto />
            <p className="text-muted-foreground">{apontamento.prancha.titulo}</p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {acoes.aoDestacarNaPrancha && apontamento.posicao ? (
                <Button type="button" variant="outline" onClick={acoes.aoDestacarNaPrancha} className="max-md:h-11">
                  <MapPin aria-hidden />
                  Ver marca na prancha (pág. {apontamento.posicao.pagina})
                </Button>
              ) : (
                <Link
                  href={apontamento.prancha.endereco}
                  className={cn(buttonVariants({ variant: "outline" }), "w-fit max-md:h-11")}
                >
                  <ExternalLink aria-hidden />
                  {apontamento.posicao ? "Ver marca na prancha" : "Abrir na prancha"}
                </Link>
              )}
              {!acoes.aoDestacarNaPrancha && apontamento.posicao && (
                <span className="inline-flex items-center gap-1 text-primary">
                  <MapPin aria-hidden className="size-3.5" />
                  Pág. {apontamento.posicao.pagina}
                </span>
              )}
              {acoes.podeMarcarPosicaoNestaPrancha &&
                allowedActions.editarPosicao.permitida &&
                acoes.aoIniciarMarcacaoPosicao &&
                (acoes.marcandoPosicao ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={ocupado}
                    onClick={acoes.aoCancelarMarcacaoPosicao}
                    className="max-md:h-11"
                  >
                    Cancelar marcação
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={ocupado}
                    onClick={acoes.aoIniciarMarcacaoPosicao}
                    className="max-md:h-11"
                  >
                    <MapPin aria-hidden />
                    {apontamento.posicao ? "Ajustar ponto no PDF" : "Marcar ponto no PDF"}
                  </Button>
                ))}
              {apontamento.posicao && allowedActions.editarPosicao.permitida && (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={ocupado}
                  onClick={() => void removerPosicao()}
                  className="max-md:h-11"
                >
                  Remover marca
                </Button>
              )}
            </div>
            {acoes.marcandoPosicao && (
              <p role="status" className="text-xs font-semibold text-primary">
                Clique na prancha à esquerda para salvar o ponto no PDF.
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface p-3 text-xs">
            <span className="text-muted-foreground">Apontamento avulso (sem prancha vinculada)</span>
            {allowedActions.vincularPrancha.permitida && (
              <Button
                type="button"
                variant="outline"
                disabled={ocupado}
                onClick={() => void abrirModo("VINCULAR_PRANCHA")}
                className="max-md:h-11"
              >
                <Link2 aria-hidden />
                Vincular prancha
              </Button>
            )}
          </div>
        )}
      </section>

      {/* Descrição e metadados */}
      <section aria-label="Detalhes do apontamento" className="grid gap-3 border-t border-divider pt-4">
        {apontamento.descricao && (
          <div className="grid gap-1">
            <h3 className="text-xs font-bold text-muted-foreground">Descrição</h3>
            <p className="whitespace-pre-wrap wrap-anywhere text-sm text-foreground">{apontamento.descricao}</p>
          </div>
        )}

        <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
          <div className="grid gap-0.5">
            <dt className="text-muted-foreground">Pavimento</dt>
            <dd className="font-semibold text-foreground">{apontamento.pavimento}</dd>
          </div>
          {apontamento.local && (
            <div className="grid gap-0.5">
              <dt className="text-muted-foreground">Local</dt>
              <dd className="font-semibold text-foreground">{apontamento.local}</dd>
            </div>
          )}
          <div className="grid gap-0.5">
            <dt className="text-muted-foreground">Responsável</dt>
            <dd className="inline-flex items-center gap-1 font-semibold text-foreground">
              <User aria-hidden className="size-3.5 text-muted-foreground" />
              {apontamento.responsavel.nome}
            </dd>
          </div>
          <div className="grid gap-0.5">
            <dt className="text-muted-foreground">Prazo</dt>
            <dd
              className={cn(
                "inline-flex items-center gap-1 font-semibold tabular-nums",
                apontamento.estaVencido ? "text-destructive" : "text-foreground",
              )}
            >
              <Calendar aria-hidden className="size-3.5" />
              {apontamento.prazoFormatado}
              {apontamento.estaVencido && " · Vencido"}
            </dd>
          </div>
          <div className="grid gap-0.5">
            <dt className="text-muted-foreground">Criado por</dt>
            <dd className="text-foreground">
              {apontamento.autor.nome} · <span className="tabular-nums">{apontamento.criadoEmTexto}</span>
            </dd>
          </div>
          {apontamento.resolvidoNaRevisao && (
            <div className="grid gap-0.5">
              <dt className="text-muted-foreground">Resolvido na revisão</dt>
              <dd className="font-mono font-semibold text-status-publicado-fg">
                {apontamento.resolvidoNaRevisao.endereco ? (
                  <Link href={apontamento.resolvidoNaRevisao.endereco} className="hover:underline">
                    {apontamento.resolvidoNaRevisao.rxx}
                  </Link>
                ) : (
                  apontamento.resolvidoNaRevisao.rxx
                )}
              </dd>
            </div>
          )}
        </dl>

        {apontamento.documentoRelacionado && (
          <div className="grid gap-1 rounded-lg bg-surface p-2.5 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-muted-foreground">
              <FileSymlink aria-hidden className="size-3.5" />
              Documento relacionado
            </span>
            <Link
              href={apontamento.documentoRelacionado.endereco}
              className="font-mono font-semibold text-primary hover:underline"
            >
              {apontamento.documentoRelacionado.codigo}
            </Link>
            <span className="text-muted-foreground">{apontamento.documentoRelacionado.titulo}</span>
          </div>
        )}

        {apontamento.propagadoParaDocumentos.length > 0 && (
          <div className="grid gap-1 rounded-lg bg-surface p-2.5 text-xs">
            <span className="font-semibold text-muted-foreground">Acompanha as fases seguintes</span>
            <ul className="grid gap-1">
              {apontamento.propagadoParaDocumentos.map((doc) => (
                <li key={doc.documentoId}>
                  <Link href={doc.endereco} className="font-semibold text-primary hover:underline">
                    {doc.faseNome}: <span className="font-mono">{doc.codigo}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Comentários imutáveis */}
      <section aria-label="Comentários" className="grid gap-3 border-t border-divider pt-4">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
          <MessageSquare aria-hidden className="size-4 text-muted-foreground" />
          Comentários ({apontamento.comentarios.length})
        </h3>

        {apontamento.comentarios.length === 0 ? (
          <p className="text-xs text-muted-foreground">Ainda não há comentários neste apontamento.</p>
        ) : (
          <ol className="grid gap-2.5">
            {apontamento.comentarios.map((comentario) => (
              <li key={comentario.id} className="grid gap-1 rounded-lg bg-surface p-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold text-foreground">{comentario.autorNome}</span>
                  <span className="tabular-nums text-muted-foreground">{comentario.criadoEmTexto}</span>
                </div>
                <p className="whitespace-pre-wrap wrap-anywhere text-foreground">{comentario.texto}</p>
              </li>
            ))}
          </ol>
        )}

        {allowedActions.comentar.permitida && (
          <form onSubmit={enviarComentario} className="grid gap-2">
            <Label htmlFor={`${idBase}-comentario`} className="text-xs">
              Adicionar comentário
            </Label>
            <Textarea
              id={`${idBase}-comentario`}
              value={textoComentario}
              onChange={({ target }) => setTextoComentario(target.value)}
              maxLength={1000}
              rows={2}
              placeholder="Escreva uma atualização ou resposta… (comentários não podem ser editados depois)"
              aria-invalid={erroComentario ? true : undefined}
              disabled={enviandoComentario}
            />
            {erroComentario && (
              <p role="alert" className="text-xs text-destructive">
                {erroComentario}
              </p>
            )}
            <div>
              <Button
                type="submit"
                variant="outline"
                disabled={enviandoComentario}
                className="max-md:h-11"
              >
                <Pencil aria-hidden />
                {enviandoComentario ? "Enviando…" : "Comentar"}
              </Button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
