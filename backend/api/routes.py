from fastapi import APIRouter, HTTPException
from loguru import logger
from pydantic import BaseModel

from kubernetes.kubeconfig_reader import list_contexts
from services.investigation import run_investigation
from services.insforge_client import save_investigation
from ai.agent import analyze_cluster_state

router = APIRouter()


class InvestigateRequest(BaseModel):
    context: str | None = None


def _friendly_error(raw: str) -> str:
    """Convert raw kubectl/system errors into beginner-friendly messages."""
    msg = raw.lower()

    if "kubectl not found" in msg or "no such file" in msg:
        return (
            "kubectl is not installed or not found in PATH.\n\n"
            "Please install kubectl: https://kubernetes.io/docs/tasks/tools/"
        )
    if "connection refused" in msg or "unable to connect" in msg or "dial tcp" in msg:
        return (
            "Unable to connect to the Kubernetes cluster.\n\n"
            "Please verify:\n"
            "- The cluster is running\n"
            "- Your kubeconfig is correct\n"
            "- kubectl can reach the cluster API server"
        )
    if "kubeconfig" in msg or "no configuration" in msg:
        return (
            "kubeconfig file not found or invalid.\n\n"
            "Please verify:\n"
            "- ~/.kube/config exists\n"
            "- The selected cluster context is valid\n"
            "- kubectl config get-contexts shows your cluster"
        )
    if "unauthorized" in msg or "forbidden" in msg:
        return (
            "Authentication failed — insufficient permissions to access this cluster.\n\n"
            "Please verify:\n"
            "- Your kubeconfig credentials are valid and not expired\n"
            "- You have the required RBAC permissions"
        )
    if "timed out" in msg or "timeout" in msg:
        return (
            "The cluster investigation timed out.\n\n"
            "This usually means the cluster API server is slow or unreachable.\n"
            "Please check cluster health and try again."
        )
    if "openrouter" in msg or "llm" in msg or "api key" in msg:
        return (
            "AI analysis failed — could not reach the language model.\n\n"
            "Please verify OPENROUTER_API_KEY is set correctly in backend/.env"
        )

    return raw


@router.get("/health")
async def health_check():
    return {"status": "healthy", "service": "ai-kubernetes-agent"}


@router.get("/clusters")
async def get_clusters():
    """Return all contexts available in the local kubeconfig."""
    try:
        contexts = list_contexts()
        return {"clusters": contexts}
    except Exception as e:
        logger.error(f"Failed to list clusters: {e}")
        raise HTTPException(
            status_code=500,
            detail=_friendly_error(str(e)),
        )


@router.post("/investigate")
async def investigate(body: InvestigateRequest = InvestigateRequest()):
    """
    Full investigation + AI diagnosis pipeline.

    Body (optional JSON):
      { "context": "kind-test-cluster" }

    Flow:
      1. Collect Kubernetes evidence (pods, logs, events, deployments, networking)
      2. Send evidence to the AI agent (OpenRouter LLM)
      3. Return structured diagnosis + raw investigation data
    """
    context = body.context or None
    logger.info(f"Investigation request received (context={context or 'current'})")

    try:
        # Phase 1 — evidence collection
        logger.info("Phase 1: Collecting Kubernetes evidence")
        investigation = await run_investigation(context=context)

        # Check if cluster was even reachable (pods section will have an error key)
        pods_error = investigation.get("pods", {}).get("error", "")
        if pods_error:
            friendly = _friendly_error(pods_error)
            raise HTTPException(status_code=503, detail=friendly)

        # Phase 2 — AI reasoning
        logger.info("Phase 2: Running AI reasoning")
        diagnosis = await analyze_cluster_state(investigation)

        # Phase 3 — Persist to InsForge (best-effort, never blocks response)
        await save_investigation(
            cluster_context=context or "default",
            diagnosis=diagnosis,
            investigation=investigation,
        )

        return {
            "status": "success",
            "diagnosis": diagnosis,
            "investigation": investigation,
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Investigation pipeline failed: {e}")
        raise HTTPException(status_code=500, detail=_friendly_error(str(e)))
