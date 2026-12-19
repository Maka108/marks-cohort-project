import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("~/db", () => import("~/test/db"));

import { visit } from "~/test/browser";
import { resetTestDb } from "~/test/db";
import * as settingsRoute from "./settings";

beforeEach(() => {
  resetTestDb();
});

describe("Settings page", () => {
  it("sends a signed-out visitor to login, returning to the full address", async () => {
    const response = await visit("/settings", settingsRoute, {
      url: "/settings?from=email&x=1",
    });

    expect(response.status).toBe(302);
    const location = new URL(response.location ?? "", "http://localhost");
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("redirectTo")).toBe(
      "/settings?from=email&x=1"
    );
  });
});
