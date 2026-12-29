// One call to the OpenAI Responses API with a fixed JSON schema for the answer.
// Direct fetch, no SDK. Server-side only, the key never reaches the client.
import { AI_MODEL, OPENAI_KEY } from './config';

export type AiInput =
  | { type: 'input_text'; text: string }
  | { type: 'input_file'; filename: string; file_data: string };

/** Throws with a German message that can be shown as is. */
export async function askAi(options: {
  instructions: string; input: AiInput[]; schemaName: string; schema: Record<string, unknown>; maxOutputTokens: number;
}): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { authorization: `Bearer ${OPENAI_KEY}`, 'content-type': 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(55_000), // the route itself ends after 60 s
      body: JSON.stringify({
        model: AI_MODEL,
        store: false,
        instructions: options.instructions,
        input: [{ role: 'user', content: options.input }],
        reasoning: { effort: 'low' },
        max_output_tokens: options.maxOutputTokens,
        text: { format: { type: 'json_schema', name: options.schemaName, strict: true, schema: options.schema } },
      }),
    });
  } catch {
    throw new Error('Die KI-Erkennung hat nicht rechtzeitig geantwortet. Bitte erneut versuchen.');
  }
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new Error(errorMessage(response.status, json?.error?.code));
  if (json?.status === 'incomplete') throw new Error('Die Antwort beim Auslesen war unvollständig. Bitte eine kleinere Datei versuchen.');
  const parts = ((json?.output || []) as { type?: string; content?: { type?: string; text?: string }[] }[])
    .filter((item) => item.type === 'message').flatMap((item) => item.content || []);
  const text = parts.filter((part) => part.type === 'output_text').map((part) => part.text || '').join('');
  try { return JSON.parse(text); } catch { throw new Error('Die Datei konnte nicht ausgelesen werden. Bitte erneut versuchen.'); }
}

function errorMessage(status: number, code?: string): string {
  if (status === 401) return 'Der OpenAI-Key ist ungültig. Bitte OPENAI_API_KEY prüfen.';
  if (code === 'insufficient_quota' || status === 402) return 'Das OpenAI-Guthaben ist aufgebraucht. Bitte im OpenAI-Konto aufladen.';
  if (status === 429) return 'Zu viele Anfragen an OpenAI. Bitte in einer Minute erneut versuchen.';
  if (status === 403 || status === 404) return `Der OpenAI-Key hat keinen Zugriff auf ${AI_MODEL}.`;
  return `Die KI-Erkennung ist gerade nicht verfügbar (OpenAI ${status}).`;
}
