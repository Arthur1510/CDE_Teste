import { CampoDeSelecao } from "@/components/domain/Formulario";
import { NativeSelectOption } from "@/components/ui/native-select";

export interface EquipeDaLista {
  readonly id: string;
  readonly nome: string;
}

export function CampoDeEquipe({
  equipes,
  equipeId,
  aoMudar,
  ...campo
}: {
  nome: string;
  rotulo: string;
  ajuda?: string;
  disabled?: boolean;
  equipes: readonly EquipeDaLista[];
  /** Vazio para nenhuma. */
  equipeId: string;
  aoMudar: (equipeId: string) => void;
}) {
  // Sem a opção dela, o navegador mostraria "Sem equipe", e o envio diria outra coisa.
  const excluida = equipeId !== "" && !equipes.some(({ id }) => id === equipeId);
  return (
    <CampoDeSelecao {...campo} value={equipeId} onChange={({ target }) => aoMudar(target.value)}>
      <NativeSelectOption value="">Sem equipe</NativeSelectOption>
      {excluida && <NativeSelectOption value={equipeId}>Equipe excluída</NativeSelectOption>}
      {equipes.map(({ id, nome }) => (
        <NativeSelectOption key={id} value={id}>
          {nome}
        </NativeSelectOption>
      ))}
    </CampoDeSelecao>
  );
}
