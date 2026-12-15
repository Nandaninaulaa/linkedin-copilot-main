// Run after npm run build --workspace=server with node --test server/tests/*.test.mjs.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { dispatchRequest } from "../dist/router.js";

const server = createServer(dispatchRequest);
before(async () => {
  delete process.env.DATABASE_URL;
  delete process.env.NETLIFY_DATABASE_URL;
  process.env.DATABASE_PATH = ":memory:";
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
});
after(() => server.close());

async function request(method, path, body, expected = 200) {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  assert.equal(response.status, expected, JSON.stringify({ method, path, body, result }));
  if (expected === 400) assert.equal(result.error, "Invalid input");
  return result;
}

test("draft validation applies to both create and partial update", async () => {
  const draft = await request("POST", "drafts", { body: "First line" });
  assert.equal(draft.title, "First line");
  for (const invalid of [{ status: "idea" }, { title: "" }, { title: "  " }, { ideaId: " " }, { category: " " }]) {
    await request("POST", "drafts", { body: "Body", ...invalid }, 400);
    await request("PATCH", `drafts/${draft.id}`, invalid, 400);
  }
  const saved = await request("PATCH", `drafts/${draft.id}`, { title: "  Updated  " });
  assert.equal(saved.title, "Updated");
});

test("sample counts accept zero and null but reject negatives and fractions", async () => {
  for (const field of ["reactions", "comments", "reposts"]) {
    for (const value of [-1, 0.5]) {
      await request("POST", "samples", { text: "Sample", [field]: value }, 400);
    }
  }
  await request("POST", "samples", { text: "Sample", reactions: 0, comments: null, reposts: 1 });
  await request("POST", "samples", { text: "Sample", topic: " " }, 400);
  await request("POST", "samples/bulk", { text: " \n\t " }, 400);
});

test("calendar dates and posted timestamps reject malformed or impossible values", async () => {
  for (const date of ["not-a-date", "2026-02-30", "2026-2-3"]) {
    await request("POST", "ideas", { title: "Plan", scheduledFor: date }, 400);
    await request("POST", "samples", { text: "Post", postedOn: date }, 400);
    await request("POST", "drafts", { body: "", scheduledFor: date }, 400);
  }
  const draft = await request("POST", "drafts", { body: "", scheduledFor: "2028-02-29" });
  for (const postedAt of ["2026-01-01", "2026-02-30T12:00:00Z", "2026-01-01T25:00:00Z"]) {
    await request("PATCH", `drafts/${draft.id}`, { postedAt }, 400);
  }
  await request("PATCH", `drafts/${draft.id}`, { scheduledFor: null, postedAt: "2026-01-01T12:00:00Z" });
});

test("idea links require HTTP(S) and tags cannot be blank", async () => {
  for (const link of ["", "javascript:alert(1)", "ftp://example.org", "example.org"]) {
    await request("POST", "ideas", { title: "Plan", links: [link] }, 400);
  }
  await request("POST", "ideas", { title: "Plan", tags: [" "] }, 400);
  const idea = await request("POST", "ideas", {
    title: "Plan", status: "idea", links: ["https://example.org", "http://example.org"], tags: [" AI "],
  });
  assert.deepEqual(idea.tags, ["AI"]);
});

test("hookless drafts preserve empty bodies and sync non-archived statuses", async () => {
  for (const status of [undefined, "needs_work", "ready", "posted", "archived"]) {
    const idea = await request("POST", "ideas", { title: "No hook" });
    const draft = await request("POST", "drafts", { title: idea.title, ideaId: idea.id, body: "", status });
    assert.equal(draft.body, "");
    const ideas = await request("GET", "ideas");
    const linked = ideas.find((item) => item.id === idea.id);
    assert.equal(linked.status, status === "archived" ? "idea" : status ?? "drafting");
  }
});
