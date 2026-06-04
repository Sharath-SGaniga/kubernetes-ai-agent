"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { insforge } from "@/lib/insforge";
import { runInvestigation, getClusters } from "@/services/api";
import type { Diagnosis, InvestigationHistoryItem, ClusterInfo } from "@/types";

const STEPS = [
  { id: "pods",        label: "Checking Pods",          icon: "⬡" },
  { id: "logs",        label: "Reading Logs",           icon: "≡" },
  { id: "events",      label: "Analyzing Events",       icon: "◎" },
  { id: "deployments", label: "Inspecting Deployments", icon: "⊞" },
  { id: "networking",  label: "Checking Networking",    icon: "⬡" },
  { id: "ai",          label: "AI Reasoning",           icon: "✦" },
  { id: "done",        label: "Root Cause Found",       icon: "✓" },
];

const STEP_DELAYS_MS = [3_000, 7_000, 11_000, 15_000, 19_000, 24_000];

// ─── Root ─────────────────────────────────────────────────────────────────────
export default function Dashboard() {
  const router = useRouter();

  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [clusters, setClusters] = useState<ClusterInfo[]>([]);
  const [clustersLoading, setClustersLoading] = useState(true);
  const [selectedContext, setSelectedContext] = useState<string>("");

  const [isRunning, setIsRunning] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);
  const [diagnosis, setDiagnosis] = useState<Diagnosis | null>(null);
  const [clusterHealthy, setClusterHealthy] = useState<boolean | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [hasRun, setHasRun] = useState(false);

  const [history, setHistory] = useState<InvestigationHistoryItem[]>([]);

  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const channelRef = useRef<string | null>(null);

  useEffect(() => {
    insforge.auth.getCurrentUser().then(({ data }) => {
      if (!data?.user) {
        router.push("/login");
      } else {
        setUser({ id: data.user.id, email: data.user.email });
        setAuthLoading(false);
        fetchHistory(data.user.id);
      }
    });
  }, [router]);

  useEffect(() => {
    getClusters()
      .then((list) => {
        setClusters(list);
        const current = list.find((c) => c.is_current);
        if (current) setSelectedContext(current.context);
        else if (list.length > 0) setSelectedContext(list[0].context);
      })
      .catch(() => {})
      .finally(() => setClustersLoading(false));
  }, []);

  async function fetchHistory(userId: string) {
    const { data } = await insforge.database
      .from("investigations")
      .select("id, root_cause, confidence, status, created_at, raw_investigation")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(10);
    if (data) setHistory(data as InvestigationHistoryItem[]);
  }

  async function saveToHistory(
    userId: string,
    result: Awaited<ReturnType<typeof runInvestigation>>,
    context: string
  ) {
    await insforge.database.from("investigations").insert([{
      user_id: userId,
      root_cause: result.diagnosis.root_cause,
      explanation: result.diagnosis.explanation,
      fix: result.diagnosis.fix,
      kubectl_commands: result.diagnosis.kubectl_commands ?? [],
      confidence: result.diagnosis.confidence,
      namespace: "all",
      status: "completed",
      raw_investigation: { ...result.investigation, cluster_context: context || "default" },
    }]);
    await fetchHistory(userId);
  }

  async function handleSignOut() {
    await insforge.auth.signOut();
    router.push("/login");
  }

  async function investigate() {
    if (isRunning || !user) return;

    setIsRunning(true);
    setHasRun(true);
    setCompletedCount(0);
    setDiagnosis(null);
    setClusterHealthy(null);
    setApiError(null);

    const channel = `investigation:${Date.now()}`;
    channelRef.current = channel;

    try {
      await insforge.realtime.connect();
      await insforge.realtime.subscribe(channel);
      insforge.realtime.on("step_done", () => setCompletedCount((n) => n + 1));

      timersRef.current = STEP_DELAYS_MS.map((delay) =>
        setTimeout(async () => {
          try { await insforge.realtime.publish(channel, "step_done", {}); }
          catch { setCompletedCount((n) => n + 1); }
        }, delay)
      );

      const result = await runInvestigation(selectedContext || undefined);

      timersRef.current.forEach(clearTimeout);
      setCompletedCount(STEPS.length);

      const inv = result.investigation as Record<string, unknown>;
      const isHealthy =
        (inv.pods as Record<string, unknown>)?.healthy === true &&
        (inv.deployments as Record<string, unknown>)?.healthy === true &&
        ((inv.network as Record<string, unknown>)?.issue_count as number) === 0 &&
        ((inv.events as Record<string, unknown>)?.warning_count as number) === 0;

      setClusterHealthy(isHealthy);
      setDiagnosis(result.diagnosis);

      await saveToHistory(user.id, result, selectedContext);
    } catch (err: unknown) {
      timersRef.current.forEach(clearTimeout);
      let msg = "Investigation failed. Please try again.";
      if (err instanceof Error) msg = err.message;
      const axiosErr = err as { response?: { data?: { detail?: string } } };
      if (axiosErr?.response?.data?.detail) msg = axiosErr.response.data.detail;
      setApiError(msg);
    } finally {
      try {
        insforge.realtime.off("step_done", () => {});
        await insforge.realtime.unsubscribe(channel);
      } catch { /* ignore */ }
      channelRef.current = null;
      setIsRunning(false);
    }
  }

  if (authLoading) {
    return (
      <div className="min-h-screen dot-bg flex items-center justify-center">
        <div className="w-5 h-5 rounded-full border-2 border-blue-500/30 border-t-blue-500 animate-spin-step" />
      </div>
    );
  }

  return (
    <div className="min-h-screen dot-bg flex flex-col">
      {/* Background orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-60 -left-60 w-[500px] h-[500px] bg-blue-600/[0.07] rounded-full blur-3xl" />
        <div className="absolute top-1/2 -right-60 w-[400px] h-[400px] bg-violet-600/[0.06] rounded-full blur-3xl" />
      </div>

      {/* ── Header ── */}
      <header className="relative z-10 flex items-center justify-between px-6 h-14 border-b border-white/[0.06] bg-black/20 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-blue-500/15 border border-blue-500/25 flex items-center justify-center">
            <KubeIcon className="w-4 h-4 text-blue-400" />
          </div>
          <span className="font-semibold text-white text-sm tracking-tight">
            AI Kubernetes Agent
          </span>
        </div>
        <div className="flex items-center gap-4">
          <span className="hidden sm:block text-xs text-slate-500">{user?.email}</span>
          <button
            onClick={handleSignOut}
            className="text-xs text-slate-500 hover:text-slate-300 transition-colors flex items-center gap-1.5"
          >
            Sign out
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
          </button>
        </div>
      </header>

      {/* ── Body ── */}
      <div className="relative z-10 flex flex-1 max-w-screen-xl mx-auto w-full px-4 py-6 gap-5">

        {/* ── Sidebar ── */}
        <aside className="w-64 flex-shrink-0 flex flex-col gap-4">

          {/* Cluster list */}
          <div className="glass rounded-2xl p-4 flex flex-col gap-1">
            <div className="flex items-center gap-2 px-1 pb-3 mb-1 border-b border-white/[0.06]">
              <ServerIcon className="w-3.5 h-3.5 text-slate-500" />
              <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-widest">
                Clusters
              </span>
            </div>

            {clustersLoading ? (
              <div className="space-y-2 py-1">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-11 rounded-lg bg-white/[0.04] animate-pulse" />
                ))}
              </div>
            ) : clusters.length === 0 ? (
              <div className="py-4 text-center">
                <p className="text-xs text-amber-400/80">No clusters found</p>
                <p className="text-[10px] text-slate-600 mt-1">Check kubectl config</p>
              </div>
            ) : (
              <div className="space-y-1">
                {clusters.map((c) => (
                  <ClusterCard
                    key={c.context}
                    cluster={c}
                    selected={selectedContext === c.context}
                    disabled={isRunning}
                    onClick={() => !isRunning && setSelectedContext(c.context)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Investigate button */}
          <button
            onClick={investigate}
            disabled={isRunning || clusters.length === 0}
            className={`
              relative w-full py-3 rounded-xl text-sm font-semibold transition-all duration-200
              ${isRunning || clusters.length === 0
                ? "bg-blue-600/30 text-blue-400/50 cursor-not-allowed"
                : "bg-blue-600 hover:bg-blue-500 text-white active:scale-[0.98] shadow-[0_0_20px_rgba(59,130,246,0.3)] hover:shadow-[0_0_28px_rgba(59,130,246,0.5)]"
              }
            `}
          >
            {isRunning ? (
              <span className="flex items-center justify-center gap-2">
                <div className="w-3.5 h-3.5 rounded-full border-2 border-blue-300/40 border-t-blue-300 animate-spin-step" />
                Investigating…
              </span>
            ) : (
              "Investigate Cluster"
            )}
          </button>

          {selectedContext && !isRunning && (
            <p className="text-center text-[10px] text-slate-600 -mt-2">
              {selectedContext}
            </p>
          )}
        </aside>

        {/* ── Main ── */}
        <main className="flex-1 min-w-0 flex flex-col gap-5">

          {/* Error */}
          {apiError && (
            <div className="animate-fade-up rounded-2xl bg-red-500/[0.08] border border-red-500/20 px-5 py-4">
              <div className="flex items-start gap-3">
                <div className="w-5 h-5 rounded-full bg-red-500/20 border border-red-500/30 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <span className="text-red-400 text-xs font-bold">!</span>
                </div>
                <div>
                  <p className="text-sm font-medium text-red-300 mb-1">Investigation Failed</p>
                  <pre className="text-xs text-red-400/80 whitespace-pre-wrap font-sans leading-relaxed">{apiError}</pre>
                </div>
              </div>
            </div>
          )}

          {/* Progress */}
          {(isRunning || (hasRun && completedCount > 0 && !diagnosis)) && (
            <ProgressCard
              steps={STEPS}
              completedCount={completedCount}
              isRunning={isRunning}
              context={selectedContext}
            />
          )}

          {/* Healthy state */}
          {clusterHealthy && diagnosis && !apiError && (
            <div className="animate-fade-up glass rounded-2xl px-6 py-8 text-center">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 mb-4">
                <svg className="w-7 h-7 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h2 className="text-lg font-semibold text-emerald-300">Cluster Healthy</h2>
              <p className="text-sm text-slate-400 mt-1">
                No critical issues detected in{" "}
                <span className="text-slate-300 font-medium">{selectedContext}</span>
              </p>
            </div>
          )}

          {/* Diagnosis */}
          {diagnosis && !clusterHealthy && !apiError && (
            <DiagnosisCard diagnosis={diagnosis} />
          )}

          {/* Empty state */}
          {!hasRun && !isRunning && !apiError && (
            <EmptyState clustersReady={clusters.length > 0} />
          )}

          {/* History */}
          {history.length > 0 && (
            <HistoryCard history={history} />
          )}

        </main>
      </div>
    </div>
  );
}

// ─── Cluster card ─────────────────────────────────────────────────────────────
function ClusterCard({
  cluster,
  selected,
  disabled,
  onClick,
}: {
  cluster: ClusterInfo;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`
        w-full text-left px-3 py-2.5 rounded-xl transition-all duration-150
        ${selected ? "selected-cluster" : "hover:bg-white/[0.04] border border-transparent"}
        ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}
      `}
    >
      <div className="flex items-center gap-2.5">
        <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 transition-colors ${
          selected ? "bg-blue-400" : "bg-slate-600"
        }`} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-white truncate">{cluster.context}</p>
          {cluster.cluster !== cluster.context && (
            <p className="text-[10px] text-slate-600 truncate mt-0.5">{cluster.cluster}</p>
          )}
        </div>
        {cluster.is_current && (
          <span className="text-[9px] font-medium bg-slate-700/70 text-slate-400 px-1.5 py-0.5 rounded-md flex-shrink-0">
            active
          </span>
        )}
      </div>
    </button>
  );
}

// ─── Progress card ────────────────────────────────────────────────────────────
function ProgressCard({
  steps,
  completedCount,
  isRunning,
  context,
}: {
  steps: typeof STEPS;
  completedCount: number;
  isRunning: boolean;
  context: string;
}) {
  return (
    <div className="animate-fade-up glass rounded-2xl p-5">
      <div className="flex items-center gap-3 mb-5 pb-4 border-b border-white/[0.06]">
        {isRunning && (
          <div className="w-5 h-5 rounded-full border-2 border-blue-500/30 border-t-blue-400 animate-spin-step flex-shrink-0" />
        )}
        <div>
          <p className="text-sm font-medium text-white">
            {isRunning ? "Investigating cluster…" : "Investigation complete"}
          </p>
          {context && (
            <p className="text-xs text-slate-500 mt-0.5">{context}</p>
          )}
        </div>
      </div>

      <div className="space-y-1 stagger">
        {steps.map((step, idx) => {
          const done = idx < completedCount;
          const active = idx === completedCount && isRunning;

          return (
            <div
              key={step.id}
              className={`
                flex items-center gap-3 px-3 py-2 rounded-lg transition-all duration-300 animate-fade-in
                ${active ? "bg-blue-500/[0.08]" : ""}
              `}
            >
              {/* Status icon */}
              <div className="w-5 h-5 flex items-center justify-center flex-shrink-0">
                {done ? (
                  <div className="w-4 h-4 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center">
                    <svg className="w-2.5 h-2.5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                ) : active ? (
                  <div className="w-4 h-4 rounded-full border-2 border-blue-400/40 border-t-blue-400 animate-spin-step" />
                ) : (
                  <div className="w-4 h-4 rounded-full border border-slate-700" />
                )}
              </div>

              <span className={`text-xs font-medium transition-colors ${
                done ? "text-emerald-400" : active ? "text-blue-300" : "text-slate-600"
              }`}>
                {step.label}
              </span>

              {active && (
                <span className="ml-auto text-[10px] text-blue-400/60 animate-pulse">running</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Diagnosis card ───────────────────────────────────────────────────────────
function DiagnosisCard({ diagnosis }: { diagnosis: Diagnosis }) {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  async function copyCmd(cmd: string, idx: number) {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1800);
    } catch { /* ignore */ }
  }

  return (
    <div className="animate-fade-up glass rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="px-6 pt-5 pb-4 border-b border-white/[0.06]">
        <div className="flex items-start gap-4 justify-between">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center flex-shrink-0 mt-0.5">
              <svg className="w-4 h-4 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-widest mb-1">Root Cause</p>
              <h2 className="text-base font-semibold text-white leading-snug">{diagnosis.root_cause}</h2>
            </div>
          </div>
          <ConfidenceBadge value={diagnosis.confidence} />
        </div>
      </div>

      {/* Sections */}
      <div className="divide-y divide-white/[0.05]">
        {diagnosis.explanation && (
          <DiagSection
            label="Explanation"
            icon={<InfoIcon />}
            iconBg="bg-slate-500/10 border-slate-500/20"
            iconColor="text-slate-400"
          >
            <p className="text-sm text-slate-300 leading-relaxed">{diagnosis.explanation}</p>
          </DiagSection>
        )}

        {diagnosis.fix && (
          <DiagSection
            label="Suggested Fix"
            icon={<WrenchIcon />}
            iconBg="bg-blue-500/10 border-blue-500/20"
            iconColor="text-blue-400"
          >
            <div className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
              {diagnosis.fix}
            </div>
          </DiagSection>
        )}

        {diagnosis.kubectl_commands?.length > 0 && (
          <DiagSection
            label="kubectl Commands"
            icon={<TerminalIcon />}
            iconBg="bg-emerald-500/10 border-emerald-500/20"
            iconColor="text-emerald-400"
          >
            <div className="space-y-2">
              {diagnosis.kubectl_commands.map((cmd, i) => (
                <div key={i} className="terminal relative group">
                  <div className="flex items-start gap-0">
                    <span className="px-3 py-2.5 text-slate-600 text-xs select-none">$</span>
                    <code className="flex-1 py-2.5 pr-10 text-xs text-emerald-300 break-all leading-relaxed">
                      {cmd}
                    </code>
                    <button
                      onClick={() => copyCmd(cmd, i)}
                      className="absolute right-2 top-2 opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded-md hover:bg-white/[0.06]"
                      title="Copy command"
                    >
                      {copiedIdx === i ? (
                        <svg className="w-3.5 h-3.5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      ) : (
                        <svg className="w-3.5 h-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </DiagSection>
        )}

        {diagnosis.prevention && (
          <DiagSection
            label="Prevention"
            icon={<ShieldIcon />}
            iconBg="bg-violet-500/10 border-violet-500/20"
            iconColor="text-violet-400"
          >
            <p className="text-sm text-slate-400 leading-relaxed">{diagnosis.prevention}</p>
          </DiagSection>
        )}
      </div>
    </div>
  );
}

function DiagSection({
  label,
  icon,
  iconBg,
  iconColor,
  children,
}: {
  label: string;
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="px-6 py-4">
      <div className="flex items-center gap-2 mb-3">
        <div className={`w-5 h-5 rounded-md border flex items-center justify-center flex-shrink-0 ${iconBg} ${iconColor}`}>
          {icon}
        </div>
        <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-widest">
          {label}
        </span>
      </div>
      {children}
    </div>
  );
}

// ─── History card ─────────────────────────────────────────────────────────────
function HistoryCard({ history }: { history: InvestigationHistoryItem[] }) {
  return (
    <div className="glass rounded-2xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-white/[0.06] flex items-center gap-2">
        <ClockIcon className="w-3.5 h-3.5 text-slate-500" />
        <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-widest">
          Recent Investigations
        </span>
      </div>
      <div className="divide-y divide-white/[0.05]">
        {history.map((item) => (
          <div key={item.id} className="flex items-center justify-between px-5 py-3 hover:bg-white/[0.02] transition-colors">
            <div className="min-w-0 flex-1 pr-4">
              <p className="text-xs font-medium text-slate-200 truncate">{item.root_cause}</p>
              <div className="flex items-center gap-2 mt-0.5">
                {item.raw_investigation?.cluster_context && (
                  <span className="text-[10px] text-slate-600">{item.raw_investigation.cluster_context}</span>
                )}
                <span className="text-[10px] text-slate-600">
                  {new Date(item.created_at).toLocaleString()}
                </span>
              </div>
            </div>
            <ConfidenceBadge value={item.confidence} small />
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Empty state ──────────────────────────────────────────────────────────────
function EmptyState({ clustersReady }: { clustersReady: boolean }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center py-20 text-center animate-fade-in">
      <div className="w-16 h-16 rounded-2xl bg-blue-500/[0.08] border border-blue-500/15 flex items-center justify-center mb-5">
        <KubeIcon className="w-9 h-9 text-blue-500/50" />
      </div>
      <h3 className="text-sm font-medium text-slate-300">
        {clustersReady ? "Ready to investigate" : "No clusters found"}
      </h3>
      <p className="text-xs text-slate-600 mt-1.5 max-w-xs">
        {clustersReady
          ? "Select a cluster from the sidebar and click Investigate to begin."
          : "Make sure kubectl is installed and your kubeconfig is configured."}
      </p>
    </div>
  );
}

// ─── Confidence badge ─────────────────────────────────────────────────────────
function ConfidenceBadge({ value, small = false }: { value: number; small?: boolean }) {
  const { text, bg, border } =
    value >= 80
      ? { text: "text-emerald-300", bg: "bg-emerald-500/10", border: "border-emerald-500/25" }
      : value >= 50
      ? { text: "text-amber-300", bg: "bg-amber-500/10", border: "border-amber-500/25" }
      : { text: "text-slate-400", bg: "bg-slate-500/10", border: "border-slate-500/20" };

  return (
    <span className={`
      inline-flex items-center gap-1 rounded-full border font-semibold flex-shrink-0
      ${text} ${bg} ${border}
      ${small ? "text-[10px] px-2 py-0.5" : "text-xs px-2.5 py-1"}
    `}>
      <span className={`w-1.5 h-1.5 rounded-full ${
        value >= 80 ? "bg-emerald-400" : value >= 50 ? "bg-amber-400" : "bg-slate-500"
      }`} />
      {value}%
    </span>
  );
}

// ─── Icon helpers ─────────────────────────────────────────────────────────────
function KubeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M12 2L3 7v10l9 5 9-5V7L12 2z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M12 2v20M3 7l9 5 9-5" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function ServerIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M5 12a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2M5 12a2 2 0 00-2 2v4a2 2 0 002 2h14a2 2 0 002-2v-4a2 2 0 00-2-2" />
    </svg>
  );
}

function ClockIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth={2}>
      <circle cx="12" cy="12" r="9" />
      <path strokeLinecap="round" d="M12 7v5l3 3" />
    </svg>
  );
}

function InfoIcon() {
  return (
    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

function WrenchIcon() {
  return (
    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 11-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 004.486-6.336l-3.276 3.277a3.004 3.004 0 01-2.25-2.25l3.276-3.276a4.5 4.5 0 00-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085m-1.745 1.437L5.909 7.5H4.5L2.25 3.75l1.5-1.5L7.5 4.5v1.409l4.26 4.26m-1.745 1.437l1.745-1.437m6.615 8.206L15.75 15.75M4.867 19.125h.008v.008h-.008v-.008z" />
    </svg>
  );
}

function TerminalIcon() {
  return (
    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 7.5l3 2.25-3 2.25m4.5 0h3m-9 8.25h13.5A2.25 2.25 0 0021 18V6a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 6v12a2.25 2.25 0 002.25 2.25z" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
    </svg>
  );
}

