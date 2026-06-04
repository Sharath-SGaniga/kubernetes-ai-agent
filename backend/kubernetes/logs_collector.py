from loguru import logger

from kubernetes.kubectl_executor import run_kubectl

_ERROR_KEYWORDS = (
    "exception", "error", "fatal", "failed", "failure",
    "traceback", "panic", "refused", "timeout", "crash",
    "oomkilled", "cannot", "unable", "connection refused",
    "no such file", "missing", "not found", "env",
)

TAIL_LINES = 100
MAX_RELEVANT_LINES = 30


def _relevant_lines(raw: str) -> list[str]:
    matched = [line for line in raw.splitlines() if any(kw in line.lower() for kw in _ERROR_KEYWORDS)]
    if matched:
        return matched[:MAX_RELEVANT_LINES]
    return raw.splitlines()[-10:]


def _collect_pod_logs(name: str, namespace: str, context: str | None = None) -> dict:
    logs: dict = {}

    current = run_kubectl(
        ["logs", name, "-n", namespace, f"--tail={TAIL_LINES}"],
        context=context,
    )
    if current.success and current.stdout:
        logs["current"] = _relevant_lines(current.stdout)
    else:
        logs["current"] = []

    previous = run_kubectl(
        ["logs", name, "-n", namespace, f"--tail={TAIL_LINES}", "--previous"],
        context=context,
    )
    if previous.success and previous.stdout:
        logs["previous"] = _relevant_lines(previous.stdout)

    return logs


def collect_logs(problematic_pods: list[dict], context: str | None = None) -> dict:
    """Collect logs for each problematic pod."""
    logger.info(f"Collecting logs for {len(problematic_pods)} problematic pods")
    pod_logs: dict = {}

    for pod in problematic_pods:
        name = pod["name"]
        namespace = pod["namespace"]
        key = f"{namespace}/{name}"
        logger.info(f"Fetching logs: {key}")
        pod_logs[key] = _collect_pod_logs(name, namespace, context=context)

    return pod_logs
