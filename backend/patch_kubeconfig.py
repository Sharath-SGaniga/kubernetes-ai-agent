"""
Patch a kubeconfig so it works from inside a Docker container.

For each cluster whose server URL uses 127.0.0.1 (a local/kind cluster),
replace the address with host.docker.internal and skip TLS verification
(the TLS cert is not issued for host.docker.internal).
"""
import json
import sys


def patch(src: str, dst: str) -> None:
    # Parse YAML without pyyaml using a simple line-by-line approach.
    # We write a minimal JSON-safe representation using the stdlib json module
    # applied to data read with a basic YAML→dict parser.
    # Since kubeconfig files are predictable YAML, we just use a line-level sed.
    import re

    with open(src) as f:
        lines = f.readlines()

    patched = []
    skip_cert = False
    i = 0
    while i < len(lines):
        line = lines[i]
        stripped = line.rstrip()

        # Detect a cluster server that uses 127.0.0.1 and replace it
        m = re.match(r'^(\s+server:\s+https://)127\.0\.0\.1(:.*)', stripped)
        if m:
            new_line = m.group(1) + "host.docker.internal" + m.group(2) + "\n"
            patched.append(new_line)
            # Mark that the next certificate-authority-data line should be replaced
            skip_cert = True
            i += 1
            continue

        # Remove certificate-authority-data for patched clusters and insert
        # insecure-skip-tls-verify: true instead
        if skip_cert and re.match(r'^\s+certificate-authority-data:', stripped):
            indent = len(stripped) - len(stripped.lstrip())
            patched.append(" " * indent + "insecure-skip-tls-verify: true\n")
            skip_cert = False
            i += 1
            continue

        # Reset skip flag when we leave the cluster block
        if skip_cert and stripped and not stripped.startswith(" "):
            skip_cert = False

        patched.append(line)
        i += 1

    with open(dst, "w") as f:
        f.writelines(patched)


if __name__ == "__main__":
    patch(sys.argv[1], sys.argv[2])
    print(f"Patched {sys.argv[1]} → {sys.argv[2]}")
