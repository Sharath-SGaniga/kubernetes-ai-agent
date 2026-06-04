# Thin re-exports kept for backwards compatibility.
# Implementation lives in the dedicated inspector modules.
from kubernetes.pod_inspector import inspect_pods
from kubernetes.events_analyzer import analyze_events
from kubernetes.deployment_inspector import inspect_deployments
from kubernetes.network_inspector import inspect_network

__all__ = ["inspect_pods", "analyze_events", "inspect_deployments", "inspect_network"]
