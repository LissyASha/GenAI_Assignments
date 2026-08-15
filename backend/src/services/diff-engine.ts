/**
 * Diff Engine - Deterministic text diff operations.
 *
 * Uses the `diff` npm library for line-by-line text comparison.
 * Pure, deterministic, no LLM involvement.
 *
 * Requirements: 5.2, 5.3, 5.4
 */

import { diffLines } from 'diff';
import type { DiffLine, DiffResult, DiffSummary } from '../types/index.js';

/**
 * Computes a deterministic line-by-line diff between two text strings.
 *
 * The function uses the `diff` library's `diffLines` to compare text,
 * then maps the output to the DiffLine format with a heuristic for
 * detecting 'modified' lines (adjacent removed+added blocks of equal size).
 *
 * @param baselineText - The original/baseline text
 * @param currentText - The current/new text to compare against baseline
 * @returns A DiffResult containing classified lines and summary counts
 */
export function computeDiff(baselineText: string, currentText: string): DiffResult {
  const changes = diffLines(baselineText, currentText);

  const lines: DiffLine[] = [];
  let lineNumber = 1;

  for (let i = 0; i < changes.length; i++) {
    const change = changes[i];
    const changeLines = splitIntoLines(change.value);

    if (change.added) {
      // Check if this added block paired with the previous removed block forms a 'modified' pair
      // This is handled below in the removed block logic (look-ahead)
      for (const content of changeLines) {
        lines.push({ type: 'added', lineNumber, content });
        lineNumber++;
      }
    } else if (change.removed) {
      const nextChange = changes[i + 1];

      // Heuristic: if a removed block is immediately followed by an added block
      // of the same line count, classify them as 'modified'
      if (nextChange && nextChange.added) {
        const removedLines = splitIntoLines(change.value);
        const addedLines = splitIntoLines(nextChange.value);

        if (removedLines.length === addedLines.length) {
          // Classify as modified
          for (let j = 0; j < removedLines.length; j++) {
            lines.push({ type: 'modified', lineNumber, content: addedLines[j] });
            lineNumber++;
          }
          // Skip the next (added) change since we already consumed it
          i++;
        } else {
          // Different sizes — keep as separate removed + added
          for (const content of removedLines) {
            lines.push({ type: 'removed', lineNumber, content });
            lineNumber++;
          }
        }
      } else {
        // No following added block — plain removal
        for (const content of changeLines) {
          lines.push({ type: 'removed', lineNumber, content });
          lineNumber++;
        }
      }
    } else {
      // Unchanged lines
      for (const content of changeLines) {
        lines.push({ type: 'unchanged', lineNumber, content });
        lineNumber++;
      }
    }
  }

  const summary = computeSummary(lines);

  return { lines, summary };
}

/**
 * Splits a text value into individual lines, removing the trailing empty
 * string that results from a final newline character.
 */
function splitIntoLines(value: string): string[] {
  const parts = value.split('\n');
  // diffLines includes trailing newlines in each chunk, so the last split
  // element is always an empty string — remove it.
  if (parts.length > 0 && parts[parts.length - 1] === '') {
    parts.pop();
  }
  return parts;
}

/**
 * Computes summary counts from the classified diff lines.
 */
function computeSummary(lines: DiffLine[]): DiffSummary {
  let totalAdded = 0;
  let totalRemoved = 0;
  let totalModified = 0;

  for (const line of lines) {
    switch (line.type) {
      case 'added':
        totalAdded++;
        break;
      case 'removed':
        totalRemoved++;
        break;
      case 'modified':
        totalModified++;
        break;
    }
  }

  return { totalAdded, totalRemoved, totalModified };
}
