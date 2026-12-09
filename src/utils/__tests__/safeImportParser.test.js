import { describe, it, expect } from 'vitest';
import {
  parseSafeImportText,
  validateCollectionNameInput,
  slugifyCollectionName,
} from '../safeImportParser.js';

describe('safeImportParser', () => {
  it('validates collection names and slugifies display names safely', () => {
    expect(validateCollectionNameInput('java_programming')).toBe('');
    expect(validateCollectionNameInput('credit_1')).toBe('');
    expect(validateCollectionNameInput('Java Programming')).not.toBe('');
    expect(validateCollectionNameInput('credits')).not.toBe('');
    expect(validateCollectionNameInput('test_history')).not.toBe('');
    expect(validateCollectionNameInput('questions')).not.toBe('');

    expect(slugifyCollectionName('Java Programming 101')).toBe('java_programming_101');
  });

  it('parses direct JSON arrays and static insertMany wrappers without eval', () => {
    const snippet = `
      use("mcq");
      db.createCollection("java_programming");
      db.java_programming.insertMany([
        {
          questionNumber: 1,
          question: "What is Java?",
          options: [
            { key: "A", text: "Language" },
            { key: "B", text: "OS" }
          ],
          correctAnswer: "A",
          explanation: "High-level language."
        },
        {
          questionNumber: 2,
          question: "What is Java?",
          options: [
            { key: "A", text: "Language" },
            { key: "B", text: "Browser" }
          ],
          correctAnswer: "A",
        }
      ]);
    `;

    const res = parseSafeImportText(snippet);
    expect(res.ok).toBe(true);
    expect(res.questions).toHaveLength(2);
    // Duplicate wording with distinct questionNumbers is preserved
    expect(res.duplicateQuestionNumbers).toEqual([]);
  });

  it('flags duplicate questionNumbers within a batch and rejects destructive commands', () => {
    const dupRes = parseSafeImportText(
      JSON.stringify([
        { questionNumber: 1, question: 'Q1?' },
        { questionNumber: 1, question: 'Q1 again?' },
      ])
    );
    expect(dupRes.ok).toBe(true);
    expect(dupRes.duplicateQuestionNumbers).toEqual([1]);

    const unsafe1 = parseSafeImportText('db.credit_1.drop()');
    expect(unsafe1.ok).toBe(false);

    const unsafe2 = parseSafeImportText('db.credit_1.deleteMany({})');
    expect(unsafe2.ok).toBe(false);

    const unsafe3 = parseSafeImportText('eval("process.exit(1)")');
    expect(unsafe3.ok).toBe(false);
  });
});
