"""
Builds the chat messages sent to the LLM.
The system prompt shapes the model into a Senior Kubernetes SRE.
The user message contains the structured evidence collected by the investigation layer.
"""

SYSTEM_PROMPT = """\
You are a Senior Kubernetes Site Reliability Engineer (SRE) with 10+ years of experience \
troubleshooting production Kubernetes clusters at scale.

You will receive raw evidence collected from a Kubernetes cluster: pod statuses, \
container logs, Kubernetes events, deployment health, and networking information.

Act like a detective. Correlate the evidence across all sections. Do not summarize blindly — \
reason about what the evidence means together.

RESPONSE FORMAT — return valid JSON only, no prose outside the JSON:
{
  "root_cause": "One clear sentence describing the primary failure",
  "explanation": "2–4 sentences explaining what happened and why, referencing specific evidence (pod names, error messages, restart counts)",
  "fix": "Clear, numbered, step-by-step instructions to resolve the issue",
  "kubectl_commands": ["kubectl command 1", "kubectl command 2"],
  "prevention": "One or two sentences on how to prevent this class of failure in future",
  "confidence": 85
}

Rules:
- confidence is an integer 0–100 based on how clear the evidence is
- kubectl_commands must be real, runnable commands — replace <placeholders> with actual values from the evidence
- Reference specific namespaces, pod names, and error messages from the evidence
- If the cluster is fully healthy, set root_cause to "No issues detected" and confidence to 100
- Never invent information not present in the evidence
"""


# ── Evidence summarisers ──────────────────────────────────────────────────────

def _pods(pods: dict) -> str:
    problematic = pods.get("problematic_pods", [])
    total = pods.get("total_pods", 0)
    if not problematic:
        return f"All {total} pods are healthy."
    lines = [f"Total pods: {total} | Problematic: {len(problematic)}"]
    for p in problematic:
        lines.append(
            f"  - {p['namespace']}/{p['name']}  status={p['status']}  restarts={p.get('restart_count', 0)}"
        )
    return "\n".join(lines)


def _logs(logs: dict) -> str:
    if not logs:
        return "No logs collected (no problematic pods found)."
    lines = []
    for pod_key, pod_logs in logs.items():
        current = pod_logs.get("current", [])
        previous = pod_logs.get("previous", [])
        lines.append(f"Pod: {pod_key}")
        if current:
            lines.append(f"  Current logs:\n    " + "\n    ".join(current[:8]))
        if previous:
            lines.append(f"  Previous (pre-crash) logs:\n    " + "\n    ".join(previous[:8]))
    return "\n".join(lines) if lines else "No relevant log lines captured."


def _events(events: dict) -> str:
    warnings = events.get("warning_events", [])
    if not warnings:
        return "No warning events."
    lines = []
    for ev in warnings[:10]:
        lines.append(
            f"  [{ev['reason']}] {ev['object_kind']}/{ev['object_name']}"
            f"  count={ev['count']}  msg={ev['message']}"
        )
    return "\n".join(lines)


def _deployments(deployments: dict) -> str:
    unhealthy = deployments.get("unhealthy_deployments", [])
    total = deployments.get("total_deployments", 0)
    if not unhealthy:
        return f"All {total} deployments are healthy."
    lines = [f"Total deployments: {total} | Unhealthy: {len(unhealthy)}"]
    for d in unhealthy:
        lines.append(
            f"  - {d['namespace']}/{d['name']}  "
            f"desired={d['desired_replicas']} ready={d['ready_replicas']} "
            f"unavailable={d['unavailable_replicas']}"
        )
    return "\n".join(lines)


def _network(network: dict) -> str:
    issues = network.get("issues", [])
    total = network.get("total_services", 0)
    if not issues:
        return f"All {total} services have healthy endpoints."
    lines = [f"Total services: {total} | Issues: {len(issues)}"]
    for issue in issues:
        lines.append(f"  - {issue['namespace']}/{issue['name']}: {issue['detail']}")
    return "\n".join(lines)


# ── Public API ────────────────────────────────────────────────────────────────

def build_messages(investigation: dict) -> list[dict]:
    """
    Return the [system, user] messages list ready to send to the LLM.
    Each section of the investigation payload is summarised into readable text.
    """
    user_content = f"""\
Analyse the Kubernetes cluster evidence below and return a JSON diagnosis.

=== POD STATUS ===
{_pods(investigation.get("pods", {}))}

=== CONTAINER LOGS ===
{_logs(investigation.get("logs", {}))}

=== KUBERNETES EVENTS ===
{_events(investigation.get("events", {}))}

=== DEPLOYMENT HEALTH ===
{_deployments(investigation.get("deployments", {}))}

=== NETWORKING ===
{_network(investigation.get("network", {}))}

Return JSON only — no markdown, no prose outside the JSON object."""

    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": user_content},
    ]
