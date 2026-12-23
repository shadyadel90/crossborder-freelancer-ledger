#!/bin/sh
# Looks for keys and passwords in every commit. The program is fetched by version and its bytes are checked before it runs.
set -eu
VERSION=8.30.0
SHA256=79a3ab579b53f71efd634f3aaf7e04a0fa0cf206b7ed434638d1547a2470a66e
DIR="$(mktemp -d)"
curl -fsSL --retry 4 --max-time 60 -o "$DIR/gitleaks.tar.gz" "https://github.com/gitleaks/gitleaks/releases/download/v$VERSION/gitleaks_${VERSION}_linux_x64.tar.gz"
echo "$SHA256  $DIR/gitleaks.tar.gz" | sha256sum --check --quiet
tar -xzf "$DIR/gitleaks.tar.gz" -C "$DIR" gitleaks
"$DIR/gitleaks" git --redact --no-banner --verbose .
