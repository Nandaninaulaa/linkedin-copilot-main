"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type MouseEvent, useEffect, useState } from "react";
import { draftsApi, fmtDate, refreshWorkspaceCounts } from "@/lib/api";
import { confirmUnsavedChanges, registerUnsavedChangesGuard } from "@/lib/unsavedChanges";
import { CATEGORIES, DRAFT_STATUSES, type Draft, type SimilarPost } from "@/lib/types";
import { Button, CopyButton, ErrorNote, Field } from "./ui";
import { PostMetricsBar } from "./PostMetricsBar";

const countWords = (text: string) =>
  text.split(/\s+/).filter(Boolean).length;

export function DraftEditor({
  draft,
  similar,
  avgWords,
}: {
  draft: Draft;
  similar: SimilarPost | null;
  avgWords: number | null;
}) {
  const router = useRouter();

  const [title, setTitle] = useState(draft.title);
  const [body, setBody] = useState(draft.body);
  const [status, setStatus] = useState(draft.status);
  const [category, setCategory] = useState(draft.category ?? "");
  const [scheduledFor, setScheduledFor] = useState(draft.scheduledFor ?? "");
  const [busy, setBusy] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const blankTitle = !title.trim();
  const dirty =
    title !== draft.title ||
    body !== draft.body ||
    status !== draft.status ||
    category !== (draft.category ?? "") ||
    scheduledFor !== (draft.scheduledFor ?? "");

  // Register the current editor's unsaved state.
  useEffect(() => {
    return registerUnsavedChangesGuard(() => dirty);
  }, [dirty]);

  // Protect browser refresh and tab closing.
  useEffect(() => {
    if (!dirty) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [dirty]);

  // Protect links inside the editor.
  const handleNavigationClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const link = event.currentTarget;

    if (link.target && link.target !== "_self") return;
    if (link.hasAttribute("download")) return;

    const destination = new URL(link.href, window.location.href);
    const current = new URL(window.location.href);

    if (destination.origin !== current.origin) return;

    if (
      destination.pathname === current.pathname &&
      destination.search === current.search &&
      destination.hash === current.hash
    ) {
      return;
    }

    if (!confirmUnsavedChanges()) {
      event.preventDefault();
    }
  };

  async function save(extra: Partial<Draft> = {}) {
    if (blankTitle) return;
    setBusy(true);
    setError(null);

    try {
      await draftsApi.update(draft.id, {
        title: title.trim(),
        body,
        status,
        category: category || null,
        scheduledFor: scheduledFor || null,
        ...extra,
      });

      setTitle((current) => current === title ? title.trim() : current);
      setSavedAt(
        new Date().toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        })
      );

      router.refresh();
      refreshWorkspaceCounts();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function markPosted() {
    setStatus("posted");
    await save({ status: "posted" });
  }

  async function duplicate() {
    setBusy(true);
    setError(null);

    try {
      const copy = await draftsApi.create({
        title: `${title} (copy)`,
        body,
        category: category || null,
        status: "drafting",
        scheduledFor: null,
        ideaId: null,
      });

      router.push(`/drafts/${copy.id}`);
      router.refresh();
      refreshWorkspaceCounts();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm("Delete this draft?")) return;

    try {
      await draftsApi.remove(draft.id);
      router.push("/drafts");
      router.refresh();
      refreshWorkspaceCounts();
    } catch (error) {
      setError((error as Error).message);
    }
  }

  const words = countWords(body);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/drafts"
          onClick={handleNavigationClick}
          className="text-sm text-ink-faint hover:text-ink"
        >
          ← Drafts
        </Link>

        <div className="flex items-center gap-2 text-xs text-ink-faint">
          {dirty
            ? "Unsaved changes"
            : savedAt
              ? `Saved ${savedAt}`
              : `Updated ${fmtDate(draft.updatedAt)}`}
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          <input
            className="mb-3 w-full bg-transparent font-serif text-2xl outline-none"
            aria-label="Draft title"
            aria-invalid={blankTitle}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />

          <div className="card p-1">
            <textarea
              className="post-text min-h-[440px] w-full resize-y rounded-lg bg-transparent px-4 py-3 outline-none"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === "s") {
                  event.preventDefault();
                  void save();
                }
              }}
            />

            <PostMetricsBar
              text={body}
              action={<CopyButton text={body} />}
              className="border-t border-line px-3 py-2"
            />
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Field label="Status">
              <select
                className="field"
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as Draft["status"])
                }
              >
                {DRAFT_STATUSES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.emoji} {item.label}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Category">
              <select
                className="field"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                <option value="">None</option>
                {CATEGORIES.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </Field>

            <Field label="Post date">
              <input
                type="date"
                className="field"
                value={scheduledFor}
                onChange={(event) => setScheduledFor(event.target.value)}
              />
            </Field>
          </div>

          <div className="mt-4">
            <ErrorNote error={blankTitle ? "Enter a draft title to save or mark as posted." : error} />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button
              onClick={() => void save()}
              loading={busy}
              disabled={!dirty || blankTitle}
            >
              Save
            </Button>

            {status !== "posted" && (
              <Button variant="secondary" disabled={blankTitle} onClick={() => void markPosted()}>
                ✅ Mark as posted
              </Button>
            )}

            <Button
              variant="secondary"
              onClick={() => void duplicate()}
              loading={busy}
            >
              Duplicate
            </Button>

            <Button
              variant="danger"
              className="ml-auto"
              onClick={() => void remove()}
            >
              Delete
            </Button>
          </div>
        </div>

        <aside className="space-y-4">
          <div className="card p-5 text-sm">
            <p className="label">Length</p>
            <p>
              <span className="font-serif text-2xl">{words}</span> words
            </p>

            {avgWords ? (
              <p className="mt-1 text-ink-soft">
                Your posts average {avgWords} words.
                {words > avgWords * 1.5
                  ? " This one runs long."
                  : words > 0 && words < avgWords * 0.5
                    ? " This one is short."
                    : ""}
              </p>
            ) : (
              <p className="mt-1 text-ink-faint">
                Add writing samples to compare with your usual length.
              </p>
            )}
          </div>

          <div className="card p-5 text-sm">
            <p className="label">Repeat check</p>

            {similar ? (
              <>
                <p className="text-amber-900">
                  🔁 This looks similar to a{" "}
                  {similar.kind === "post" ? "post you published" : "past post"}:
                </p>

                <p className="mt-2 border-l-2 border-amber-300 pl-3 italic text-ink-soft">
                  {similar.excerpt}
                </p>

                {similar.kind === "post" && (
                  <Link
                    href={`/drafts/${similar.id}`}
                    onClick={handleNavigationClick}
                    className="mt-2 inline-block text-xs text-accent hover:underline"
                  >
                    Open it →
                  </Link>
                )}
              </>
            ) : (
              <p className="text-ink-soft">
                No close match among your past posts.
              </p>
            )}

            <p className="mt-2 text-xs text-ink-faint">
              Updates when you save.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}