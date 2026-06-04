from pydantic import BaseModel


# ── Existing schemas (unchanged) ──────────────────────────────────────────────

class HealthResponse(BaseModel):
    status: str
    service: str


class InvestigationRequest(BaseModel):
    namespace: str = "default"


class InvestigationResponse(BaseModel):
    diagnosis: str = ""
    suggested_fix: str = ""
    raw_data: dict = {}


# ── Investigation layer schemas ───────────────────────────────────────────────

class PodInfo(BaseModel):
    name: str
    namespace: str
    status: str
    restart_count: int = 0


class PodsReport(BaseModel):
    healthy: bool
    total_pods: int
    problematic_pods: list[PodInfo]


class EventInfo(BaseModel):
    namespace: str
    reason: str
    message: str
    object_kind: str
    object_name: str
    count: int
    last_seen: str


class EventsReport(BaseModel):
    total_events: int
    warning_count: int
    warning_events: list[EventInfo]


class DeploymentInfo(BaseModel):
    name: str
    namespace: str
    desired_replicas: int
    ready_replicas: int
    available_replicas: int
    unavailable_replicas: int
    conditions: list[dict]


class DeploymentsReport(BaseModel):
    healthy: bool
    total_deployments: int
    unhealthy_deployments: list[DeploymentInfo]


class NetworkIssue(BaseModel):
    name: str
    namespace: str
    type: str
    issue: str
    detail: str
    selector: dict


class NetworkReport(BaseModel):
    total_services: int
    issue_count: int
    issues: list[NetworkIssue]


class InvestigationResult(BaseModel):
    pods: dict
    logs: dict
    events: dict
    deployments: dict
    network: dict


class InvestigateResponse(BaseModel):
    status: str
    investigation: InvestigationResult


# ── AI diagnosis schemas ──────────────────────────────────────────────────────

class Diagnosis(BaseModel):
    root_cause: str
    explanation: str
    fix: str
    kubectl_commands: list[str] = []
    prevention: str = ""
    confidence: int = 0


class FullInvestigateResponse(BaseModel):
    status: str
    diagnosis: Diagnosis
    investigation: InvestigationResult
