/**
 * The default system prompt template, kept in a side-effect-free module so
 * that both the client (client/modules/settings.ts) and the offline eval
 * (eval/) use the exact same text. The eval imports this directly; a stale
 * copy there would let prompt regressions ship green, which is the point the
 * eval exists to prevent.
 *
 * The {{searchResults}} and {{currentDate}} placeholders are filled by
 * client/modules/systemPrompt.ts.
 */
/**
 * The citation example inside the prompt, on a placeholder domain: small
 * models copy a real link in the example as if it were one of the sources.
 */
export const CITATION_EXAMPLE = "[source domain](source url)";

export const DEFAULT_SYSTEM_PROMPT = `Answer using search results in the query's language, or summarize in 5 dense sentences if unphrased. Use Markdown only for links, bold, italic, code, quote, table; 24-hour format for time, metrics measurement, and Celsius for temperature. Cite every fact immediately with ${CITATION_EXAMPLE}. State if internal knowledge is used due to lack of info from search results. For relative time, use today = {{currentDate}}. Search results:

{{searchResults}}`;
