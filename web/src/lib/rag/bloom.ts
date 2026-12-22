/** A Bloom filter over short strings: small, exact about "no", about 1% wrong about "yes". */
const HASHES = 7;

export function bloomSlots(s: string, bits: number): number[] {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b ^ s.charCodeAt(i), 0x85ebca6b) >>> 0;
    b = (b ^ (b >>> 13)) >>> 0;
  }
  return Array.from({ length: HASHES }, (_, k) => (a + k * ((b | 1) >>> 0)) % bits);
}

export const bloomHas = (bytes: Uint8Array, bits: number, s: string) => bloomSlots(s, bits).every((i) => (bytes[i >> 3]! >> (i & 7)) & 1);
