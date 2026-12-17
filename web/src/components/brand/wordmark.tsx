/**
 * The name as it is set everywhere: "Intelli" at the text weight, "RAG" in
 * capitals at the heaviest weight, so the part that says what it is (RAG)
 * carries the word. Screen readers and copy-paste get "IntelliRAG".
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={className} style={{ letterSpacing: "-0.02em", whiteSpace: "nowrap" }}>
      <span style={{ fontWeight: 400 }}>Intelli</span>
      <span style={{ fontWeight: 700, letterSpacing: "0.01em" }}>RAG</span>
    </span>
  );
}
