export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { reservarPastaLocal, servirArquivosLocais, validarAmbiente } = await import("@/infra/container");
    validarAmbiente();
    await reservarPastaLocal();
    await servirArquivosLocais();
  }
}
