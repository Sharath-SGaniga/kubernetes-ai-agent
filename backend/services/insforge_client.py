import httpx
from loguru import logger

from core.config import settings

_TABLE = "investigations"
_SYSTEM_USER = "00000000-0000-0000-0000-000000000000"


def _headers() -> dict:
    return {
        "apikey": settings.insforge_anon_key,
        "Authorization": f"Bearer {settings.insforge_anon_key}",
        "Content-Type": "application/json",
        "Prefer": "return=minimal",
    }


async def save_investigation(
    cluster_context: str,
    diagnosis: dict,
    investigation: dict,
    user_id: str | None = None,
) -> None:
    if not settings.insforge_url or not settings.insforge_anon_key:
        logger.debug("InsForge not configured, skipping save")
        return

    url = f"{settings.insforge_url}/api/database/records/{_TABLE}"
    payload = {
        "user_id": user_id or _SYSTEM_USER,
        "root_cause": diagnosis.get("root_cause", "Unknown"),
        "explanation": diagnosis.get("explanation", ""),
        "fix": diagnosis.get("fix", ""),
        "kubectl_commands": diagnosis.get("kubectl_commands") or [],
        "confidence": int(diagnosis.get("confidence", 0)),
        "namespace": "all",
        "status": "completed",
        "raw_investigation": {**investigation, "cluster_context": cluster_context},
    }

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(url, headers=_headers(), json=payload)
            if resp.status_code in (200, 201):
                logger.info("Investigation saved to InsForge")
            else:
                logger.warning(f"InsForge save failed {resp.status_code}: {resp.text[:200]}")
    except Exception as exc:
        logger.warning(f"InsForge save skipped (non-fatal): {exc}")
