export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { getVerdicts } = await import("./lib/guard");
  void getVerdicts().catch((error) => {
    console.warn("verdict cache warm-up failed", error instanceof Error ? error.message : error);
  });
}
