/** Asks once more, after a short pause, when the first answer was a server error or never arrived. A 4xx (a stale sign-in, no access) is final and is returned as it is. */
export async function withOneRetry(ask: () => Promise<Response>, pauseMs = 500): Promise<Response> {
  try {
    const first = await ask();
    if (first.status < 500) return first;
  } catch { /* a network error: ask again below */ }
  await new Promise((resolve) => setTimeout(resolve, pauseMs));
  return ask();
}
