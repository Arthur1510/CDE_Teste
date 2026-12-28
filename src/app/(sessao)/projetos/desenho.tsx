const FACHADA = (
  <>
    <path d="M20 138h200" strokeWidth={3.2} />
    <path d="M62 138V22h116v116" className="fill-primary/25" strokeWidth={2.5} />
    {[32, 56, 80, 104].flatMap((y) => [74, 111, 148].map((x) => <path key={`${x}-${y}`} d={`M${x} ${y}h18v14H${x}z`} />))}
  </>
);

const CORTE = (
  <>
    <path d="M20 136h200" strokeWidth={3.2} />
    <path d="M50 136V44h140v92M50 74h140M50 105h140" strokeWidth={2.5} />
    <path d="M42 44 120 18l78 26z" className="fill-primary/25" />
    <path d="M110 136v-31M110 105V74M130 136l16-31M130 105l16-31" />
  </>
);

const PLANTA = (
  <>
    <path d="M30 24h180v112H30z" strokeWidth={3.2} />
    <path d="M96 24v44M96 92v44M150 24v62h60M30 84h40M120 136v-28h30" strokeWidth={2.5} />
    <path d="M96 68a24 24 0 0 1 24 24M70 84a22 22 0 0 0 22 22" />
    <path d="M160 34h40v18h-40zM40 34h30v34H40zM166 100h34v26h-34z" className="fill-primary/25" />
  </>
);

const DESENHOS = [FACHADA, CORTE, PLANTA];

/** Só decoração: varia com o código para distinguir os cartões, e não diz nada sobre a obra. */
export function DesenhoDoProjeto({ codigo }: { codigo: string }) {
  const soma = [...codigo].reduce((total, letra) => total + letra.charCodeAt(0), 0);
  return (
    <svg
      aria-hidden
      viewBox="0 0 240 160"
      strokeWidth={1.6}
      strokeLinejoin="round"
      className="h-39 w-full bg-selected fill-none stroke-primary-strong py-3.5"
    >
      {DESENHOS[soma % DESENHOS.length]}
    </svg>
  );
}
