#!/bin/sh
set -e

# Patch the mounted kubeconfig so kubectl inside Docker can reach local clusters.
# For clusters whose API server is on 127.0.0.1 (e.g. kind):
#   - Replace the server address with host.docker.internal
#   - Set insecure-skip-tls-verify=true (cert is not valid for host.docker.internal)
if [ -f /root/.kube/config ]; then
    mkdir -p /tmp/kube

    # Start with a copy of the original
    cp /root/.kube/config /tmp/kube/config
    chmod 600 /tmp/kube/config
    export KUBECONFIG=/tmp/kube/config

    # Patch each cluster that uses 127.0.0.1
    CLUSTER_NAMES=$(kubectl config view --raw -o jsonpath='{range .clusters[*]}{.name}{"\n"}{end}')
    for CLUSTER in $CLUSTER_NAMES; do
        SERVER=$(kubectl config view --raw -o jsonpath="{.clusters[?(@.name==\"$CLUSTER\")].cluster.server}")
        if echo "$SERVER" | grep -q "127\.0\.0\.1"; then
            NEW_SERVER=$(echo "$SERVER" | sed 's|127\.0\.0\.1|host.docker.internal|')
            kubectl config set-cluster "$CLUSTER" \
                --server="$NEW_SERVER" \
                --insecure-skip-tls-verify=true
            echo "[entrypoint] Patched cluster $CLUSTER: $SERVER → $NEW_SERVER (insecure-skip-tls-verify=true)"
        fi
    done
fi

exec "$@"
