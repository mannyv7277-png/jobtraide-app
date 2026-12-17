"use client";
import {
  addEdge,
  Background,
  BackgroundVariant,
  type Connection,
  Controls,
  type Edge,
  Handle,
  MarkerType,
  type Node,
  type NodeProps,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
} from "@xyflow/react";
import { ChevronLeft, FlaskConical, PanelLeftClose, PanelLeftOpen, Save, Send, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, memo, useCallback, useContext, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { NODE_TYPES, outHandles, SUB_NODE_TYPES, type NodeType, type WorkflowGraph } from "@/lib/workflows/schema";
import { validateGraph, type ValidationIssue } from "@/lib/workflows/validate";
import { Inspector } from "./inspector";
import { displayText, NODE_META, newNodeId, PALETTE_GROUPS } from "./node-meta";
import { TestPanel, type TestResult } from "./test-panel";

export interface BuilderAgent {
  key: string;
  name: string;
  color: string;
}
export interface LabelVars {
  budget_threshold: string;
  terminology: Record<string, string>;
}

type FlowData = { label: string; subtitle?: string; config: Record<string, unknown>; status?: string };
export type FlowNode = Node<FlowData>;

const VarsContext = createContext<LabelVars>({ budget_threshold: "", terminology: {} });

const STATUS_RING: Record<string, string> = {
  succeeded: "ring-2 ring-emerald-400",
  skipped: "ring-2 ring-slate-300",
  failed: "ring-2 ring-red-400",
  needs_approval: "ring-2 ring-amber-400",
  running: "ring-2 ring-sky-400",
  waiting: "ring-2 ring-sky-300",
};

const handleCls = "!size-2.5 !border-2 !border-white !bg-slate-400";

const FlowNodeCard = memo(function FlowNodeCard({ type, data, selected }: NodeProps<FlowNode>) {
  const vars = useContext(VarsContext);
  const t = (type ?? "end") as NodeType;
  const meta = NODE_META[t];
  const I = meta.icon;
  const isSub = SUB_NODE_TYPES.has(t);
  const outs = outHandles(t);
  const isAgent = t === "ai_agent";
  return (
    <div
      data-testid={`node-${type}`}
      className={cn(
        "relative rounded-2xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm",
        isAgent ? "w-60" : isSub ? "w-36" : "w-48",
        selected && "border-slate-400",
        data.status && STATUS_RING[data.status],
      )}
    >
      {isSub ? (
        <Handle type="target" position={Position.Top} id="in" className={handleCls} />
      ) : t !== "trigger" ? (
        <Handle type="target" position={Position.Left} id="in" className={handleCls} />
      ) : null}
      <div className="flex items-center gap-2.5">
        <span
          className={cn("flex shrink-0 items-center justify-center rounded-xl", isSub ? "size-7" : "size-9")}
          style={{ background: `${meta.tint}1A`, color: meta.tint }}
        >
          <I className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-ink">{displayText(data.label, vars)}</p>
          {data.subtitle ? <p className="truncate text-xs text-ink-muted">{displayText(data.subtitle, vars)}</p> : null}
        </div>
      </div>
      {outs.length === 1 && <Handle type="source" position={Position.Right} id="out" className={handleCls} />}
      {outs.length === 2 &&
        outs.map((h, i) => (
          <div key={h}>
            <Handle
              type="source"
              position={Position.Right}
              id={h}
              style={{ top: i === 0 ? "30%" : "70%" }}
              className={cn(handleCls, i === 0 ? "!bg-emerald-500" : "!bg-slate-400")}
            />
            <span className="pointer-events-none absolute -right-1 translate-x-full text-[10px] text-ink-muted" style={{ top: i === 0 ? "18%" : "58%" }}>
              {h}
            </span>
          </div>
        ))}
      {isAgent && (
        <div className="mt-2 flex justify-between border-t border-slate-100 pt-1.5 text-[10px] font-medium tracking-wide text-ink-muted">
          {["model", "memory", "tool"].map((h, i) => (
            <span key={h} className="relative w-1/3 text-center uppercase">
              {h}
              <Handle
                type="source"
                position={Position.Bottom}
                id={h}
                style={{ left: `${(i * 2 + 1) * (100 / 6)}%` }}
                className={cn(handleCls, "!bg-violet-400")}
              />
            </span>
          ))}
        </div>
      )}
    </div>
  );
});

const nodeTypes = Object.fromEntries(NODE_TYPES.map((t) => [t, FlowNodeCard]));

function toFlow(graph: WorkflowGraph): { nodes: FlowNode[]; edges: Edge[] } {
  return {
    nodes: (graph?.nodes ?? []).map((n) => ({
      id: n.id,
      type: n.type,
      position: n.position,
      data: { label: n.data.label, subtitle: n.data.subtitle, config: n.data.config ?? {} },
    })),
    edges: (graph?.edges ?? []).map((e) => flowEdge(e)),
  };
}

function flowEdge(e: { id: string; source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null; label?: string }): Edge {
  const sub = ["model", "memory", "tool"].includes(e.sourceHandle ?? "");
  return {
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? undefined,
    targetHandle: e.targetHandle ?? undefined,
    label: e.label ?? (e.sourceHandle && !["out"].includes(e.sourceHandle) && !sub ? e.sourceHandle : undefined),
    type: "smoothstep",
    markerEnd: sub ? undefined : { type: MarkerType.ArrowClosed, color: "#94a3b8" },
    style: { stroke: "#94a3b8", strokeDasharray: sub ? "4 4" : undefined },
  };
}

function fromFlow(nodes: FlowNode[], edges: Edge[]): WorkflowGraph {
  return {
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.type as NodeType,
      position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      data: { label: n.data.label, ...(n.data.subtitle ? { subtitle: n.data.subtitle } : {}), config: n.data.config ?? {} },
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      ...(e.sourceHandle ? { sourceHandle: e.sourceHandle } : {}),
      ...(e.targetHandle && e.targetHandle !== "in" ? { targetHandle: e.targetHandle } : {}),
      ...(typeof e.label === "string" ? { label: e.label } : {}),
    })),
    viewport: { x: 0, y: 0, zoom: 0.8 },
  };
}

interface Props {
  workflow: {
    id: string;
    name: string;
    description: string | null;
    status: string;
    version: number;
    graph: WorkflowGraph;
    hasUnpublished: boolean;
    createdByAi: boolean;
    ownerAgentKey: string | null;
  };
  automation: { id: string; name: string; enabled: boolean } | null;
  agents: BuilderAgent[];
  stages: { key: string; label: string }[];
  labelVars: LabelVars;
  canEdit: boolean;
}

export function WorkflowBuilder(props: Props) {
  return (
    <ReactFlowProvider>
      <VarsContext.Provider value={props.labelVars}>
        <Builder {...props} />
      </VarsContext.Provider>
    </ReactFlowProvider>
  );
}

function Builder({ workflow, automation, agents, stages, labelVars, canEdit }: Props) {
  const router = useRouter();
  const initial = useMemo(() => toFlow(workflow.graph), [workflow.graph]);
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initial.edges);
  const [name, setName] = useState(workflow.name);
  const [ownerKey, setOwnerKey] = useState(workflow.ownerAgentKey);
  const [status, setStatus] = useState(workflow.status);
  const [version, setVersion] = useState(workflow.version);
  const [dirty, setDirty] = useState(false);
  const [unpublished, setUnpublished] = useState(workflow.hasUnpublished);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [serverIssues, setServerIssues] = useState<ValidationIssue[] | null>(null);
  const [test, setTest] = useState<TestResult | null>(null);
  const [testOpen, setTestOpen] = useState(false);
  const [busy, start] = useTransition();

  const graph = useMemo(() => fromFlow(nodes, edges), [nodes, edges]);
  const validation = useMemo(() => validateGraph(graph, { agentKeys: [...agents.map((a) => a.key), "supervisor"] }), [graph, agents]);
  const issues = serverIssues ?? validation.issues;
  const selected = nodes.find((n) => n.id === selectedId) ?? null;

  const markDirty = useCallback(() => {
    setDirty(true);
    setServerIssues(null);
  }, []);

  const onConnect = useCallback(
    (c: Connection) => {
      if (!canEdit) return;
      const id = `e-${c.source}-${c.target}-${c.sourceHandle ?? "out"}`;
      setEdges((es) => addEdge(flowEdge({ id, source: c.source, target: c.target, sourceHandle: c.sourceHandle, targetHandle: c.targetHandle }), es));
      markDirty();
    },
    [canEdit, setEdges, markDirty],
  );

  function addNode(type: NodeType) {
    const meta = NODE_META[type];
    const maxX = nodes.reduce((m, n) => Math.max(m, n.position.x), -280);
    const sel = selected;
    const position = SUB_NODE_TYPES.has(type) && sel?.type === "ai_agent" ? { x: sel.position.x + 40, y: sel.position.y + 180 } : { x: maxX + 280, y: 200 };
    const id = newNodeId(type, graph.nodes);
    setNodes((ns) => [...ns, { id, type, position, data: structuredClone(meta.defaults) }]);
    setSelectedId(id);
    markDirty();
  }

  function updateNode(id: string, data: FlowData) {
    setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data } : n)));
    markDirty();
  }

  function deleteNode(id: string) {
    setNodes((ns) => ns.filter((n) => n.id !== id));
    setEdges((es) => es.filter((e) => e.source !== id && e.target !== id));
    setSelectedId(null);
    markDirty();
  }

  async function patch(body: Record<string, unknown>) {
    const res = await fetch(`/api/workflows/${workflow.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => ({ ok: false, error: res.statusText }))) as {
      ok: boolean;
      error?: string;
      issues?: ValidationIssue[];
      data?: { status: string; version: number; issues?: ValidationIssue[] };
    };
    if (!json.ok) {
      if (json.issues?.length) setServerIssues(json.issues);
      toast.error(json.error ?? "Couldn't save");
      return null;
    }
    return json.data!;
  }

  function save(publish = false) {
    start(async () => {
      const data = await patch({ name, owner_agent_key: ownerKey, graph, ...(publish ? { publish: true } : {}) });
      if (!data) return;
      setVersion(data.version);
      setStatus(data.status);
      setDirty(false);
      setUnpublished(!publish);
      toast.success(publish ? "Published. New runs use this version." : `Saved v${data.version}`);
      router.refresh();
    });
  }

  function pause() {
    start(async () => {
      const data = await patch({ status: "paused" });
      if (data) {
        setStatus(data.status);
        toast.success("Paused. No new runs start until you publish again.");
      }
    });
  }

  function runTest(sample: string) {
    start(async () => {
      setNodes((ns) => ns.map((n) => ({ ...n, data: { ...n.data, status: undefined } })));
      const res = await fetch(`/api/workflows/${workflow.id}/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sample, ...(canEdit && dirty ? { graph } : {}) }),
      });
      const json = (await res.json().catch(() => ({ ok: false }))) as { ok: boolean; error?: string; data?: TestResult; issues?: ValidationIssue[] };
      if (!json.ok || !json.data) {
        if (json.issues?.length) setServerIssues(json.issues);
        toast.error(json.error ?? "Test failed to start");
        return;
      }
      if (canEdit && dirty) setDirty(false);
      const result = json.data;
      setTest(result);
      // Light up nodes in order.
      result.steps.forEach((s, i) => {
        setTimeout(() => setNodes((ns) => ns.map((n) => (n.id === s.node_id ? { ...n, data: { ...n.data, status: s.status } } : n))), 150 * i);
      });
    });
  }

  const back = automation ? "/automations" : "/workflows";
  return (
    <div className="-mx-4 -mb-4 flex h-[calc(100vh-6rem)] flex-col overflow-hidden rounded-t-2xl border border-slate-200 sm:-mx-6 sm:-mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
        <div className="min-w-0">
          <Link
            href={back}
            className="mb-1 inline-flex max-w-full items-center gap-1 truncate rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-ink-muted hover:text-ink"
          >
            <ChevronLeft className="size-3" /> {automation ? "Automations" : "Workflows"}
          </Link>
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              markDirty();
            }}
            disabled={!canEdit}
            aria-label="Workflow name"
            className="block w-full min-w-0 truncate rounded-lg bg-transparent text-lg font-semibold text-ink focus:bg-slate-50 focus:outline-none sm:w-96"
          />
          <p className="flex flex-wrap items-center gap-x-1 text-xs text-ink-muted">
            Run by
            <select
              value={ownerKey ?? ""}
              disabled={!canEdit}
              onChange={(e) => {
                setOwnerKey(e.target.value || null);
                markDirty();
              }}
              className="rounded bg-transparent font-medium text-ink"
              aria-label="Agent that runs this workflow"
            >
              <option value="">no agent</option>
              {agents.map((a) => (
                <option key={a.key} value={a.key}>
                  {a.name}
                </option>
              ))}
            </select>
            · overseen by the Supervisor ·{" "}
            <Badge variant={status === "active" ? "success" : status === "paused" ? "warning" : "default"} data-testid="workflow-status">
              {status === "active" ? "Active" : status === "paused" ? "Paused" : "Draft"}
            </Badge>
            {workflow.createdByAi && <Badge variant="ai">Built with AI</Badge>}
            {automation && !automation.enabled && <Badge variant="warning">Automation is off</Badge>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs tabular-nums text-ink-muted">
            v{version}
            {dirty ? " · unsaved" : unpublished && status === "active" ? " · draft changes" : ""}
          </span>
          {canEdit && status === "active" && (
            <Button variant="outline" size="sm" onClick={pause} disabled={busy}>
              Pause
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => save(false)} disabled={!canEdit || busy}>
            <Save /> Save
          </Button>
          <Button variant="brand" size="sm" onClick={() => save(true)} disabled={!canEdit || busy || !validation.ok}>
            <Send /> {status === "active" ? "Publish" : "Publish & activate"}
          </Button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1">
        {paletteOpen && (
          <aside className="w-52 shrink-0 overflow-y-auto border-r border-slate-200 bg-white p-3" aria-label="Steps">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Add a step</p>
              <button onClick={() => setPaletteOpen(false)} aria-label="Hide steps" className="text-ink-muted hover:text-ink">
                <PanelLeftClose className="size-4" />
              </button>
            </div>
            {PALETTE_GROUPS.map((g) => (
              <div key={g} className="mb-3">
                <p className="mb-1 text-[11px] font-medium text-ink-muted">{g}</p>
                {NODE_TYPES.filter((t) => NODE_META[t].group === g).map((t) => {
                  const M = NODE_META[t];
                  return (
                    <button
                      key={t}
                      disabled={!canEdit}
                      onClick={() => addNode(t)}
                      className="mb-1 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50 disabled:opacity-50"
                    >
                      <span className="flex size-6 items-center justify-center rounded-md" style={{ background: `${M.tint}1A`, color: M.tint }}>
                        <M.icon className="size-3.5" />
                      </span>
                      {M.label}
                    </button>
                  );
                })}
              </div>
            ))}
          </aside>
        )}

        <div className="relative min-w-0 flex-1 bg-slate-50" data-testid="workflow-canvas">
          <ReactFlow<FlowNode, Edge>
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeDragStop={() => canEdit && markDirty()}
            onNodesDelete={markDirty}
            onEdgesDelete={markDirty}
            onConnect={onConnect}
            onNodeClick={(_, n) => setSelectedId(n.id)}
            onPaneClick={() => setSelectedId(null)}
            nodesDraggable={canEdit}
            nodesConnectable={canEdit}
            elementsSelectable
            deleteKeyCode={canEdit ? ["Backspace", "Delete"] : null}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            minZoom={0.2}
            proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={16} />
            <Controls showInteractive={false} />
            <Panel position="top-left">
              <div className="flex items-center gap-2">
                {!paletteOpen && (
                  <button onClick={() => setPaletteOpen(true)} aria-label="Show steps" className="rounded-full bg-white p-1.5 shadow-sm">
                    <PanelLeftOpen className="size-4" />
                  </button>
                )}
                <span className="rounded-full bg-white/90 px-3 py-1 text-xs text-ink-muted shadow-sm">
                  Drag to move · drag from a dot to connect · scroll to zoom
                </span>
              </div>
            </Panel>
            <Panel position="top-right">
              {issues.length > 0 ? (
                <div
                  className="max-w-xs rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 shadow-sm"
                  data-testid="workflow-issues"
                >
                  <p className="mb-1 font-medium">
                    {issues.length} thing{issues.length === 1 ? "" : "s"} to fix before publishing
                  </p>
                  <ul className="list-disc space-y-0.5 pl-4">
                    {issues.slice(0, 5).map((i, k) => (
                      <li key={k}>
                        {i.nodeId ? (
                          <button className="underline" onClick={() => setSelectedId(i.nodeId!)}>
                            {i.message}
                          </button>
                        ) : (
                          i.message
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs text-emerald-700 shadow-sm">Ready to publish</span>
              )}
            </Panel>
            <Panel position="bottom-center">
              <Button
                size="sm"
                className="rounded-full bg-ink text-white shadow-md hover:opacity-90"
                onClick={() => setTestOpen(true)}
                data-testid="test-workflow"
              >
                <FlaskConical /> Test workflow
              </Button>
            </Panel>
          </ReactFlow>
          {testOpen && (
            <TestPanel
              busy={busy}
              result={test}
              nodes={nodes}
              vars={labelVars}
              onRun={runTest}
              onClose={() => {
                setTestOpen(false);
                setNodes((ns) => ns.map((n) => ({ ...n, data: { ...n.data, status: undefined } })));
              }}
            />
          )}
        </div>

        {selected && (
          <aside className="w-80 shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-4" aria-label="Step settings">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold">{NODE_META[selected.type as NodeType].label}</p>
              <div className="flex gap-1">
                {canEdit && (
                  <button
                    onClick={() => deleteNode(selected.id)}
                    aria-label="Delete step"
                    className="rounded p-1 text-ink-muted hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="size-4" />
                  </button>
                )}
                <button onClick={() => setSelectedId(null)} aria-label="Close" className="rounded p-1 text-ink-muted hover:bg-slate-100">
                  <X className="size-4" />
                </button>
              </div>
            </div>
            <Inspector
              key={selected.id}
              type={selected.type as NodeType}
              data={selected.data}
              agents={agents}
              stages={stages}
              vars={labelVars}
              disabled={!canEdit}
              onChange={(d) => updateNode(selected.id, d)}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
