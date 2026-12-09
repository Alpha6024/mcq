/**
 * Dynamically build a ready-to-copy AI prompt for converting a question-bank PDF
 * into an executable MongoDB shell query matching the application's schema.
 */
export function buildPdfImportPrompt({
  creditName = '',
  collectionName = '',
  description = '',
} = {}) {
  const cleanCredit = String(creditName || '').trim() || '[CREDIT_NAME]';
  const cleanCollection = String(collectionName || '').trim() || '[COLLECTION_NAME]';
  const cleanDescription = String(description || '').trim();

  const subjectLine = cleanDescription
    ? `\nSubject / Description: ${cleanDescription}`
    : '';

  return `I have attached a PDF containing multiple-choice questions (MCQs).

Your task is to extract ALL questions from the attached PDF and convert them into a complete, executable MongoDB shell query.

Database: mcq
Collection: ${cleanCollection}
Credit Name: ${cleanCredit}${subjectLine}

Requirements:

1. Extract every question from the PDF. Do not skip any questions.
2. Preserve the original question wording.
3. Extract all options and maintain their correct association with each question.
4. Identify the correct answer accurately from the provided PDF.
5. Preserve code snippets, tables, special characters, and relevant question content.
6. If a question contains an image, do not invent its contents. Clearly flag it for manual review if it cannot be represented accurately.
7. Retain duplicate questions. Do not remove duplicates.
8. Assign sequential questionNumber values.
9. Include an explanation field when the PDF provides one. Do not invent explanations.
10. Flag uncertain questions or answers using needsReview: true and explain the uncertainty in reviewNote.
11. Do not silently guess missing answers.

Use this document structure:

{
  questionNumber: 1,
  question: "Question text",
  options: [
    { key: "A", text: "Option A" },
    { key: "B", text: "Option B" },
    { key: "C", text: "Option C" },
    { key: "D", text: "Option D" }
  ],
  correctAnswer: "A",
  explanation: "",
  needsReview: false,
  reviewNote: ""
}

Output requirements:

- Return the complete MongoDB shell query in one code block.
- Use \`use("mcq")\`.
- Create the specified collection only if it does not already exist.
- Insert all extracted questions using insertMany().
- Escape quotation marks, backslashes, and special characters correctly.
- Ensure the query is syntactically valid and executable in MongoDB Compass or mongosh.
- Do not use Python, external APIs, eval, or unsupported MongoDB commands.
- Do not omit questions to shorten the response. If the output is too large, split it into clearly numbered consecutive parts while preserving one complete insertMany operation.

Before returning the query, verify the question count and the structure of every question.`;
}
