/**
 * Generate a unique ID safe for offline browser use.
 */
export function generateId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Format an ISO timestamp into a concise local date/time string.
 */
export function formatDateTime(isoString) {
  if (!isoString) return '—';
  try {
    const date = new Date(isoString);
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return isoString;
  }
}

/**
 * Split text into normal prose segments and fenced/detected code segments
 * so code snippets preserve indentation and monospace styling.
 */
export function splitTextAndCode(text) {
  if (!text) return [];
  const normalized = text.replace(/\r\n/g, '\n');

  // First honor explicit triple-backtick code fences if present
  const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  const parts = [];
  let lastIndex = 0;
  let match;

  while ((match = fenceRegex.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      parts.push(...splitIndentedCodeBlocks(normalized.slice(lastIndex, match.index)));
    }
    parts.push({ type: 'code', language: match[1] || '', content: match[2].replace(/\n$/, '') });
    lastIndex = fenceRegex.lastIndex;
  }

  if (lastIndex < normalized.length) {
    parts.push(...splitIndentedCodeBlocks(normalized.slice(lastIndex)));
  }

  return parts.filter((part) => part.content.trim().length > 0);
}

const CODE_LINE_HINT =
  /^(\s{2,}|\t|#include|import\s+|from\s+\S+\s+import|def\s+|class\s+|function\s+|const\s+|let\s+|var\s+|public\s+|private\s+|static\s+|int\s+|float\s+|char\s+|void\s+|return\b|printf\s*\(|console\.log|System\.out|SELECT\s+|INSERT\s+|UPDATE\s+|DELETE\s+|CREATE\s+TABLE|for\s*\(|while\s*\(|if\s*\(|else\s*\{|\{|\};?$|<[a-zA-Z/][^>]*>)/;

function splitIndentedCodeBlocks(chunk) {
  const lines = chunk.split('\n');
  const segments = [];
  let currentType = null;
  let buffer = [];

  const flush = () => {
    if (buffer.length > 0) {
      segments.push({ type: currentType, content: buffer.join('\n') });
      buffer = [];
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    const isCodeLike =
      trimmed.length > 0 &&
      (CODE_LINE_HINT.test(line) ||
        (/[;{}()[\]=<>]/.test(trimmed) && (line.startsWith('  ') || line.startsWith('\t'))));

    // Keep blank lines inside an active code block if the next non-empty line is also code
    if (trimmed.length === 0 && currentType === 'code') {
      const nextLine = lines[i + 1];
      if (nextLine && CODE_LINE_HINT.test(nextLine)) {
        buffer.push(line);
        continue;
      }
    }

    const nextType = isCodeLike ? 'code' : 'text';
    if (currentType && currentType !== nextType) {
      flush();
    }
    currentType = nextType;
    buffer.push(line);
  }
  flush();

  // Only render as a code block if it looks genuinely multi-token code (or >=2 lines or strong syntax)
  return segments.map((seg) => {
    if (seg.type === 'code') {
      const lineCount = seg.content.split('\n').length;
      const hasStrongCodeSyntax =
        /[;{}]|\b(def|class|function|printf|console\.log|SELECT|import|#include)\b/.test(seg.content);
      if (lineCount === 1 && !hasStrongCodeSyntax) {
        return { type: 'text', content: seg.content };
      }
    }
    return seg;
  });
}
