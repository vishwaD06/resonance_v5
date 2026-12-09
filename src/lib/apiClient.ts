export async function postApiJson<T>(
  url: string,
  token: string,
  body: unknown,
  options?: {
    timeoutMs?: number;
    fallbackError?: string;
    retries?: number;
  },
): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? 25000;
  const fallbackError = options?.fallbackError ?? 'Request failed.';
  const maxRetries = options?.retries ?? 4;
  const retryDelaysMs = [1500, 2500, 3500, 4500];

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

      const rawText = await res.text();
      const trimmed = rawText.trimStart();
      const isHtmlResponse =
        trimmed.startsWith('<!') ||
        trimmed.startsWith('<html') ||
        trimmed.startsWith('<HTML') ||
        (res.headers.get('content-type') || '').includes('text/html');

      if (
        (isHtmlResponse || res.status === 502 || res.status === 503 || res.status === 504) &&
        !rawText.includes('__cookie_check') &&
        res.status !== 404 &&
        attempt < maxRetries
      ) {
        await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt] ?? 3000));
        continue;
      }

      if (isHtmlResponse) {
        if (rawText.includes('__cookie_check') || rawText.includes('_aistudio-iframe')) {
          throw new Error(
            'Browser session cookies are blocked or expired for this hosted preview. Please open the link in Chrome/Safari (not an in-app browser) and reload.',
          );
        }
        if (res.status === 404) {
          throw new Error(
            'The backend API route was not found on this deployment. Make sure the full-stack server is deployed (npm start) and not static hosting only.',
          );
        }
        throw new Error('The API server is warming up. Please try clicking again in a few seconds.');
      }

      let parsed: Record<string, unknown> = {};
      if (trimmed.length > 0) {
        try {
          parsed = JSON.parse(trimmed) as Record<string, unknown>;
        } catch {
          throw new Error(res.ok ? 'Received an invalid JSON response from the server.' : fallbackError);
        }
      }

      if (!res.ok) {
        const message =
          typeof parsed.error === 'string' && parsed.error.trim() ? parsed.error : fallbackError;
        throw new Error(message);
      }

      return parsed as T;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(fallbackError);
      const isRetryableNetwork =
        attempt < maxRetries &&
        (lastError.name === 'TypeError' ||
          lastError.name === 'TimeoutError' ||
          /failed to fetch|network|timed out/i.test(lastError.message));
      if (isRetryableNetwork) {
        await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt] ?? 3000));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError ?? new Error(fallbackError);
}
