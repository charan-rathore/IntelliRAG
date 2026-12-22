import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { AGREEMENT, PAPER_RUNS } from "../components/landing/paper-data";
import { askDocument, clausesOf, HERO_ASKS } from "./landing-ask";

const source = readFileSync(resolve(import.meta.dirname, "fixtures/sample-rental-agreement.md"), "utf8").trim();

test("the hero plays what the engine really answers", () => {
  assert.equal(AGREEMENT, source);
  assert.deepEqual(PAPER_RUNS, HERO_ASKS.map((a) => ({ ...a, ...askDocument(source, a.question) })));
  assert.deepEqual(PAPER_RUNS.map((r) => r.outcome), ["found", "found", "refused"]);
});

test("every quote is a whole sentence on the page, so it can be highlighted", () => {
  const all = new Set(clausesOf(source).clauses.flatMap((c) => c.sentences));
  for (const q of ["Can I have a cat?", "How much is the rent?", "When do I get my deposit back?", "Can I have a party?"])
    for (const s of askDocument(source, q).quotes) assert.ok(all.has(s), s);
});

// What a visitor is likely to type. Wrong here is wrong on the front page.
const FOUND: Array<[string, RegExp]> = [
  ["Can I get a dog?", /A dog is allowed only/],
  ["How much is the rent?", /£1,150/],
  ["When is the rent due?", /due on the 1st/],
  ["How much is the deposit?", /£1,300/],
  ["When do I get my deposit back?", /within 10 days/],
  ["Can I paint the walls?", /Painting the walls needs/],
  ["Can I leave early?", /2 months' notice/],
  ["How long can guests stay?", /14 nights/],
  ["Can I smoke on the balcony?", /on the balcony/],
  ["Can I have a party?", /Parties are fine/],
  ["Who pays for water?", /landlord pays for water/],
  ["What if the heating breaks?", /fixes the heating/],
];
for (const [q, want] of FOUND) test(`finds: ${q}`, () => assert.match(askDocument(source, q).quotes.join(" "), want));
for (const q of ["Can I park my car?", "Is there a washing machine?", "Does the flat have a gym?", "Can I sublet on Airbnb?", "Can the landlord raise the rent?"])
  test(`says no: ${q}`, () => assert.equal(askDocument(source, q).outcome, "refused"));
