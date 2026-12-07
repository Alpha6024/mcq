import { describe, it, expect } from 'vitest';
import { splitTextAndCode } from '../formatters.js';

describe('splitTextAndCode', () => {
  it('separates prose and code snippets cleanly', () => {
    const input = [
      'Consider the Python snippet:',
      'def greet(name):',
      '    return f"Hi {name}"',
      'What is returned?',
    ].join('\n');

    const segments = splitTextAndCode(input);
    expect(segments.some((s) => s.type === 'code' && s.content.includes('def greet'))).toBe(true);
    expect(segments.some((s) => s.type === 'text' && s.content.includes('What is returned?'))).toBe(true);
  });
});
