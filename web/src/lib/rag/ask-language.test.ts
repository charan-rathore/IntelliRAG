import assert from "node:assert/strict";
import { test } from "node:test";
import { askRepo, type Library } from "../ask-repo";
import { inEnglish, notTheirs } from "./ask-language";
import { contentTokens, tokenize } from "./text";

const lib = (text: string): Library => ({ repo: "a/tool", left: 0, docs: [{ path: "README.md", text }] });
const says = (text: string, question: string) => { const a = askRepo(lib(text), question); return [a.outcome, a.quotes[0]?.text ?? null, a.lines[0] ?? null]; };
const EN = "# Tool\n\nCounts words in files.\n\n## Install\n\n```bash\nnpm install tool\n```\n\n## Tests\n\n```bash\nnpm test\n```\n\n## Sessions\n\nSessions are kept in Redis for 30 minutes.\n";
const ZH = "# 快速工具\n\n一个用来统计文件字数的工具。\n\n## 安装\n\n使用以下命令安装：\n\n```bash\nnpm install kuaisu\n```\n\n## 配置代理\n\n在配置文件中设置 `proxy` 字段即可使用代理服务器。\n\n## 数据存储\n\n会话数据默认保存在 Redis 中，过期时间为 30 分钟。\n\n## 运行测试\n\n```bash\nnpm test\n```\n";
const JA = "# 高速ツール\n\nファイルの文字数を数えるツールです。\n\n## プロキシ設定\n\n設定ファイルの `proxy` でプロキシサーバーを指定できます。\n\n## セッション\n\nセッションは Redis に保存され、30分で期限切れになります。\n";

test("the usual questions are understood in other languages, on English docs", () => {
  for (const q of ["如何安装？", "怎么安装这个项目", "インストール方法は？", "어떻게 설치하나요?", "इसे कैसे इंस्टॉल करें?", "ise kaise install kare?", "yeh kaise install karna hai", "¿Cómo lo instalo?", "Como instalar?", "Comment l'installer ?", "Wie installiere ich das?", "Как установить?"]) assert.deepEqual(says(EN, q), ["found", "npm install tool", 8], q);
  for (const q of ["怎么运行测试？", "テストの実行方法は？", "test kaise run kare?", "¿Cómo ejecuto los tests?", "Comment lancer les tests ?", "Wie führe ich die Tests aus?", "Как запустить тесты?"]) assert.deepEqual(says(EN, q), ["found", "npm test", 14], q);
});

test("a question about something in particular stays as it was asked", () => {
  for (const q of ["如何安装插件？", "¿Cómo instalo un plugin?", "Comment installer le plugin ?", "plugin kaise install kare?", "How do I install it?", "Redis", "Was macht die Session?"]) assert.equal(inEnglish(q), q);
});

test("Chinese and Japanese docs answer questions in their own language", () => {
  assert.deepEqual(says(ZH, "怎么配置代理？"), ["found", "在配置文件中设置 `proxy` 字段即可使用代理服务器。", 15]);
  assert.deepEqual(says(ZH, "会话保存在哪里？"), ["found", "会话数据默认保存在 Redis 中，过期时间为 30 分钟。", 19]);
  assert.deepEqual(says(JA, "プロキシの設定方法は？"), ["found", "設定ファイルの `proxy` でプロキシサーバーを指定できます。", 7]);
  assert.equal(askRepo(lib(ZH), "支持 Kubernetes 吗？").outcome, "refused");
  assert.equal(askRepo(lib(ZH), "支持 Kubernetes 吗？").language, undefined);
});

test("English docs don't get to say no to a question in another script", () => {
  const a = askRepo(lib(EN), "会话保存在哪里？");
  assert.deepEqual([a.outcome, a.language], ["refused", "Chinese"]);
  assert.equal(askRepo(lib(EN), "सेशन कहाँ रखे जाते हैं?").language, "Hindi");
  assert.equal(askRepo(lib(EN), "does it support kubernetes?").language, undefined);
  assert.equal(notTheirs("what does 中 mean", EN), null);
});

test("words are split where a script doesn't space them, and nowhere else", () => {
  assert.deepEqual(contentTokens("如何安装插件"), ["安装", "插件"]);
  assert.deepEqual(tokenize("München im März"), ["münchen", "im", "märz"]);
  assert.deepEqual(tokenize("सेशन रेडिस में"), ["सेशन", "रेडिस", "में"]);
});
