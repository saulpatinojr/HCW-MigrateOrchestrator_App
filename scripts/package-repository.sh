#!/usr/bin/env bash
# Create hcw-azmigrateorchestrator-app.zip with repository files at the archive root (no nested parent directory).
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-hcw-azmigrateorchestrator-app.zip}"
rm -f "$OUT"
zip -qr "$OUT" . \
  -x ".git/*" "node_modules/*" "*/node_modules/*" "dist/*" "*/dist/*" "dist-sea/*" "dist-packages/*" "*.tsbuildinfo" ".local/*" ".env" ".env.*" "*/.env" "*/.env.*" \
     "coverage/*" "data/*" "*/data/*" "*.tfstate" "*.tfstate.*" "*.tfplan" "*.plan" "*.tfvars" "*.tfvars.json" ".terraform/*" "*/.terraform/*" "*.log" "__pycache__/*" "*.pyc" ".DS_Store" "$OUT" \
  -i "*" 
# zip's -i "*" with -x list above; re-add every .env.example explicitly (the .env.* patterns exclude them)
find . -name node_modules -prune -o -name .env.example -type f -print | sed 's|^\./||' | zip -q "$OUT" -@
echo "wrote $OUT ($(du -h "$OUT" | cut -f1)), $(unzip -l "$OUT" | tail -1 | awk '{print $2}') files"
# Fail if anything that may hold credentials, state or customer data got in (env files at any depth, data/, plans, variables).
leaks=$(unzip -Z1 "$OUT" | grep -E '^(\.git/|node_modules/|.*/dist/)|(^|/)data/|(^|/)\.env(\.[^/]*)?$|\.(tfplan|plan|tfvars|tfstate)$|\.tfvars\.json$' | grep -vE '(^|/)\.env\.example$' || true)
if [ -n "$leaks" ]; then echo "ERROR: excluded path leaked into archive:"; echo "$leaks"; exit 1; fi
