const WORKS = [
  ["claude", "Claude Code"], ["modelcontextprotocol", "Any MCP client"], ["github", "GitHub"], ["openrouter", "OpenRouter"],
  ["gemini", "Gemini"], ["ollama", "Ollama"], ["postgresql", "Postgres"],
] as const;
export function WorksWith() {
  return (
    <div className="ww">
      <p>Plugs into what you already use</p>
      <ul>
        {WORKS.map(([id, name]) => <li key={id}><img src={`/logos/${id}.svg`} alt="" width={22} height={22} data-ink={/github|modelcontext|ollama|postgres/.test(id) || undefined} />{name}</li>)}
      </ul>
    </div>
  );
}
