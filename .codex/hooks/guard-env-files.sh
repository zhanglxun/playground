#!/usr/bin/env bash
# Blocks Claude from creating, editing, overwriting, or deleting .env* files
# (except .env.example, which is a template meant to be edited). These files
# hold live credentials (e.g. Supabase keys) that must survive unrelated
# cleanup/testing work untouched.
set -euo pipefail

input=$(cat)
tool_name=$(printf '%s' "$input" | jq -r '.tool_name // empty')

is_protected() {
  local base
  base=$(basename -- "$1")
  case "$base" in
    .env.example) return 1 ;;
    .env|.env.*) return 0 ;;
    *) return 1 ;;
  esac
}

deny() {
  jq -n --arg reason "$1" \
    '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:$reason}}'
  exit 0
}

REASON="Blocked by project rule: .env* files (except .env.example) hold live credentials. Claude must not create, edit, overwrite, or delete them — ask the user to change these values directly."

case "$tool_name" in
  Write|Edit)
    file_path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')
    if [ -n "$file_path" ] && is_protected "$file_path"; then
      deny "$REASON"
    fi
    ;;
  Bash)
    command=$(printf '%s' "$input" | jq -r '.tool_input.command // empty')
    while IFS= read -r token; do
      [ -n "$token" ] || continue
      token="${token%\'}"; token="${token#\'}"
      token="${token%\"}"; token="${token#\"}"
      if is_protected "$token"; then
        deny "$REASON"
      fi
    done < <(printf '%s\n' "$command" | grep -oE '[^[:space:];|&]*\.env[^[:space:];|&]*' || true)
    ;;
esac

exit 0
