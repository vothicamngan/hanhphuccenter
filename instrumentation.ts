export async function register() {
  if (process.env.NEXT_RUNTIME === "edge") return;
  const { updateSchema } = await import("./scripts/init-mysql.mjs");
  await updateSchema();
}
