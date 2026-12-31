const NAMES = ["github", "jev", "jevUrl"] as const, box = (n: string) => document.getElementById(n) as HTMLInputElement, say = (t: string) => { document.getElementById("said")!.textContent = t; };
void chrome.storage.local.get([...NAMES]).then((k) => { for (const n of NAMES) if (k[n]) box(n).placeholder = n === "jevUrl" ? String(k[n]) : "Saved. Type to replace it."; });
document.querySelector("form")!.addEventListener("submit", (e) => {
  e.preventDefault();
  void (async () => {
    const put: Record<string, string> = {};
    for (const n of NAMES) if (box(n).value.trim()) put[n] = box(n).value.trim();
    if (put.jevUrl) {
      const at = URL.canParse(put.jevUrl) ? new URL(put.jevUrl) : null;
      if (!at || !/^(?:localhost|127\.0\.0\.1)$/.test(at.hostname)) return say("The model's address has to be on this machine: localhost or 127.0.0.1.");
      if (!(await chrome.permissions.request({ origins: [`${at.protocol}//${at.hostname}/*`] }))) return say("Chrome needs your yes to reach that address.");
    }
    if (!Object.keys(put).length) return say("Nothing new to save.");
    await chrome.storage.local.set(put);
    for (const n of NAMES) if (put[n]) { box(n).value = ""; box(n).placeholder = n === "jevUrl" ? put[n]! : "Saved. Type to replace it."; }
    say("Saved in this browser.");
  })();
});
document.getElementById("clear")!.addEventListener("click", () => void chrome.storage.local.clear().then(() => { for (const n of NAMES) { box(n).value = ""; box(n).placeholder = ""; } say("Forgotten."); }));
