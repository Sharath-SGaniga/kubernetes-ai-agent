# AI Kubernetes Agent

AI-powered Kubernetes troubleshooting — on-demand cluster investigation with LLM reasoning.

## Architecture

```
Frontend (Next.js)
    ↓
FastAPI Backend (Orchestrator)
    ↓
Kubernetes Investigation Layer
    ↓
AI Kubernetes Agent
    ↓
LLM Reasoning (OpenRouter via InsForge)
    ↓
Root Cause + Suggested Fix
    ↓
Frontend Diagnosis
```

## Quick Start

```bash
docker compose up --build
```

| Service  | URL                         |
|----------|-----------------------------|
| Frontend | http://localhost:3000       |
| Backend  | http://localhost:8000       |
| Health   | http://localhost:8000/health |

## Project Structure

```
├── backend/          # FastAPI orchestrator
│   ├── api/          # Route handlers
│   ├── core/         # Config, logging
│   ├── kubernetes/   # Cluster inspection (placeholder)
│   ├── ai/           # LLM agent (placeholder)
│   ├── services/     # Business logic (placeholder)
│   └── models/       # Pydantic schemas
├── frontend/         # Next.js UI
│   ├── app/          # App router pages
│   ├── components/   # Reusable components
│   ├── services/     # API client
│   ├── hooks/        # React Query hooks
│   └── types/        # TypeScript types
├── docs/             # Documentation
└── prompts/          # LLM prompt templates
```

## Environment Variables

Copy and fill in backend variables:

```bash
cp backend/.env.example backend/.env
```

| Variable             | Description                  |
|----------------------|------------------------------|
| `OPENROUTER_API_KEY` | OpenRouter API key           |
| `OPENROUTER_MODEL`   | Model to use (default gpt-4o)|
| `KUBECONFIG_PATH`    | Path to kubeconfig file      |

## Development (without Docker)

**Backend:**
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev
```
