const PATIENCE_MS = 10_000;

/** False if the server did not say so. Then its cookie is still in this browser. */
export async function signOutOf(swarm: string): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(PATIENCE_MS);
    return (await fetch(`/s/${swarm}/sign-out`, { method: 'POST', signal })).ok;
  } catch {
    return false;
  }
}
