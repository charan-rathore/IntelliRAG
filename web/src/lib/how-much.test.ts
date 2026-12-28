import assert from "node:assert/strict";
import test from "node:test";
import { askRepo, type Library } from "./ask-repo";
import { lacksAmount } from "./how-much";

const lacks = (q: string, text: string) => lacksAmount(q, [{ text }]);
test("a question about an amount isn't answered by a line without one", () => {
  assert.equal(lacks("How long is the default timeout?", "New number formats: Short Date and Long Date"), true);
  assert.equal(lacks("How often does it check for updates?", "Check for updates in the releases page."), true);
  assert.equal(lacks("How much memory does it need?", "See [the guide](https://a.dev/v2/memory) about memory."), true);
});
test("amounts come in words too", () => {
  for (const [q, text] of [["How much memory does it need?", "4 GB of memory"], ["How many workers can I run?", "There is no limit on workers."], ["How often are releases made?", "Releases go out every other week."], ["How often are releases made?", "Released monthly."], ["How long is it kept?", "It is kept until you delete it."], ["How many keys can I have?", "Up to five keys per account."]]) assert.equal(lacks(q!, text!), false, text);
});
test("the setting that decides it is worth showing", () => assert.equal(lacks("How long do sessions last?", "`sessionTtl` controls how long a session lasts."), false));
test("other questions aren't held to it", () => assert.equal(lacks("How do I install it?", "Use the installer."), false));
test("the whole way through", () => {
  const lib = (text: string): Library => ({ repo: "a/tool", left: 0, docs: [{ path: "README.md", text }] });
  assert.equal(askRepo(lib("# Tool\n\n## Sessions\n\nSessions are stored in Redis so they last across restarts.\n"), "How long do sessions last?").outcome, "refused");
  assert.match(askRepo(lib("# Tool\n\n## Sessions\n\nSessions last 30 minutes.\n"), "How long do sessions last?").quotes[0]!.text, /30 minutes/);
});
test("a digit inside a name isn't an amount", () => {
  for (const line of ["It uses OAuth2 and IPv6", "Uses the v2.1 API", "Tokens are encoded in base64", "Encoded as UTF-8"]) assert.equal(lacks("How long does the token last?", line), true, line);
  for (const line of ["512MB", "`replicas=3`", "takes ~5m", "It's instant", "It syncs continuously"]) assert.equal(lacks("How long does it take?", line), false, line);
});
