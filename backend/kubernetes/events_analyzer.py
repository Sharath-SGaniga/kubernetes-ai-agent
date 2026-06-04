import json

from loguru import logger

from kubernetes.kubectl_executor import run_kubectl

WARNING_REASONS = {
    "FailedScheduling",
    "BackOff",
    "FailedMount",
    "FailedPull",
    "ErrImagePull",
    "Unhealthy",
    "Failed",
    "FailedCreate",
    "FailedAttachVolume",
    "NodeNotReady",
    "OOMKilling",
    "Evicted",
    "FailedKillPod",
    "NetworkNotReady",
}

MAX_WARNING_EVENTS = 50


def analyze_events(context: str | None = None) -> dict:
    """Read all cluster events and surface warning-level ones."""
    logger.info("Analyzing Kubernetes events across all namespaces")
    result = run_kubectl(["get", "events", "-A", "-o", "json"], context=context)

    if not result.success:
        return {"error": result.stderr, "total_events": 0, "warning_count": 0, "warning_events": []}

    try:
        events = json.loads(result.stdout).get("items", [])
    except json.JSONDecodeError as e:
        logger.error(f"Failed to parse events JSON: {e}")
        return {"error": "Failed to parse kubectl output", "total_events": 0, "warning_count": 0, "warning_events": []}

    warnings = []
    for event in events:
        reason = event.get("reason", "")
        event_type = event.get("type", "")

        if event_type == "Warning" or reason in WARNING_REASONS:
            involved = event.get("involvedObject", {})
            warnings.append({
                "namespace": event.get("metadata", {}).get("namespace", ""),
                "reason": reason,
                "message": event.get("message", ""),
                "object_kind": involved.get("kind", ""),
                "object_name": involved.get("name", ""),
                "count": event.get("count", 1),
                "last_seen": event.get("lastTimestamp", ""),
            })

    warnings.sort(key=lambda e: e.get("count", 0), reverse=True)

    logger.info(f"Found {len(warnings)} warning events out of {len(events)} total")
    return {
        "total_events": len(events),
        "warning_count": len(warnings),
        "warning_events": warnings[:MAX_WARNING_EVENTS],
    }
