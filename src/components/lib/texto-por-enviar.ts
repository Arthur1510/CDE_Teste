const DE_TEXTO = "textarea, input:not([type=checkbox], [type=radio], [type=file], [type=hidden])";

/** Se há, o Esc não fecha o painel: o que a pessoa escreveu se perderia com o formulário. "Voltar" e "Fechar" continuam. */
export const temTextoPorEnviar = (painel: Element | null): boolean =>
  Array.from(painel?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(DE_TEXTO) ?? []).some(
    ({ readOnly, value, defaultValue }) => !readOnly && value !== defaultValue,
  );
