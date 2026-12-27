#!/bin/sh
# LightDeck Console: legt am Anfang eines CI-Laufs fest, was er tut (Workflows lightdeck-packages.yml und lightdeck-windows.yml).
#   sh lightdeck/packaging/ci-plan.sh <Workflow-Datei>      Umgebung: MODUS, GH_TOKEN, GITHUB_* ; Ergebnis in $GITHUB_OUTPUT
#  - modus=alt   Ablauf wie bis Dezember 2026: ohne Compiler-Zwischenspeicher, Browser-Test nach dem API-Test, immer alle Tests.
#                Einschalten: Repository-Variable LDC_CI = alt (oder „alt“ beim Start von Hand). Siehe lightdeck/docs/CI.md
#  - modus=neu   mit Zwischenspeicher (ccache), Browser-Test in einem eigenen Job
#  - tests=nein  nur bei modus=neu auf develop: genau derselbe Inhalt (Git-Tree) ist auf feature/redesign schon grün gelaufen.
#                Im Zweifel (Abfrage scheitert, nichts gefunden) immer tests=ja.
#  - matrix      Jobs für die Debian-Pakete; „tests“ = welche Teile von „Test ohne Bildschirm“ laufen
set -e
WORKFLOW="$1"
case "$MODUS" in alt|Alt|ALT) MODUS=alt ;; *) MODUS=neu ;; esac
TESTS=ja
if [ "$MODUS" = neu ] && [ "$GITHUB_EVENT_NAME" = push ] && [ "$GITHUB_REF" = refs/heads/develop ]; then
  TREE=$(gh api "repos/$GITHUB_REPOSITORY/git/commits/$GITHUB_SHA" --jq .tree.sha) || TREE=
  if [ -n "$TREE" ]; then
    RUN=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/$WORKFLOW/runs?branch=feature/redesign&event=push&status=success&per_page=30" \
      --jq "[.workflow_runs[] | select(.head_commit.tree_id == \"$TREE\") | .html_url][0] // empty") || RUN=
    if [ -n "$RUN" ]; then TESTS=nein; echo "Derselbe Inhalt ist schon grün: $RUN"; fi
  fi
fi
[ "$GITHUB_REF" = refs/heads/ci/beschleunigen ] && [ "$MODUS" = neu ] && TESTS=nein   # VORÜBERGEHEND: Pfad „schon grün“ testen
api=api; bw=api
[ "$MODUS" = alt ] && bw="api browser"
[ "$TESTS" = nein ] && { api=start; bw=start; }
job() { printf '{"distro":"%s","arch":"%s","runner":"%s","tests":"%s","zusatz":"%s"}' "$1" "$2" "$3" "$4" "$5"; }
M="$(job bookworm arm64 ubuntu-24.04-arm "$api"),$(job bookworm amd64 ubuntu-24.04 "$bw")"
M="$M,$(job trixie arm64 ubuntu-24.04-arm "$api"),$(job trixie amd64 ubuntu-24.04 "$api")"
if [ "$MODUS" = neu ] && [ "$TESTS" = ja ]; then M="$M,$(job bookworm amd64 ubuntu-24.04 browser " (Browser-Test)")"; fi
{ echo "modus=$MODUS"; echo "tests=$TESTS"; echo "matrix={\"include\":[$M]}"; } | tee -a "$GITHUB_OUTPUT"
echo "Ablauf: **$MODUS**, Tests: **$TESTS** ${RUN:+(schon grün: $RUN)}" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
