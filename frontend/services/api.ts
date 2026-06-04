import axios from "axios";
import type { ClusterInfo, InvestigateApiResponse } from "@/types";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000",
  // Allow up to 3 minutes — investigation + LLM can be slow
  timeout: 180_000,
});

export async function checkHealth() {
  const { data } = await api.get("/health");
  return data as { status: string; service: string };
}

export async function getClusters(): Promise<ClusterInfo[]> {
  const { data } = await api.get("/clusters");
  return (data.clusters ?? []) as ClusterInfo[];
}

export async function runInvestigation(context?: string): Promise<InvestigateApiResponse> {
  const { data } = await api.post("/investigate", context ? { context } : {});
  return data as InvestigateApiResponse;
}

export default api;
