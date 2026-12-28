/** Drawn in the page's own squares: hair h, skin s, eye o, hoodie g and its light edge G, legs l, laptop w. */
const HEAD = ["..hhhh..", ".hhhhhh.", ".hssssh.", ".sossos.", ".ssssss."];
const STAND = [...HEAD, "..gggg..", ".gGggGg.", ".gggggg.", ".swwwws.", "..gggg..", "..l..l..", "..l..l.."];
const STEP = [...HEAD, "..gggg..", ".gGggGg.", ".gggggg.", ".swwwws.", "..gggg..", ".l....l.", ".l....l."];
const CHEER = [...HEAD.slice(0, 4), "ssssssss", "g.gggg.g", "ggGggGgg", "..gggg..", "..gggg..", "..gggg..", "..l..l..", "..l..l.."];
const GREEN: Record<string, string> = { h: "#1a7f37", s: "#d2f5da", o: "#04140a", g: "#3fb950", G: "#aceebb", l: "#116329", w: "#f3f6f4" };
export function Person({ pose, left }: { pose: "stand" | "step" | "cheer"; left: boolean }) {
  const rows = pose === "cheer" ? CHEER : pose === "step" ? STEP : STAND;
  return <svg viewBox="0 0 8 12" width="48" height="72" style={{ transform: left ? "scaleX(-1)" : undefined }}>{rows.flatMap((r, y) => [...r].map((c, x) => c === "." ? null : <rect key={`${x}${y}`} className={c === "o" ? "jn-eye" : undefined} x={x + 0.06} y={y + 0.06} width="0.88" height="0.88" rx="0.16" fill={GREEN[c]} />))}</svg>;
}
