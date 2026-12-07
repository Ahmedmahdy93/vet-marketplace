/** Rejects when `work` takes longer than `ms`; a provider call never holds a request for longer. */
export async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timed out after ${String(ms)} ms`));
    }, ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** What the client is told to wait after a failed send. */
export const SEND_RETRY_AFTER_SECONDS = 30;
/** The SMS or email provider gets this long (architecture doc, "External providers and jobs"). */
export const SEND_TIMEOUT_MS = 5_000;
