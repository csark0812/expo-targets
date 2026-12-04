/**
 * Minimal Ruby block reader for Podfiles.
 *
 * Every Podfile edit needs "where does this `do … end` close?". Counting
 * keywords on raw text is wrong in two common ways: our own fence comments
 * (`# [expo-targets-*-end]`) contain the word `end`, and modifier conditionals
 * (`use_frameworks! … if ENV['X']`) contain `if` without a matching `end`.
 * So keywords are counted on a masked copy where comments and string bodies are
 * blanked out (same length, so indices still line up), and `if` / `unless` /
 * `while` / `until` only open a block when they start a statement.
 */

export interface RubyBlock {
  /** Index of the first character of the opening line's keyword (`target`). */
  start: number;
  /** Index just past the closing `end`. */
  end: number;
}

export interface TargetBlock extends RubyBlock {
  name: string;
  /** Index just past the opening `do`. */
  bodyStart: number;
  /** Index where the closing `end` keyword begins. */
  bodyEnd: number;
  /** Number of enclosing `target` blocks (0 = top level). */
  depth: number;
}

const QUOTES = new Set(["'", '"', '`']);

/** One masked step inside a string literal opened by `quote`. */
function maskInString(
  line: string,
  i: number,
  quote: string
): { text: string; next: number; quote: string | null } {
  const ch = line[i];
  if (ch === '\\') {
    const width = Math.min(2, line.length - i);
    return { text: ' '.repeat(width), next: i + width, quote };
  }
  if (ch === quote) {
    return { text: ch, next: i + 1, quote: null };
  }
  return { text: ' ', next: i + 1, quote };
}

/**
 * Mask one line. Podfile strings are single-line, so state resets per line;
 * that also keeps one stray quote (e.g. in a regex literal) from masking the
 * rest of the file.
 */
function maskLine(line: string): string {
  let out = '';
  let quote: string | null = null;
  let i = 0;
  while (i < line.length) {
    if (quote) {
      const step = maskInString(line, i, quote);
      out += step.text;
      i = step.next;
      quote = step.quote;
      continue;
    }
    const ch = line[i];
    if (ch === '#') {
      return out + ' '.repeat(line.length - i);
    }
    if (QUOTES.has(ch)) {
      quote = ch;
    }
    out += ch;
    i++;
  }
  return out;
}

/**
 * Blank out comments and the contents of string literals, keeping length and
 * newlines so offsets in the result match offsets in `source`.
 */
export function maskRuby(source: string): string {
  return source.split('\n').map(maskLine).join('\n');
}

const KEYWORD =
  /\b(do|end|if|unless|while|until|case|begin|def|class|module)\b/g;
const STATEMENT_ONLY = new Set(['if', 'unless', 'while', 'until']);

/** True when the keyword at `index` starts a statement (not a modifier). */
function startsStatement(masked: string, index: number): boolean {
  for (let i = index - 1; i >= 0; i--) {
    const ch = masked[i];
    if (ch === ' ' || ch === '\t') {
      continue;
    }
    // Line start, `;`, or an expression position such as `x = if …` / `(if …`.
    return ch === '\n' || ch === ';' || ch === '=' || ch === '(';
  }
  return true;
}

function opensBlock(masked: string, keyword: string, index: number): boolean {
  if (keyword === 'end') {
    return false;
  }
  return !STATEMENT_ONLY.has(keyword) || startsStatement(masked, index);
}

/**
 * Index just past the `end` closing the block whose opener ends at
 * `afterOpenIndex`, or -1. Pass the masked source from {@link maskRuby}.
 */
export function findBlockEnd(masked: string, afterOpenIndex: number): number {
  const regex = new RegExp(KEYWORD.source, 'g');
  regex.lastIndex = afterOpenIndex;
  let depth = 1;
  for (let m = regex.exec(masked); m; m = regex.exec(masked)) {
    // `do` after `while`/`until` on the same line is part of that loop header.
    if (m[1] === 'end') {
      depth--;
      if (depth === 0) {
        return m.index + m[0].length;
      }
    } else if (opensBlock(masked, m[1], m.index) && !isLoopDo(masked, m)) {
      depth++;
    }
  }
  return -1;
}

/** `while cond do` opens one block, not two. */
function isLoopDo(masked: string, m: RegExpExecArray): boolean {
  if (m[1] !== 'do') {
    return false;
  }
  const lineStart = masked.lastIndexOf('\n', m.index) + 1;
  return /^\s*(while|until)\b/.test(masked.slice(lineStart, m.index));
}

const TARGET_OPEN = /\btarget\s+(['"])([^'"]+)\1\s+do\b/g;

/** Every `target 'Name' do … end` block, in source order, with nesting depth. */
export function listTargetBlocks(source: string): TargetBlock[] {
  const masked = maskRuby(source);
  const blocks: TargetBlock[] = [];
  // Match on the raw source (names live inside quotes), but only accept
  // openers whose `target` keyword survives masking (not in a comment/string).
  const regex = new RegExp(TARGET_OPEN.source, 'g');
  for (let m = regex.exec(source); m; m = regex.exec(source)) {
    if (masked.slice(m.index, m.index + 'target'.length) !== 'target') {
      continue;
    }
    const bodyStart = m.index + m[0].length;
    const end = findBlockEnd(masked, bodyStart);
    if (end === -1) {
      continue;
    }
    blocks.push({
      name: m[2],
      start: m.index,
      bodyStart,
      bodyEnd: end - 'end'.length,
      end,
      depth: 0,
    });
  }
  for (const block of blocks) {
    block.depth = blocks.filter(
      (outer) =>
        outer !== block && outer.start < block.start && outer.end >= block.end
    ).length;
  }
  return blocks;
}

/** The `target 'name' do … end` block, or undefined. */
export function findTargetBlock(
  source: string,
  name: string
): TargetBlock | undefined {
  return listTargetBlocks(source).find((b) => b.name === name);
}

/**
 * Index just past the `end` that closes the first `<opener> do` (e.g.
 * `post_install do |installer|`), or -1.
 */
export function findDoBlockEnd(source: string, opener: string): RubyBlock {
  const masked = maskRuby(source);
  const start = masked.indexOf(opener);
  if (start === -1) {
    return { start: -1, end: -1 };
  }
  const doIndex = masked.indexOf(' do', start);
  if (doIndex === -1) {
    return { start, end: -1 };
  }
  return { start, end: findBlockEnd(masked, doIndex + ' do'.length) };
}
