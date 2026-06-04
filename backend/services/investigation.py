import asyncio

from loguru import logger

from kubernetes.pod_inspector import inspect_pods
from kubernetes.logs_collector import collect_logs
from kubernetes.events_analyzer import analyze_events
from kubernetes.deployment_inspector import inspect_deployments
from kubernetes.network_inspector import inspect_network


async def run_investigation(context: str | None = None) -> dict:
    """
    Orchestrate all inspection steps and return a single evidence payload.

    Args:
        context: kubectl context name (cluster). Uses current context if None.
    """
    logger.info(f"Starting Kubernetes cluster investigation (context={context or 'current'})")

    logger.info("Step 1/5: Inspecting pods")
    pods = await asyncio.to_thread(inspect_pods, context)

    logger.info("Step 2/5: Collecting logs from problematic pods")
    logs = await asyncio.to_thread(collect_logs, pods.get("problematic_pods", []), context)

    logger.info("Step 3/5: Analyzing events")
    events = await asyncio.to_thread(analyze_events, context)

    logger.info("Step 4/5: Inspecting deployments")
    deployments = await asyncio.to_thread(inspect_deployments, context)

    logger.info("Step 5/5: Checking networking")
    network = await asyncio.to_thread(inspect_network, context)

    logger.info("Investigation complete")
    return {
        "context": context,
        "pods": pods,
        "logs": logs,
        "events": events,
        "deployments": deployments,
        "network": network,
    }
