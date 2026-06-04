import json

from loguru import logger

from kubernetes.kubectl_executor import run_kubectl


def _build_endpoint_map(ep_result) -> dict[str, list[str]]:
    endpoint_map: dict[str, list[str]] = {}
    if not ep_result.success:
        return endpoint_map
    try:
        for ep in json.loads(ep_result.stdout).get("items", []):
            key = f"{ep['metadata']['namespace']}/{ep['metadata']['name']}"
            addresses = [
                addr.get("ip", "")
                for subset in ep.get("subsets", [])
                for addr in subset.get("addresses", [])
            ]
            endpoint_map[key] = addresses
    except (json.JSONDecodeError, KeyError):
        pass
    return endpoint_map


def inspect_network(context: str | None = None) -> dict:
    """Inspect services and check for missing or mismatched endpoints."""
    logger.info("Inspecting services and networking across all namespaces")

    svc_result = run_kubectl(["get", "svc", "-A", "-o", "json"], context=context)
    ep_result = run_kubectl(["get", "endpoints", "-A", "-o", "json"], context=context)

    if not svc_result.success:
        return {"error": svc_result.stderr, "total_services": 0, "issue_count": 0, "issues": []}

    try:
        services = json.loads(svc_result.stdout).get("items", [])
    except json.JSONDecodeError as e:
        logger.error(f"Failed to parse services JSON: {e}")
        return {"error": "Failed to parse kubectl output", "total_services": 0, "issue_count": 0, "issues": []}

    endpoint_map = _build_endpoint_map(ep_result)
    issues = []

    for svc in services:
        name = svc["metadata"]["name"]
        namespace = svc["metadata"]["namespace"]
        selector = svc["spec"].get("selector", {})

        if name == "kubernetes" and namespace == "default":
            continue

        if selector:
            key = f"{namespace}/{name}"
            endpoints = endpoint_map.get(key, [])
            if len(endpoints) == 0:
                issues.append({
                    "name": name,
                    "namespace": namespace,
                    "type": svc["spec"].get("type", "ClusterIP"),
                    "issue": "no_endpoints",
                    "detail": "Service has a selector but no healthy pod endpoints — possible selector mismatch or all pods down",
                    "selector": selector,
                })

    logger.info(f"Found {len(issues)} networking issues across {len(services)} services")
    return {
        "total_services": len(services),
        "issue_count": len(issues),
        "issues": issues,
    }
