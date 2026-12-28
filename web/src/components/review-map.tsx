/** The whole repo, a square a file, in the order of its folders. Drawn as three paths, so ten thousand files cost the same as ten. */
const MOST = 1320;
export function ReviewMap({ map }: { map: Array<0 | 1 | 2> }) {
  // A huge repo keeps every file that matters and stands one square for several of the rest.
  const each = Math.max(1, Math.ceil(map.length / MOST)), seen = each === 1 ? map : map.filter((v, i) => v || i % each === 0);
  // Close to square, so it stands as tall as the answers beside it.
  const COLS = Math.min(40, Math.max(16, Math.round(Math.sqrt(seen.length) * 1.02)));
  const rows = Math.ceil(seen.length / COLS), draw = (v: number) => seen.map((s, i) => (s === v ? `M${(i % COLS) * 10} ${Math.floor(i / COLS) * 10}h8v8h-8z` : "")).join("");
  const mine = map.filter((v) => v === 1).length, left = map.filter((v) => v === 2).length;
  return (
    <figure className="rv-map">
      <svg viewBox={`0 0 ${COLS * 10 - 2} ${rows * 10 - 2}`} role="img" aria-label={`${map.length} files. This pull request changes ${mine}. ${left ? `${left} it doesn't touch still use what it changed.` : "None of the others still use what it changed."}`}>
        <path d={draw(0)} className="m0" /><path d={draw(1)} className="m1" /><path d={draw(2)} className="m2" />
      </svg>
      <figcaption><span><i className="m1" />{mine} changed here</span>{left > 0 && <span><i className="m2" />{left} left behind</span>}<span><i className="m0" />{(map.length - mine - left).toLocaleString("en-US")} other files{each > 1 ? `, one square for ${each}` : ""}</span></figcaption>
    </figure>
  );
}
