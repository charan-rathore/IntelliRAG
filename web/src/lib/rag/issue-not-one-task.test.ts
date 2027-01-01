import assert from "node:assert/strict";
import { test } from "node:test";
import { notOneTask } from "./issue-scout";

const is = (title: string, author = "ana", labels: string[] = []) => notOneTask({ title, author, labels }) !== null;

// Titles from open issues on GitHub, 26 December 2026.
for (const t of ["[Epic] Migrate Layer5.io from Gatsby to Hugo", "EPIC-SUBISSUES-BLOCK", "Linux support (epic)", "Epic: Security hardening follow-ups", "Tracking issue for Regional Keyboard Support", "Tracking Issue: Milestones", "[Epic]: AGT Studio umbrella tracker", "Meta Issue for Future Parser Changes", "Meta Issue for Project Opinions", "[META] Typing"]) test(`collects others: ${t}`, () => assert.ok(is(t)));
test("a label can say it", () => { assert.ok(is("[Throughput umbrella] Contributor workstreams", "ana", ["umbrella"])); assert.ok(is("Regional keyboards", "ana", ["tracking issue / epic"])); assert.ok(is("Move to Hugo", "ana", ["kind/epic"])); });
for (const t of ["Vulnerability detected: CVE-2026-97044 (high)", "Dependency Dashboard", "Security vulnerability detected"]) test(`filed by a scanner: ${t}`, () => { assert.ok(is(t, "github-actions[bot]")); });
test("the look-alikes stay", () => {
  assert.ok(!is("Detect voter ID (EPIC) numbers", "github-actions[bot]", ["good first issue"]));
  assert.ok(!is("Add tests for drift's GitHub comments and tracking issue"));
  assert.ok(!is("Shortcut: index stories, epics and comments"));
  assert.ok(!is("Umbrella projects"));
  assert.ok(!is("Epic games login fails"));
  assert.ok(!is("Bump lodash to fix CVE-2026-1234 in the parser", "ana"));
  assert.ok(!is("Add mouse tracking to the canvas", "ana", ["mouse tracking"]));
});
for (const t of ["Meta description is missing on the blog page", "meta tags are written twice", "Document Meta.fields"]) test(`is one task: ${t}`, () => assert.ok(!is(t)));
