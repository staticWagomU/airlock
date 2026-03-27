import { type InboxEntry, parseInboxLine } from "@symphony/shared";

/**
 * Parse inbox.txt content into InboxEntry array.
 * Skips empty lines, comment lines (starting with #), and processed lines (starting with checkmark or x).
 */
export function parseInbox(content: string): InboxEntry[] {
  const lines = content.split("\n");
  const entries: InboxEntry[] = [];

  for (const line of lines) {
    const trimmed = line.trim();

    // Skip empty lines
    if (trimmed === "") continue;

    // Skip comment lines
    if (trimmed.startsWith("#")) continue;

    // Skip processed lines (checkmark or x prefix)
    if (trimmed.startsWith("\u2713") || trimmed.startsWith("x ")) continue;

    entries.push(parseInboxLine(trimmed));
  }

  return entries;
}

/**
 * Mark a specific line as processed by prefixing it with a checkmark.
 */
export function markLineAsProcessed(
  content: string,
  lineIndex: number,
): string {
  const lines = content.split("\n");

  if (lineIndex < 0 || lineIndex >= lines.length) {
    throw new RangeError(
      `lineIndex ${lineIndex} is out of range (0-${lines.length - 1})`,
    );
  }

  lines[lineIndex] = `\u2713 ${lines[lineIndex]}`;
  return lines.join("\n");
}
