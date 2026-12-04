import { env } from "cloudflare:workers";
import { runInDurableObject } from "cloudflare:test";
import type { UserState } from "../src/user-state";
import { describe, expect, it } from "vitest";

type CallResult = { status: number; body: unknown };

async function call(
  instance: UserState,
  path: string,
  body: unknown = {},
): Promise<CallResult> {
  const response = await instance.fetch(
    new Request("https://user-state" + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

  return {
    status: response.status,
    body: await response.json(),
  };
}

describe("Step 11 Durable Object user state", () => {
  it("keeps drafts in a named user/company object and supports add, read and clear", async () => {
    const unique = "test:" + crypto.randomUUID();
    const stub = env.USER_STATE.get(env.USER_STATE.idFromName(unique));

    const result = await runInDurableObject(stub, async (instance: UserState) => {
      const added = await call(instance, "/draft/add", {
        customerId: "cust-1",
        productId: "prod-1",
        quantity: 2,
      });
      const body = added.body as {
        draft: {
          draftId: string;
          items: Array<{ productId: string; quantity: number }>;
        };
      };

      const viewed = await call(instance, "/draft/get");
      const viewedDraft = (viewed.body as { draft: { draftId: string } }).draft;

      const cleared = await call(instance, "/draft/clear");
      const afterClear = await call(instance, "/draft/get");

      return {
        added,
        body,
        viewed,
        viewedDraft,
        cleared,
        afterClear,
      };
    });

    expect(result.added.status).toBe(200);
    expect(result.body.draft.items).toEqual([
      { productId: "prod-1", quantity: 2 },
    ]);
    expect(result.viewed.status).toBe(200);
    expect(result.viewedDraft.draftId).toBe(result.body.draft.draftId);
    expect(result.cleared.status).toBe(200);
    expect((result.afterClear.body as { draft: null }).draft).toBeNull();
  });

  it("refuses to mix customers in a single draft", async () => {
    const stub = env.USER_STATE.get(
      env.USER_STATE.idFromName("customer:" + crypto.randomUUID()),
    );

    const result = await runInDurableObject(stub, async (instance: UserState) => {
      const first = await call(instance, "/draft/add", {
        customerId: "cust-a",
        productId: "prod-a",
        quantity: 1,
      });
      const second = await call(instance, "/draft/add", {
        customerId: "cust-b",
        productId: "prod-b",
        quantity: 1,
      });
      return { first, second };
    });

    expect(result.first.status).toBe(200);
    expect(result.second.status).toBe(409);
  });

  it("enforces a durable fixed-window write quota", async () => {
    const stub = env.USER_STATE.get(
      env.USER_STATE.idFromName("rate:" + crypto.randomUUID()),
    );

    const result = await runInDurableObject(stub, async (instance: UserState) => {
      const calls: CallResult[] = [];
      for (let i = 0; i < 3; i += 1) {
        calls.push(
          await call(instance, "/rate-limit", {
            max: 2,
            windowMs: 60_000,
          }),
        );
      }
      return calls;
    });

    expect(result[0].status).toBe(200);
    expect(result[1].status).toBe(200);
    expect(result[2].status).toBe(429);
    expect(
      (result[2].body as { retryAfterSeconds: number }).retryAfterSeconds,
    ).toBeGreaterThan(0);
  });
});
