/** Browsers break a line after a hyphen, so "--watch" could end up as "-" and "-watch". The name of a flag stays in one piece. */
export function Flags({ text }: { text: string }) {
  return <>{text.split(/(?<![\w-])(--?[A-Za-z][\w-]{0,24})(?![\w-])/).map((t, i) => (i % 2 ? <span key={i} style={{ whiteSpace: "nowrap", font: "inherit", color: "inherit" }}>{t}</span> : t))}</>;
}
