const WORKS = [
  ["claude", "Claude Code"], ["modelcontextprotocol", "Any MCP client"], ["github", "GitHub"], ["openrouter", "OpenRouter"],
  ["gemini", "Gemini"], ["ollama", "Ollama"], ["postgresql", "Postgres"],
] as const;
export function WorksWith() {
  return (
    <div className="ww">
      <p>Plugs into what you already use</p>
      <div className="ww-run"><div>{[0, 1].map((copy) => <ul key={copy} aria-hidden={copy === 1 || undefined}>
        {WORKS.map(([id, name]) => <li key={id}><img src={`/logos/${id}.svg`} alt="" width={22} height={22} data-ink={/github|modelcontext|ollama|postgres/.test(id) || undefined} />{name}</li>)}
      </ul>)}</div></div>
    </div>
  );
}
