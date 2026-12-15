import { now } from "../db.js";
import type { Draft, SimilarPost } from "../types.js";
import { computeStats, findMostSimilar } from "../voice.js";
import * as draftsRepo from "../repositories/drafts.repo.js";
import * as ideasRepo from "../repositories/ideas.repo.js";
import * as samplesRepo from "../repositories/samples.repo.js";

export async function listDrafts(): Promise<Draft[]> {
  return draftsRepo.listDrafts();
}

export async function getDraftEditorData(
  id: string,
): Promise<{ draft: Draft; similar: SimilarPost | null; avgWords: number | null } | null> {
  const draft = await draftsRepo.getDraft(id);
  if (!draft) return null;

  const [samples, drafts] = await Promise.all([samplesRepo.listSamples(), draftsRepo.listDrafts()]);
  const docs = [
    ...samples.map((s) => ({ id: s.id, kind: "sample" as const, text: s.text })),
    ...drafts.filter((d) => d.status === "posted").map((d) => ({ id: d.id, kind: "post" as const, text: d.body })),
  ];

  const similar = findMostSimilar(draft.body, docs, { excludeId: draft.id });
  const usable = samples.filter((s) => s.feedback !== "not");
  const avgWords = usable.length ? computeStats(usable.map((s) => s.text)).avgWords : null;

  return { draft, similar, avgWords };
}

export async function createDraft(input: Partial<Draft> & { body: string }): Promise<Draft> {
  const title = input.title?.trim() || input.body.split("\n").find((l) => l.trim())?.trim().slice(0, 80) || "Untitled draft";
  const status = input.status ?? "drafting";
  const draft = await draftsRepo.insertDraft({
    title,
    body: input.body,
    ideaId: input.ideaId ?? null,
    category: input.category ?? null,
    status,
    scheduledFor: input.scheduledFor ?? null,
    postedAt: input.postedAt ?? (status === "posted" ? now() : null),
  });

  if (draft.ideaId && draft.status !== "archived") {
    await ideasRepo.updateIdea(draft.ideaId, { status: draft.status });
  }
  return draft;
}

export async function updateDraft(id: string, patch: Partial<Draft>): Promise<Draft | null> {
  const cur = await draftsRepo.getDraft(id);
  if (!cur) return null;

  const nextPatch = { ...patch };
  if (nextPatch.status === "posted" && !cur.postedAt && !nextPatch.postedAt) {
    nextPatch.postedAt = now();
  }

  const updated = await draftsRepo.updateDraft(id, nextPatch);
  if (!updated) return null;

  if (updated.ideaId && updated.status !== "archived") {
    await ideasRepo.updateIdea(updated.ideaId, { status: updated.status });
  }
  return updated;
}

export async function deleteDraft(id: string): Promise<void> {
  await draftsRepo.deleteDraft(id);
}
