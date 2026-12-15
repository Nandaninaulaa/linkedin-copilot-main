import { z } from "zod";

export const DraftStatus = z.enum(["drafting", "needs_work", "ready", "posted", "archived"]);
export const Status = z.enum(["idea", ...DraftStatus.options]);

const NonBlank = z.string().trim().min(1);
const EngagementCount = z.number().int().min(0).nullish();
const WebLink = z.string().trim().pipe(z.url({ protocol: /^https?$/ }));

export const SampleInput = z.object({
  text: NonBlank,
  postedOn: z.iso.date().nullish(),
  topic: NonBlank.nullish(),
  reactions: EngagementCount,
  comments: EngagementCount,
  reposts: EngagementCount,
  feedback: z.enum(["exact", "like", "not"]).nullish(),
  notes: z.string().nullish(),
});

export const IdeaInput = z.object({
  title: NonBlank,
  description: z.string().nullish(),
  category: NonBlank.nullish(),
  status: Status.optional(),
  notes: z.string().nullish(),
  hook: z.string().nullish(),
  links: z.array(WebLink).optional(),
  tags: z.array(NonBlank).optional(),
  priority: z.enum(["high", "medium", "low"]).optional(),
  scheduledFor: z.iso.date().nullish(),
});

export const DraftInput = z.object({
  title: NonBlank.optional(),
  // An idea without a hook starts as an empty draft.
  body: z.string(),
  ideaId: NonBlank.nullish(),
  category: NonBlank.nullish(),
  status: DraftStatus.optional(),
  scheduledFor: z.iso.date().nullish(),
});

export const DraftPatchInput = DraftInput.partial().extend({
  postedAt: z.iso.datetime().nullish(),
});

export const BulkSamplesInput = z.object({
  text: NonBlank,
});
