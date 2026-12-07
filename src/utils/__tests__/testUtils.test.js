import { describe, it, expect } from 'vitest';
import { buildTestQuestions, evaluateTestAttempt } from '../testUtils.js';

const sampleBank = [
  {
    id: 'q1',
    credit: 1,
    questionNumber: 1,
    questionText: 'Q1',
    options: [
      { id: 'A', text: '1' },
      { id: 'B', text: '2' },
      { id: 'C', text: '3' },
      { id: 'D', text: '4' },
    ],
    correctOption: 'B',
  },
  {
    id: 'q2',
    credit: 2,
    questionNumber: 1,
    questionText: 'Q2',
    options: [
      { id: 'A', text: '1' },
      { id: 'B', text: '2' },
      { id: 'C', text: '3' },
      { id: 'D', text: '4' },
    ],
    correctOption: 'A',
  },
  {
    id: 'q3',
    credit: 3,
    questionNumber: 1,
    questionText: 'Q3',
    options: [
      { id: 'A', text: '1' },
      { id: 'B', text: '2' },
      { id: 'C', text: '3' },
      { id: 'D', text: '4' },
    ],
    correctOption: 'C',
  },
];

describe('testUtils', () => {
  it('filters questions accurately in Mode A (individual credit)', () => {
    const credit2 = buildTestQuestions(sampleBank, { mode: 'credit', credit: 2 });
    expect(credit2).toHaveLength(1);
    expect(credit2[0].id).toBe('q2');
  });

  it('includes all unique questions once in Mode B (mixed)', () => {
    const mixed = buildTestQuestions(sampleBank, { mode: 'mixed' });
    expect(mixed).toHaveLength(3);
    const ids = new Set(mixed.map((q) => q.id));
    expect(ids.size).toBe(3);
  });

  it('evaluates correct, wrong, unanswered, marks, and percentage accurately', () => {
    const result = evaluateTestAttempt(sampleBank, {
      q1: 'B', // correct
      q2: 'D', // wrong (correct is A)
      // q3 unanswered
    });

    expect(result.totalQuestions).toBe(3);
    expect(result.correctCount).toBe(1);
    expect(result.wrongCount).toBe(1);
    expect(result.unansweredCount).toBe(1);
    expect(result.marks).toBe(1);
    expect(result.percentage).toBe(33.33);
    expect(result.wrongAndUnansweredItems).toHaveLength(2);
  });
});
