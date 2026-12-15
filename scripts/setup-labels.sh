#!/usr/bin/env bash
set -euo pipefail

# Initialize the 16 canonical BotHQ GitHub labels idempotently.
# Usage: ./scripts/setup-labels.sh [owner/repo]
# Defaults to pyt827/bothq (or current gh repo if overridden).

REPO="${1:-pyt827/bothq}"

if ! command -v gh >/dev/null 2>&1; then
  echo "Error: GitHub CLI (gh) is required. Install from https://cli.github.com/" >&2
  exit 1
fi

upsert_label() {
  local name="$1"
  local color="$2"
  local description="$3"
  echo "Syncing label: ${name}"
  gh label create "${name}" \
    --repo "${REPO}" \
    --color "${color}" \
    --description "${description}" \
    --force
}

echo "Initializing 16 BotHQ labels on ${REPO}..."

# 1-5: Board / Workflow status
upsert_label "status:signal-inbox" "64748b" "Incoming signal awaiting initial triage"
upsert_label "status:triage"       "0ea5e9" "Under scoping and triage"
upsert_label "status:ready"        "22c55e" "Scoped and ready for execution"
upsert_label "status:in-review"    "a855f7" "PR opened and awaiting review"
upsert_label "status:needs-human"  "ef4444" "Requires human decision or intervention"

# 6-9: Agent dispatch & safety controls
upsert_label "agent:plan"          "3b82f6" "Trigger read-only agent analysis and plan"
upsert_label "agent:implement"     "f59e0b" "Trigger isolated write-mode agent execution"
upsert_label "agent:review"        "8b5cf6" "Trigger read-only automated PR review"
upsert_label "agent:round-limit"   "dc2626" "Reached max 2 automated agent rounds"

# 10-13: Work item type
upsert_label "type:feature"        "10b981" "New feature or capability"
upsert_label "type:bug"            "e11d48" "Bug report or regression"
upsert_label "type:agent-task"     "6366f1" "Scoped task for multi-agent execution"
upsert_label "type:chore"          "94a3b8" "Maintenance, CI, dependencies, or docs"

# 14-16: Priority
upsert_label "priority:p0"         "b91c1c" "Critical blocker"
upsert_label "priority:p1"         "ea580c" "High priority"
upsert_label "priority:p2"         "ca8a04" "Normal priority"

echo "Done! All 16 labels synced to ${REPO}."
