import assert from "node:assert/strict";
import { test } from "node:test";
import { isMigrationFile, migrationName, pendingMigrations } from "./migration-plan.mjs";

test("migrations are known by file name, not by path", () => {
  assert.equal(migrationName("/migrations/0002_todos.sql"), "0002_todos.sql");
  assert.equal(migrationName("0002_todos.sql"), "0002_todos.sql");
  assert.deepEqual(pendingMigrations(["/migrations/0002_todos.sql"], ["0002_todos.sql"]), []);
});

test("pending migrations are returned in name order", () => {
  assert.deepEqual(
    pendingMigrations(
      ["/migrations/0003_c.sql", "/migrations/0001_a.sql", "/migrations/0002_b.sql"],
      ["0001_a.sql"],
    ),
    [
      { name: "0002_b.sql", path: "/migrations/0002_b.sql" },
      { name: "0003_c.sql", path: "/migrations/0003_c.sql" },
    ],
  );
});

test("anything that isn't a .sql file is dropped", () => {
  assert.equal(isMigrationFile("archive"), false);
  assert.deepEqual(pendingMigrations(["archive", "README.md"], []), []);
});
