import json

from loguru import logger

from kubernetes.kubectl_executor import run_kubectl

UNHEALTHY_WAITING = {
    "CrashLoopBackOff",
    "ImagePullBackOff",
    "ErrImagePull",
    "ContainerCreating",
    "CreateContainerConfigError",
    "CreateContainerError",
    "InvalidImageName",
}

UNHEALTHY_TERMINATED = {
    "Error",
    "OOMKilled",
    "Evicted",
}


def _effective_status(pod: dict) -> str:
    container_statuses = (
        pod.get("status", {}).get("containerStatuses", [])
        + pod.get("status", {}).get("initContainerStatuses", [])
    )
    for cs in container_statuses:
        state = cs.get("state", {})
        waiting_reason = state.get("waiting", {}).get("reason", "")
        terminated_reason = state.get("terminated", {}).get("reason", "")
        if waiting_reason in UNHEALTHY_WAITING:
            return waiting_reason
        if terminated_reason in UNHEALTHY_TERMINATED:
            return terminated_reason
    return pod.get("status", {}).get("phase", "Unknown")


def _is_unhealthy(pod: dict) -> bool:
    status = _effective_status(pod)
    if status in UNHEALTHY_WAITING | UNHEALTHY_TERMINATED:
        return True
    if status == "Pending":
        return True
    if status not in ("Running", "Succeeded"):
        return True
    for cs in pod.get("status", {}).get("containerStatuses", []):
        if not cs.get("ready", False):
            return True
    return False


def inspect_pods(context: str | None = None) -> dict:
    """Get all pods and identify any that are unhealthy."""
    logger.info("Inspecting pods across all namespaces")
    result = run_kubectl(["get", "pods", "-A", "-o", "json"], context=context)

    if not result.success:
        return {
            "error": result.stderr,
            "healthy": False,
            "total_pods": 0,
            "problematic_pods": [],
        }

    try:
        pods = json.loads(result.stdout).get("items", [])
    except json.JSONDecodeError as e:
        logger.error(f"Failed to parse pod JSON: {e}")
        return {
            "error": "Failed to parse kubectl output",
            "healthy": False,
            "total_pods": 0,
            "problematic_pods": [],
        }

    problematic = []
    for pod in pods:
        if _is_unhealthy(pod):
            restart_count = sum(
                cs.get("restartCount", 0)
                for cs in pod.get("status", {}).get("containerStatuses", [])
            )
            problematic.append({
                "name": pod["metadata"]["name"],
                "namespace": pod["metadata"]["namespace"],
                "status": _effective_status(pod),
                "restart_count": restart_count,
            })

    logger.info(f"Found {len(problematic)} problematic pods out of {len(pods)} total")
    return {
        "healthy": len(problematic) == 0,
        "total_pods": len(pods),
        "problematic_pods": problematic,
    }
