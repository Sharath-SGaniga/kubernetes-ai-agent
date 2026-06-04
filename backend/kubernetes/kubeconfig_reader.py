import subprocess
from loguru import logger


def list_contexts() -> list[dict]:
    """Return all contexts from the kubeconfig as a list of dicts."""
    try:
        result = subprocess.run(
            ["kubectl", "config", "get-contexts", "--no-headers", "-o", "name"],
            capture_output=True,
            text=True,
            timeout=10,
        )
        if result.returncode != 0:
            logger.warning(f"kubectl config get-contexts failed: {result.stderr.strip()}")
            return []

        context_names = [line.strip() for line in result.stdout.strip().splitlines() if line.strip()]

        # Get current context
        current_result = subprocess.run(
            ["kubectl", "config", "current-context"],
            capture_output=True,
            text=True,
            timeout=10,
        )
        current = current_result.stdout.strip() if current_result.returncode == 0 else ""

        contexts = []
        for name in context_names:
            # Get cluster name for this context
            cluster_result = subprocess.run(
                ["kubectl", "config", "view", "--minify", "--context", name,
                 "-o", "jsonpath={.clusters[0].name}"],
                capture_output=True,
                text=True,
                timeout=10,
            )
            cluster_name = cluster_result.stdout.strip() if cluster_result.returncode == 0 else name

            contexts.append({
                "context": name,
                "cluster": cluster_name or name,
                "is_current": name == current,
            })

        logger.info(f"Found {len(contexts)} kubeconfig contexts")
        return contexts

    except FileNotFoundError:
        logger.error("kubectl not found — is it installed and on PATH?")
        return []
    except subprocess.TimeoutExpired:
        logger.error("Timeout reading kubeconfig contexts")
        return []
    except Exception as e:
        logger.error(f"Failed to list kubeconfig contexts: {e}")
        return []
