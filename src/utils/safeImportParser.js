const UNSAFE_COMMAND_RE =
  /\b(dropDatabase|drop|deleteOne|deleteMany|updateOne|updateMany|replaceOne|findOneAndDelete|findOneAndUpdate|remove|runCommand|eval|Function|require|import)\s*\(/i;

const RESERVED_NAMES = new Set([
  'credits',
  'questions',
  'questions_backup',
  'test_history',
  'admin_sessions',
  'admin_audit_logs',
]);

export function validateCollectionNameInput(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) return 'Collection name is required.';
  if (RESERVED_NAMES.has(trimmed) || trimmed.startsWith('system.')) {
    return `"${trimmed}" is a reserved system collection name.`;
  }
  if (!/^[a-z][a-z0-9_]{1,49}$/.test(trimmed)) {
    return 'Must start with a lowercase letter and use only lowercase letters, numbers, and underscores (2-50 chars).';
  }
  return '';
}

export function slugifyCollectionName(displayName) {
  return String(displayName || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^(\d)/, 'bank_$1')
    .slice(0, 48);
}

/**
 * Normalize JS-like unquoted keys and trailing commas into strict JSON
 * without ever using eval() or Function().
 */
function normalizeStaticObjectLiteralsToJson(arraySource) {
  let out = '';
  let i = 0;
  let inString = false;
  let quoteChar = '';

  while (i < arraySource.length) {
    const ch = arraySource[i];

    if (inString) {
      if (ch === '\\' && i + 1 < arraySource.length) {
        const next = arraySource[i + 1];
        if (quoteChar === "'" && next === "'") {
          out += "'";
          i += 2;
          continue;
        }
        out += ch + next;
        i += 2;
        continue;
      }
      if (ch === quoteChar) {
        out += '"';
        inString = false;
        quoteChar = '';
        i += 1;
        continue;
      }
      if (quoteChar === "'" && ch === '"') {
        out += '\\"';
        i += 1;
        continue;
      }
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'") {
      inString = true;
      quoteChar = ch;
      out += '"';
      i += 1;
      continue;
    }

    // Strip single-line // comments outside strings
    if (ch === '/' && arraySource[i + 1] === '/') {
      while (i < arraySource.length && arraySource[i] !== '\n') i += 1;
      continue;
    }

    // Quote unquoted object keys: { key: ... } or , key: ...
    if (ch === '{' || ch === ',') {
      out += ch;
      i += 1;
      while (i < arraySource.length && /\s/.test(arraySource[i])) {
        out += arraySource[i];
        i += 1;
      }
      const keyMatch = arraySource.slice(i).match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:/);
      if (keyMatch) {
        out += `"${keyMatch[1]}"`;
        i += keyMatch[1].length;
      }
      continue;
    }

    out += ch;
    i += 1;
  }

  // Remove trailing commas before } or ]
  return out.replace(/,\s*([}\]])/g, '$1');
}

/**
 * Safely parse pasted JSON array OR a static `db.<col>.insertMany([...])` snippet
 * into a validated JSON array without executing any JavaScript or shell commands.
 */
export function parseSafeImportText(rawText) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Paste a JSON array or insertMany([...]) snippet to import.', questions: [] };
  }

  if (UNSAFE_COMMAND_RE.test(trimmed)) {
    return {
      ok: false,
      error:
        'Rejected: Destructive or arbitrary commands (drop, delete, update, eval, etc.) are not allowed.',
      questions: [],
    };
  }

  if (/=>|\bfunction\b/.test(trimmed)) {
    return {
      ok: false,
      error: 'Rejected: JavaScript functions are not permitted in import data.',
      questions: [],
    };
  }

  let candidateArrayText = trimmed;

  // If pasted in MongoDB insertMany wrapper format (optionally preceded by use(...) / createCollection(...))
  if (!trimmed.startsWith('[')) {
    const insertMatch = trimmed.match(/insertMany\s*\(\s*(\[[\s\S]*\])\s*\)/);
    if (!insertMatch) {
      return {
        ok: false,
        error:
          'Format not recognized. Paste a JSON array `[ { ... } ]` or a `db.<collection>.insertMany([ ... ])` block.',
        questions: [],
      };
    }
    candidateArrayText = insertMatch[1];
  }

  let parsed = null;
  try {
    parsed = JSON.parse(candidateArrayText);
  } catch {
    try {
      const normalizedJson = normalizeStaticObjectLiteralsToJson(candidateArrayText);
      parsed = JSON.parse(normalizedJson);
    } catch (err) {
      return {
        ok: false,
        error: `Invalid JSON syntax: ${err?.message || 'Unable to parse array.'}`,
        questions: [],
      };
    }
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    return {
      ok: false,
      error: 'Import data must contain a non-empty array of question objects.',
      questions: [],
    };
  }

  // Local pre-check for duplicate question numbers
  const seenNums = new Set();
  const duplicateNums = [];
  for (const item of parsed) {
    const num = Number(item?.questionNumber);
    if (Number.isInteger(num) && num > 0) {
      if (seenNums.has(num)) duplicateNums.push(num);
      seenNums.add(num);
    }
  }

  return {
    ok: true,
    error: '',
    questions: parsed,
    duplicateQuestionNumbers: Array.from(new Set(duplicateNums)),
  };
}
