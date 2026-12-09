import { describe, it, expect } from 'vitest';
import { buildPdfImportPrompt } from '../promptGenerator.js';

describe('buildPdfImportPrompt', () => {
  it('substitutes credit name, collection name, and optional subject dynamically', () => {
    const prompt = buildPdfImportPrompt({
      creditName: 'Java Programming',
      collectionName: 'java_programming',
      description: 'Core Java OOP and Collections',
    });

    expect(prompt).toContain('Database: mcq');
    expect(prompt).toContain('Collection: java_programming');
    expect(prompt).toContain('Credit Name: Java Programming');
    expect(prompt).toContain('Subject / Description: Core Java OOP and Collections');
    expect(prompt).toContain('use("mcq")');
    expect(prompt).toContain('insertMany()');
    expect(prompt).toContain('needsReview: false');
  });

  it('uses placeholders when inputs are blank', () => {
    const prompt = buildPdfImportPrompt();
    expect(prompt).toContain('Collection: [COLLECTION_NAME]');
    expect(prompt).toContain('Credit Name: [CREDIT_NAME]');
  });
});
