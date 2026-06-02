import axios from 'axios';

/**
 * Custom wrapper around axios that handles rate limiting (HTTP 429)
 * by retrying with exponential backoff, respecting the Retry-After header.
 */
export async function axiosWithRetry(config, maxRetries = 5, initialDelayMs = 3000) {
  let retries = 0;
  while (true) {
    try {
      return await axios(config);
    } catch (error) {
      const status = error.response ? error.response.status : null;

      // Retry on 429 rate limit or 5xx server errors
      if ((status === 429 || (status >= 500 && status <= 504)) && retries < maxRetries) {
        retries++;

        // Respect Retry-After header if the server provides one (OpenRouter does this)
        let delay;
        const retryAfterHeader = error.response?.headers?.['retry-after'];
        if (retryAfterHeader) {
          const retryAfterSeconds = parseFloat(retryAfterHeader);
          if (!isNaN(retryAfterSeconds)) {
            // Add a 500ms buffer on top of the server-mandated wait time
            delay = (retryAfterSeconds * 1000) + 500;
            console.warn(`[HTTP Client] Rate limited (429). Server requests ${retryAfterSeconds}s wait. Retrying ${retries}/${maxRetries} after ${Math.round(delay)}ms...`);
          }
        }

        if (!delay) {
          // Exponential backoff fallback with jitter, capped at 60s
          delay = Math.min(initialDelayMs * Math.pow(2, retries - 1) + Math.random() * 1000, 60000);
          console.warn(`[HTTP Client] Request failed (${status}). Retrying ${retries}/${maxRetries} after ${Math.round(delay)}ms (backoff)...`);
        }

        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }

      // Surface a clean, readable error message for 429s that exhaust retries
      if (status === 429) {
        const err = new Error(`AI API rate limit exceeded after ${maxRetries} retries. Please wait a moment and try again.`);
        err.status = 429;
        throw err;
      }

      throw error;
    }
  }
}
