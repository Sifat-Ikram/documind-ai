/**
 * Default answer language, used when the request does not name one.
 * Banglish (Bengali typed with Latin letters) must count as Bengali.
 */
export const REQUEST_LANGUAGE =
  "the language of the user's request: Bengali for a request in Bengali or in Banglish (Bengali written with Latin letters), English for a request in English";

/**
 * One prompt line that fixes the answer language.
 * `verb` is what the model does, for example "Reply", "Answer" or "Write the document".
 */
export function languageRule(
  language: string | undefined,
  options: { verb?: string } = {},
): string {
  const verb = options.verb ?? 'Reply';
  if (language) return `- ${verb} in ${language}.`;
  return `- ${verb} in ${REQUEST_LANGUAGE}. Do not switch language on your own.`;
}
