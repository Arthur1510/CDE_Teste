export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { reservarPastaLocal, validarAmbiente } = await import("@/infra/container");
    validarAmbiente();
    await reservarPastaLocal();
  }
}
