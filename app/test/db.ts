import { createTestDb } from "~/test/setup";

/**
 * A stand-in for `~/db` that tests swap in, so the real routes run against a
 * fresh in-memory database:
 *
 *   vi.mock("~/db", () => import("~/test/db"));
 *   beforeEach(() => resetTestDb());
 */
export let db = createTestDb();

export function resetTestDb() {
  db = createTestDb();
  return db;
}
