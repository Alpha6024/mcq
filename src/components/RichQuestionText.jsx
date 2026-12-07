import { splitTextAndCode } from '../utils/formatters.js';

export default function RichQuestionText({
  text,
  codeSnippet = '',
  images = [],
  questionImageUrl = '',
  compact = false,
}) {
  const segments = splitTextAndCode(text);
  const allImages = [];
  if (questionImageUrl) allImages.push(questionImageUrl);
  for (const img of images || []) {
    if (img && !allImages.includes(img)) {
      allImages.push(img);
    }
  }

  return (
    <div className="space-y-3">
      {segments.length === 0 && !codeSnippet ? (
        <p className="text-sm italic text-slate-400">No question text provided.</p>
      ) : (
        segments.map((seg, idx) =>
          seg.type === 'code' ? (
            <pre
              key={idx}
              className={`max-w-full overflow-x-auto rounded-xl border border-slate-200 bg-slate-900 p-3 font-mono text-slate-100 ${
                compact ? 'text-xs leading-relaxed' : 'text-sm leading-relaxed'
              }`}
            >
              <code>{seg.content}</code>
            </pre>
          ) : (
            <p
              key={idx}
              className={`whitespace-pre-wrap break-words text-slate-900 ${
                compact ? 'text-sm leading-relaxed' : 'text-base leading-relaxed'
              }`}
            >
              {seg.content}
            </p>
          )
        )
      )}

      {codeSnippet && codeSnippet.trim().length > 0 && (
        <pre
          className={`max-w-full overflow-x-auto rounded-xl border border-slate-200 bg-slate-900 p-3.5 font-mono text-slate-100 ${
            compact ? 'text-xs leading-relaxed' : 'text-sm leading-relaxed'
          }`}
        >
          <code>{codeSnippet}</code>
        </pre>
      )}

      {allImages.length > 0 && (
        <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
          {allImages.map((src, idx) => (
            <div
              key={idx}
              className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2"
            >
              <img
                src={src}
                alt={`Question figure ${idx + 1}`}
                className="mx-auto max-h-72 w-auto max-w-full rounded-lg object-contain"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
