/**
 * Converts Markdown-formatted text into clean, readable plain text
 * without raw syntax symbols while preserving line breaks and structure.
 */
export function stripMarkdown(input: string): string {
  if (!input) return '';

  let text = input.replace(/\r\n/g, '\n');

  // Remove fenced code block markers while preserving inner code lines
  text = text.replace(/```[^\n]*\n?([\s\S]*?)```/g, '$1');
  // Strip any unclosed trailing fence while streaming
  text = text.replace(/```[^\n]*\n?/g, '');

  // Convert images ![alt](url) -> alt
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');

  // Convert links [label](url) -> label
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

  // Remove horizontal rules
  text = text.replace(/^[ \t]*([-*_]){3,}[ \t]*$/gm, '');

  // Remove ATX heading markers (#, ##, ###, ...)
  text = text.replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, '');

  // Remove blockquote markers (>)
  text = text.replace(/^[ \t]*>[ \t]?/gm, '');

  // Normalize unordered list markers (-, *, +) to a clean bullet
  text = text.replace(/^([ \t]*)[-*+][ \t]+/gm, '$1• ');

  // Remove inline code backticks
  text = text.replace(/`([^`]*)`/g, '$1');
  text = text.replace(/`/g, '');

  // Remove bold/italic emphasis markers (keep underscores inside words/identifiers)
  text = text.replace(/\*\*\*([\s\S]+?)\*\*\*/g, '$1');
  text = text.replace(/\*\*([\s\S]+?)\*\*/g, '$1');
  text = text.replace(/___([\s\S]+?)___/g, '$1');
  text = text.replace(/__([\s\S]+?)__/g, '$1');
  text = text.replace(/~~([\s\S]+?)~~/g, '$1');
  text = text.replace(/(?<!\w)\*([^\s*](?:[\s\S]*?[^\s*])?)\*(?!\w)/g, '$1');
  text = text.replace(/(?<!\w)_([^\s_](?:[\s\S]*?[^\s_])?)_(?!\w)/g, '$1');

  // Strip dangling emphasis tokens (e.g., partial chunks during live streaming)
  text = text.replace(/\*\*/g, '');
  text = text.replace(/~~/g, '');

  // Unescape common backslash-escaped markdown characters
  text = text.replace(/\\([\\`*_{}[\]()#+\-.!>~])/g, '$1');

  // Collapse excessive blank lines
  text = text.replace(/\n{3,}/g, '\n\n');

  return text;
}
