import { describe, expect, it } from "vitest";
import { buildDraftFromPrompt } from "@/lib/workflows/build-mock";
import { evalCondition, parseDuration, renderTemplate } from "@/lib/workflows/render";
import { WORKFLOW_TEMPLATES } from "@/lib/workflows/templates";
import { validateGraph } from "@/lib/workflows/validate";

const AGENTS = ["lead_responder", "nurture", "sequence", "scheduler", "payments", "site_ops", "supplier", "reputation", "supervisor"];

describe("render", () => {
  it("fills placeholders and leaves unknown ones empty", () => {
    expect(renderTemplate("Hi {{contact.first_name}} from {{workspace.name}}{{nope.x}}", { contact: { first_name: "Ana" }, workspace: { name: "Co" } })).toBe(
      "Hi Ana from Co",
    );
  });
  it("parses durations", () => {
    expect(parseDuration("5m")).toBe(300_000);
    expect(parseDuration("24h")).toBe(86_400_000);
    expect(parseDuration("2d")).toBe(172_800_000);
    expect(parseDuration("1w")).toBe(604_800_000);
    expect(parseDuration("soon")).toBeNull();
  });
  it("evaluates and/or conditions with per-clause detail", () => {
    const ctx = { enquiry: { estimated_value_cents: 3_000_000, in_area: true } };
    const and = evalCondition(
      {
        logic: "and",
        clauses: [
          { field: "enquiry.estimated_value_cents", op: "gt", value: 2_500_000 },
          { field: "enquiry.in_area", op: "is_true" },
        ],
      },
      ctx,
    );
    expect(and.result).toBe(true);
    expect(and.clauses).toHaveLength(2);
    const or = evalCondition(
      {
        logic: "or",
        clauses: [
          { field: "enquiry.estimated_value_cents", op: "lt", value: 10 },
          { field: "enquiry.in_area", op: "is_false" },
        ],
      },
      ctx,
    );
    expect(or.result).toBe(false);
  });
});

describe("validateGraph", () => {
  it("accepts all 18 automation templates", () => {
    expect(Object.keys(WORKFLOW_TEMPLATES)).toHaveLength(18);
    for (const [key, t] of Object.entries(WORKFLOW_TEMPLATES)) {
      const v = validateGraph(t.graph, { agentKeys: AGENTS });
      expect(v.issues, key).toEqual([]);
      expect(v.ok, key).toBe(true);
    }
  });
  it("rejects two triggers, cycles, unreachable nodes and one-armed conditions", () => {
    const base = WORKFLOW_TEMPLATES.web_lead_intake!.graph;
    const twoTriggers = { ...base, nodes: [...base.nodes, { ...base.nodes[0]!, id: "t2" }] };
    expect(validateGraph(twoTriggers, { agentKeys: AGENTS }).ok).toBe(false);
    const cyc = {
      nodes: [
        { id: "t1", type: "trigger", position: { x: 0, y: 0 }, data: { label: "T", config: { trigger_type: "manual" } } },
        { id: "w1", type: "wait", position: { x: 1, y: 0 }, data: { label: "W", config: { duration: "1h" } } },
        { id: "w2", type: "wait", position: { x: 2, y: 0 }, data: { label: "W", config: { duration: "1h" } } },
      ],
      edges: [
        { id: "a", source: "t1", target: "w1" },
        { id: "b", source: "w1", target: "w2" },
        { id: "c", source: "w2", target: "w1" },
      ],
    };
    expect(validateGraph(cyc).issues.some((i) => /cycle|loop/i.test(i.message))).toBe(true);
    const cond = {
      nodes: [
        { id: "t1", type: "trigger", position: { x: 0, y: 0 }, data: { label: "T", config: { trigger_type: "manual" } } },
        { id: "d1", type: "condition", position: { x: 1, y: 0 }, data: { label: "D", config: { clauses: [{ field: "a", op: "exists" }] } } },
        { id: "x1", type: "end", position: { x: 2, y: 0 }, data: { label: "E", config: {} } },
        { id: "x2", type: "end", position: { x: 3, y: 0 }, data: { label: "Orphan", config: {} } },
      ],
      edges: [
        { id: "a", source: "t1", target: "d1" },
        { id: "b", source: "d1", target: "x1", sourceHandle: "true" },
      ],
    };
    const v = validateGraph(cond);
    expect(v.ok).toBe(false);
    expect(v.issues.length).toBeGreaterThanOrEqual(2);
  });
});

describe("Build with AI (mock planner)", () => {
  const prompts = [
    "When someone misses a call, text them back on WhatsApp and follow up after 2 days",
    "For leads over $40k ask me before sending anything, then hand to nurture",
    "Remind clients about overdue invoices by email every 3 days",
    "After a job completes, ask for a Google review and notify me",
    "",
  ];
  for (const p of prompts) {
    it(`builds a valid draft: "${p.slice(0, 40)}"`, () => {
      const d = buildDraftFromPrompt(p, AGENTS);
      const v = validateGraph(d.graph, { agentKeys: AGENTS });
      expect(v.issues).toEqual([]);
      expect(d.name.length).toBeGreaterThan(0);
    });
  }
  it("picks the trigger and channel from the description", () => {
    const d = buildDraftFromPrompt("When someone misses a call, text them back on WhatsApp", AGENTS);
    expect(d.graph.nodes[0]!.data.config.trigger_type).toBe("missed_call");
    expect(d.graph.nodes.find((n) => n.type === "channel_action")!.data.config.channel).toBe("whatsapp");
  });
});
