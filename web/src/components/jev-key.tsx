import { useEffect, useState } from "react";
import { forgetJev, hasJev, keepJev } from "@/lib/jev-kept";

/** Add, see that it's there, or forget it. The key itself is never shown again. */
export function JevKey({ changed }: { changed?: (on: boolean) => void }) {
  const [on, setOn] = useState(false), [text, setText] = useState(""), [bad, setBad] = useState(false);
  useEffect(() => setOn(hasJev()), []);
  const set = (now: boolean) => { setOn(now); setText(""); setBad(false); changed?.(now); };
  const save = () => { if (keepJev(text)) set(true); else setBad(true); };
  return (
    <div className="jevk">
      {on ? <p className="jevk-on"><i aria-hidden="true" />Your Jev key is on in this browser. <button type="button" onClick={() => { forgetJev(); set(false); }}>Forget it</button></p> : <>
        <label htmlFor="jevk">Jev key <em>optional, for a second opinion</em></label>
        {/* Not inside a form of its own: it can sit in one. */}
        <div><input id="jevk" type="password" value={text} onChange={(e) => { setText(e.target.value); setBad(false); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }} autoComplete="off" spellCheck={false} aria-invalid={bad || undefined} aria-describedby="jevk-n" /><button type="button" className="pg-line" onClick={save} disabled={!text.trim()}>Save</button></div>
      </>}
      <p id="jevk-n">{bad ? "That doesn't look like a key. Paste it again, without spaces." : "Stays in this browser. It passes through our server with each search, on its way to Jev, and isn't kept there."}</p>
    </div>
  );
}
