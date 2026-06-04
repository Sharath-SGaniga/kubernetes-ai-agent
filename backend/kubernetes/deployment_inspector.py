import json

from loguru import logger

from kubernetes.kubectl_executor import run_kubectl


def _is_deployment_unhealthy(dep: dict) -> bool:
    spec = dep.get("spec", {})
    status = dep.get("status", {})

    desired = spec.get("replicas", 1)
    available = status.get("availableReplicas", 0)
    unavailable = status.get("unavailableReplicas", 0)

    if unavailable and unavailable > 0:
        return True
    if available < desired:
        return True

    for condition in status.get("conditions", []):
        if condition.get("type") == "Available" and condition.get("status") != "True":
            return True
        if condition.get("type") == "Progressing" and condition.get("status") == "False":
            return True

    return False


def inspect_deployments(context: str | None = None) -> dict:
    """Inspect all deployments and flag unhealthy ones."""
    logger.info("Inspecting deployments across all namespaces")
    result = run_kubectl(["get", "deployments", "-A", "-o", "json"], context=context)

    if not result.success:
        return {
            "error": result.stderr,
            "healthy": False,
            "total_deployments": 0,
            "unhealthy_deployments": [],
        }

    try:
        deployments = json.loads(result.stdout).get("items", [])
    except json.JSONDecodeError as e:
        logger.error(f"Failed to parse deployments JSON: {e}")
        return {
            "error": "Failed to parse kubectl output",
            "healthy": False,
            "total_deployments": 0,
            "unhealthy_deployments": [],
        }

    unhealthy = []
    for dep in deployments:
        if _is_deployment_unhealthy(dep):
            spec = dep.get("spec", {})
            status = dep.get("status", {})
            conditions = [
                {
                    "type": c.get("type"),
                    "status": c.get("status"),
                    "reason": c.get("reason"),
                    "message": c.get("message"),
                }
                for c in status.get("conditions", [])
            ]
            unhealthy.append({
                "name": dep["metadata"]["name"],
                "namespace": dep["metadata"]["namespace"],
                "desired_replicas": spec.get("replicas", 1),
                "ready_replicas": status.get("readyReplicas", 0),
                "available_replicas": status.get("availableReplicas", 0),
                "unavailable_replicas": status.get("unavailableReplicas", 0),
                "conditions": conditions,
            })

    logger.info(f"Found {len(unhealthy)} unhealthy deployments out of {len(deployments)} total")
    return {
        "healthy": len(unhealthy) == 0,
        "total_deployments": len(deployments),
        "unhealthy_deployments": unhealthy,
    }
