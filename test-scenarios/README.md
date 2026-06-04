# Kubernetes Failure Test Scenarios

These manifests create intentional failures in the `test-failures` namespace so you can validate that the AI agent correctly diagnoses them.

## Prerequisites

- A running Kubernetes cluster (e.g. `kind-test-cluster`)
- `kubectl` pointing at the cluster you want to test

---

## Scenario 1 — CrashLoopBackOff

**File:** `01-crashloop-test.yaml`

What it does: Pod references a ConfigMap that doesn't exist → container crashes on startup.

```bash
kubectl apply -f 01-crashloop-test.yaml
kubectl get pods -n test-failures -w
```

Wait for the pod to enter `CrashLoopBackOff`, then click **Investigate** in the UI.

Expected diagnosis:
- Root Cause: Missing environment variable / ConfigMap not found
- Fix: Create `app-config` ConfigMap with `database_url` key

Cleanup:
```bash
kubectl delete -f 01-crashloop-test.yaml
```

---

## Scenario 2 — ImagePullBackOff

**File:** `02-imagepull-test.yaml`

What it does: Deployment uses a non-existent image tag → Kubernetes can't pull it.

```bash
kubectl apply -f 02-imagepull-test.yaml
kubectl get pods -n test-failures -w
```

Expected diagnosis:
- Root Cause: Invalid image tag
- Fix: Update image to a valid tag (e.g. `nginx:1.25`)

Cleanup:
```bash
kubectl delete -f 02-imagepull-test.yaml
```

---

## Scenario 3 — OOMKilled

**File:** `03-oom-test.yaml`

What it does: Container tries to allocate 200MB but memory limit is 32Mi → OOMKilled.

```bash
kubectl apply -f 03-oom-test.yaml
kubectl get pods -n test-failures -w
```

Wait for the pod status to show `OOMKilled`.

Expected diagnosis:
- Root Cause: Container exceeded memory limit
- Fix: Increase `resources.limits.memory`

Cleanup:
```bash
kubectl delete -f 03-oom-test.yaml
```

---

## Scenario 4 — Service Selector Mismatch

**File:** `04-selector-mismatch-test.yaml`

What it does: Service selector is `app: web-wrong` but pods have `app: web-correct` → no endpoints.

```bash
kubectl apply -f 04-selector-mismatch-test.yaml
kubectl get endpoints selector-mismatch-svc -n test-failures
# Should show: <none>
```

Expected diagnosis:
- Root Cause: Service selector does not match pod labels
- Fix: Update Service selector to `app: web-correct`

Cleanup:
```bash
kubectl delete -f 04-selector-mismatch-test.yaml
```

---

## Clean up everything

```bash
kubectl delete namespace test-failures
```
