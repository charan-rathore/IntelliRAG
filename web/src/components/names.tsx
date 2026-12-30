export type Named = { repo: string; about: string; stars: number };

/** Someone typed "react". These are the projects it could be. */
export function Names({ asked, found, go }: { asked: string; found: Named[]; go: (repo: string) => void }) {
  return <section className="names"><h2>Which {asked}?</h2><ul>{found.map((f) => <li key={f.repo}><button type="button" onClick={() => go(f.repo)}><b>{f.repo}</b><span>{f.about}</span><em>{f.stars.toLocaleString("en-US")} stars</em></button></li>)}</ul></section>;
}
