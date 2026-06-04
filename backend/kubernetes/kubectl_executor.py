import subprocess
from dataclasses import dataclass

from loguru import logger


@dataclass
class KubectlResult:
    command: str
    success: bool
    stdout: str
    stderr: str
    return_code: int


def run_kubectl(args: list[str], timeout: int = 30, context: str | None = None) -> KubectlResult:
    """Run a kubectl command and return structured output."""
    command = ["kubectl"]
    if context:
        command += ["--context", context]
    command += args
    command_str = " ".join(command)
    logger.info(f"Executing: {command_str}")

    try:
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        success = result.returncode == 0
        if not success:
            logger.warning(
                f"Command failed (rc={result.returncode}): {command_str}\n"
                f"stderr: {result.stderr.strip()}"
            )
        return KubectlResult(
            command=command_str,
            success=success,
            stdout=result.stdout.strip(),
            stderr=result.stderr.strip(),
            return_code=result.returncode,
        )
    except subprocess.TimeoutExpired:
        logger.error(f"Timeout after {timeout}s: {command_str}")
        return KubectlResult(
            command=command_str,
            success=False,
            stdout="",
            stderr=f"Command timed out after {timeout}s",
            return_code=-1,
        )
    except FileNotFoundError:
        logger.error("kubectl not found — is it installed and on PATH?")
        return KubectlResult(
            command=command_str,
            success=False,
            stdout="",
            stderr="kubectl not found in PATH",
            return_code=-1,
        )
    except Exception as e:
        logger.error(f"Unexpected error running kubectl: {e}")
        return KubectlResult(
            command=command_str,
            success=False,
            stdout="",
            stderr=str(e),
            return_code=-1,
        )
