import { Inngest } from "inngest";

export const inngest = new Inngest({ id: "jobtraide" });

/** Inngest is used when a key (cloud) or the dev server flag is configured. Otherwise jobs run inline. */
export function inngestEnabled(): boolean {
  return !!(process.env.INNGEST_EVENT_KEY || process.env.INNGEST_DEV);
}
