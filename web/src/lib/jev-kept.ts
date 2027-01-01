/** The visitor's own Jev key, in their browser. It's put in a header, never in an address, where it would end up in logs and history. */
const KEY = "intellirag.jev", IS = /^[\x21-\x7e]{8,300}$/;
export const jevKept = (): string | null => { try { const k = window.localStorage.getItem(KEY); return k && IS.test(k) ? k : null; } catch { return null; } };
export const hasJev = () => jevKept() !== null;
export function keepJev(text: string): boolean { const k = text.trim(); if (!IS.test(k)) return false; try { window.localStorage.setItem(KEY, k); return true; } catch { return false; } }
export function forgetJev() { try { window.localStorage.removeItem(KEY); } catch { /* it was never kept */ } }
export const jevHeaders = (): Record<string, string> => { const k = jevKept(); return k ? { "X-Jev-Key": k } : {}; };
