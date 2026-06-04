export interface HealthResponse {
  status: string;
  service: string;
}

export interface ClusterInfo {
  context: string;
  cluster: string;
  is_current: boolean;
}

export interface InvestigationRequest {
  namespace?: string;
  context?: string;
}

// AI diagnosis returned by POST /investigate
export interface Diagnosis {
  root_cause: string;
  explanation: string;
  fix: string;
  kubectl_commands: string[];
  prevention: string;
  confidence: number;
}

// Full API response from POST /investigate
export interface InvestigateApiResponse {
  status: string;
  diagnosis: Diagnosis;
  investigation: Record<string, unknown>;
}

// Row saved to / loaded from InsForge investigations table
export interface InvestigationHistoryItem {
  id: string;
  root_cause: string;
  confidence: number;
  status: string;
  created_at: string;
  raw_investigation?: { cluster_context?: string; [key: string]: unknown };
}
