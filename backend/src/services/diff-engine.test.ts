/**
 * Unit tests for Diff Engine.
 *
 * Requirements: 5.2, 5.3, 5.4
 */

import { describe, it, expect } from 'vitest';
import { computeDiff } from './diff-engine.js';

describe('DiffEngine - computeDiff', () => {
  it('returns empty lines and zero summary when both texts are empty', () => {
    const result = computeDiff('', '');
    expect(result.lines).toEqual([]);
    expect(result.summary).toEqual({ totalAdded: 0, totalRemoved: 0, totalModified: 0 });
  });

  it('returns all lines as added when baseline is empty', () => {
    const result = computeDiff('', 'line1\nline2\n');
    expect(result.lines).toHaveLength(2);
    expect(result.lines.every(l => l.type === 'added')).toBe(true);
    expect(result.summary.totalAdded).toBe(2);
    expect(result.summary.totalRemoved).toBe(0);
    expect(result.summary.totalModified).toBe(0);
  });

  it('returns all lines as removed when current is empty', () => {
    const result = computeDiff('line1\nline2\n', '');
    expect(result.lines).toHaveLength(2);
    expect(result.lines.every(l => l.type === 'removed')).toBe(true);
    expect(result.summary.totalRemoved).toBe(2);
    expect(result.summary.totalAdded).toBe(0);
    expect(result.summary.totalModified).toBe(0);
  });

  it('returns all lines as unchanged when both texts are identical', () => {
    const text = 'hello\nworld\n';
    const result = computeDiff(text, text);
    expect(result.lines).toHaveLength(2);
    expect(result.lines.every(l => l.type === 'unchanged')).toBe(true);
    expect(result.summary).toEqual({ totalAdded: 0, totalRemoved: 0, totalModified: 0 });
  });

  it('detects modified lines when removed and added blocks have equal size', () => {
    const baseline = 'line1\noriginal\nline3\n';
    const current = 'line1\nmodified\nline3\n';
    const result = computeDiff(baseline, current);

    const modifiedLines = result.lines.filter(l => l.type === 'modified');
    expect(modifiedLines).toHaveLength(1);
    expect(modifiedLines[0].content).toBe('modified');
    expect(result.summary.totalModified).toBe(1);
  });

  it('keeps separate added/removed when block sizes differ', () => {
    const baseline = 'line1\nline2\n';
    const current = 'line1\nnewA\nnewB\nnewC\n';
    const result = computeDiff(baseline, current);

    // line2 removed, newA/newB/newC added (sizes differ: 1 vs 3)
    const removedLines = result.lines.filter(l => l.type === 'removed');
    const addedLines = result.lines.filter(l => l.type === 'added');
    expect(removedLines.length).toBeGreaterThan(0);
    expect(addedLines.length).toBeGreaterThan(0);
    expect(result.summary.totalModified).toBe(0);
  });

  it('assigns sequential line numbers', () => {
    const baseline = 'a\nb\nc\n';
    const current = 'a\nB\nc\n';
    const result = computeDiff(baseline, current);

    for (let i = 0; i < result.lines.length; i++) {
      expect(result.lines[i].lineNumber).toBe(i + 1);
    }
  });

  it('is deterministic - same inputs produce same outputs', () => {
    const baseline = 'foo\nbar\nbaz\n';
    const current = 'foo\nqux\nbaz\n';
    const result1 = computeDiff(baseline, current);
    const result2 = computeDiff(baseline, current);
    expect(result1).toEqual(result2);
  });

  it('summary counts match the actual classified lines', () => {
    const baseline = 'a\nb\nc\nd\n';
    const current = 'a\nB\ne\nf\n';
    const result = computeDiff(baseline, current);

    const added = result.lines.filter(l => l.type === 'added').length;
    const removed = result.lines.filter(l => l.type === 'removed').length;
    const modified = result.lines.filter(l => l.type === 'modified').length;

    expect(result.summary.totalAdded).toBe(added);
    expect(result.summary.totalRemoved).toBe(removed);
    expect(result.summary.totalModified).toBe(modified);
  });
});
