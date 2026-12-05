#!/usr/bin/env bash
# Consolidated Non-Production CI Summary & Email Reporter
# Generates a formatted GitHub Actions Job Summary and sends a full report email.
set -euo pipefail

REPORTS_DIR="${1:?reports directory is required}"
SERVICES_LIST="${SERVICES:-auth gateway orders order-service product-service user-service frontend}"

count_vuln_findings() {
  jq '[.Results[]? | (.Vulnerabilities[]?, .Secrets[]?)] | length' "$1" 2>/dev/null || echo 0
}

count_vuln_severity() {
  jq --arg sev "$2" '[.Results[]? | (.Vulnerabilities[]?, .Secrets[]?) | select(.Severity == $sev)] | length' "$1" 2>/dev/null || echo 0
}

count_misconfigs() {
  jq '[.Results[]? | .Misconfigurations[]?] | length' "$1" 2>/dev/null || echo 0
}

count_misconfig_severity() {
  jq --arg sev "$2" '[.Results[]? | .Misconfigurations[]? | select(.Severity == $sev)] | length' "$1" 2>/dev/null || echo 0
}

status_badge() {
  case "${1:-unknown}" in
    success) echo "✅ PASS" ;;
    failure) echo "❌ FAIL" ;;
    skipped) echo "⏭️ SKIPPED" ;;
    cancelled) echo "🚫 CANCELLED" ;;
    *) echo "ℹ️ ${1:-unknown}" ;;
  esac
}

# 1. Collect Trivy counts across FS, SAST Config, and all 7 Container Images
TOTAL_VULNS=0
TOTAL_CRIT=0
TOTAL_HIGH=0
TOTAL_MISCONFIGS=0
MISSING_REPORTS=0

MD_ROWS=""
TEXT_TABLE=""
DETAILS_BLOCK=""

# Trivy FS (SCA + Secrets)
FS_FILE="$REPORTS_DIR/trivy-fs.json"
if [ -f "$FS_FILE" ]; then
  fs_tot=$(count_vuln_findings "$FS_FILE")
  fs_crit=$(count_vuln_severity "$FS_FILE" CRITICAL)
  fs_high=$(count_vuln_severity "$FS_FILE" HIGH)
  TOTAL_VULNS=$((TOTAL_VULNS + fs_tot))
  TOTAL_CRIT=$((TOTAL_CRIT + fs_crit))
  TOTAL_HIGH=$((TOTAL_HIGH + fs_high))
  badge="✅ Clean"
  [ "$fs_tot" -gt 0 ] && badge="⚠️ $fs_tot found"
  MD_ROWS+="| Trivy FS (SCA & Secrets) | \`trivy-fs\` | $fs_crit | $fs_high | $fs_tot | $badge |"$'\n'
  TEXT_TABLE+="$(printf '  %-28s Critical: %-3s High: %-3s Total: %-3s' 'trivy-fs (SCA/Secrets)' "$fs_crit" "$fs_high" "$fs_tot")"$'\n'
  if [ "$fs_tot" -gt 0 ]; then
    DETAILS_BLOCK+="== trivy-fs =="$'\n'"$(bash .github/scripts/trivy-report.sh detail "$FS_FILE")"$'\n\n'
  fi
else
  MISSING_REPORTS=$((MISSING_REPORTS + 1))
  MD_ROWS+="| Trivy FS (SCA & Secrets) | \`trivy-fs\` | - | - | - | ❌ Missing |"$'\n'
  TEXT_TABLE+="$(printf '  %-28s NO REPORT' 'trivy-fs (SCA/Secrets)')"$'\n'
fi

# Trivy SAST Config
SAST_FILE="$REPORTS_DIR/trivy-sast-config.json"
if [ -f "$SAST_FILE" ]; then
  sast_tot=$(count_misconfigs "$SAST_FILE")
  sast_crit=$(count_misconfig_severity "$SAST_FILE" CRITICAL)
  sast_high=$(count_misconfig_severity "$SAST_FILE" HIGH)
  TOTAL_MISCONFIGS=$((TOTAL_MISCONFIGS + sast_tot))
  badge="✅ Clean"
  [ "$sast_tot" -gt 0 ] && badge="⚠️ $sast_tot found"
  MD_ROWS+="| Trivy SAST Config | \`trivy-sast-config\` | $sast_crit | $sast_high | $sast_tot | $badge |"$'\n'
  TEXT_TABLE+="$(printf '  %-28s Critical: %-3s High: %-3s Total: %-3s' 'trivy-sast-config' "$sast_crit" "$sast_high" "$sast_tot")"$'\n'
  if [ "$sast_tot" -gt 0 ]; then
    DETAILS_BLOCK+="== trivy-sast-config =="$'\n'"$(jq -r '.Results[]? | .Target as $t | .Misconfigurations[]? | "  [\(.Severity)] \(.ID) \(.Title) | \($t)"' "$SAST_FILE")"$'\n\n'
  fi
else
  MISSING_REPORTS=$((MISSING_REPORTS + 1))
  MD_ROWS+="| Trivy SAST Config | \`trivy-sast-config\` | - | - | - | ❌ Missing |"$'\n'
  TEXT_TABLE+="$(printf '  %-28s NO REPORT' 'trivy-sast-config')"$'\n'
fi

# Trivy Image Scans (7 services)
for svc in $SERVICES_LIST; do
  IMG_FILE="$REPORTS_DIR/trivy-image-${svc}.json"
  if [ -f "$IMG_FILE" ]; then
    tot=$(count_vuln_findings "$IMG_FILE")
    crit=$(count_vuln_severity "$IMG_FILE" CRITICAL)
    high=$(count_vuln_severity "$IMG_FILE" HIGH)
    TOTAL_VULNS=$((TOTAL_VULNS + tot))
    TOTAL_CRIT=$((TOTAL_CRIT + crit))
    TOTAL_HIGH=$((TOTAL_HIGH + high))
    badge="✅ Clean"
    [ "$tot" -gt 0 ] && badge="❌ $tot found"
    MD_ROWS+="| Container Image | \`$svc\` | $crit | $high | $tot | $badge |"$'\n'
    TEXT_TABLE+="$(printf '  %-28s Critical: %-3s High: %-3s Total: %-3s' "image-$svc" "$crit" "$high" "$tot")"$'\n'
    if [ "$tot" -gt 0 ]; then
      DETAILS_BLOCK+="== trivy-image-$svc =="$'\n'"$(bash .github/scripts/trivy-report.sh detail "$IMG_FILE")"$'\n\n'
    fi
  else
    MISSING_REPORTS=$((MISSING_REPORTS + 1))
    MD_ROWS+="| Container Image | \`$svc\` | - | - | - | ❌ Missing |"$'\n'
    TEXT_TABLE+="$(printf '  %-28s NO REPORT' "image-$svc")"$'\n'
  fi
done

# 2. Send consolidated email report if SMTP secrets are configured
EMAIL_STATUS=""
if [ -z "${SMTP_HOST:-}" ] || [ -z "${SMTP_USERNAME:-}" ] || [ -z "${SMTP_PASSWORD:-}" ] || [ -z "${MAIL_TO:-}" ]; then
  EMAIL_STATUS="⚠️ Skipped: missing one or more required secrets (\`SMTP_HOST\`, \`SMTP_USERNAME\`, \`SMTP_PASSWORD\`, \`MAIL_TO\`)."
  echo "$EMAIL_STATUS"
else
  port="${SMTP_PORT:-465}"
  from="${MAIL_FROM:-$SMTP_USERNAME}"
  scheme="smtps"
  [ "$port" != "465" ] && scheme="smtp"

  TOTAL_ISSUES=$((TOTAL_VULNS + TOTAL_MISCONFIGS))
  if [ "${SCA_RESULT:-}" != "success" ] || [ "${TEST_RESULT:-}" != "success" ] || [ "${SAST_RESULT:-}" != "success" ] || [ "${BUILD_RESULT:-}" != "success" ] || [ "${CONTAINER_RESULT:-}" != "success" ]; then
    SUBJECT="[Non-Prod CI] FAILED - ${REPO:-repo} (${BRANCH:-branch})"
    HEADLINE="PIPELINE FAILED: One or more stages did not succeed. Review stage statuses below."
  elif [ "$TOTAL_ISSUES" -eq 0 ] && [ "$MISSING_REPORTS" -eq 0 ]; then
    SUBJECT="[Non-Prod CI] PASSED (0 findings) - ${REPO:-repo} (${BRANCH:-branch})"
    HEADLINE="ALL CLEAR: Every stage passed with 0 HIGH/CRITICAL findings across FS, SAST Config, and all 7 container images."
  else
    SUBJECT="[Non-Prod CI] ACTION NEEDED ($TOTAL_VULNS vulns, $TOTAL_MISCONFIGS SAST) - ${REPO:-repo} (${BRANCH:-branch})"
    HEADLINE="PASSED WITH FINDINGS: $TOTAL_VULNS vulnerability finding(s) ($TOTAL_CRIT critical, $TOTAL_HIGH high) and $TOTAL_MISCONFIGS SAST misconfiguration(s)."
  fi

  BODY_FILE=$(mktemp)
  MAIL_FILE=$(mktemp)

  {
    echo "$HEADLINE"
    echo
    echo "Repository    : ${REPO:-}"
    echo "Branch        : ${BRANCH:-}"
    echo "Commit        : ${SHA:-}"
    echo "Triggered by  : ${ACTOR:-}"
    echo "Pipeline run  : ${RUN_URL:-}"
    echo "Security gate : TRIVY_EXIT_CODE=${GATE:-0}"
    echo
    echo "PIPELINE STAGE RESULTS"
    echo "  1. Dependency & SCA Scan       : ${SCA_RESULT:-unknown}"
    echo "  2. Unit Tests (18 tests)       : ${TEST_RESULT:-unknown}"
    echo "  3. Code Quality & SAST         : ${SAST_RESULT:-unknown}"
    echo "  4. Build Application           : ${BUILD_RESULT:-unknown}"
    echo "  5. Container Build/Scan/ECR    : ${CONTAINER_RESULT:-unknown}"
    echo
    if [ -f "$REPORTS_DIR/npm-audit-summary.txt" ]; then
      echo "NPM RUNTIME AUDIT (PRODUCTION DEPENDENCIES)"
      cat "$REPORTS_DIR/npm-audit-summary.txt"
      echo
    fi
    echo "SECURITY SCAN SUMMARY (HIGH / CRITICAL)"
    printf '%s' "$TEXT_TABLE"
    echo
    if [ -n "$DETAILS_BLOCK" ]; then
      echo "FINDING DETAILS"
      printf '%s' "$DETAILS_BLOCK"
    fi
    echo "Full JSON artifacts are attached under Artifacts at the bottom of the GitHub Actions run page."
  } > "$BODY_FILE"

  {
    echo "From: Non-Prod CI <$from>"
    echo "To: $MAIL_TO"
    echo "Subject: $SUBJECT"
    echo "Date: $(date -R)"
    echo "MIME-Version: 1.0"
    echo "Content-Type: text/plain; charset=UTF-8"
    echo "Content-Transfer-Encoding: 8bit"
    echo
    cat "$BODY_FILE"
  } | sed 's/$/\r/' > "$MAIL_FILE"

  rcpt_args=()
  IFS=',' read -ra recipients <<< "$MAIL_TO"
  for rcpt in "${recipients[@]}"; do
    rcpt=$(echo "$rcpt" | xargs)
    rcpt_args+=(--mail-rcpt "$rcpt")
  done

  if curl --silent --show-error --fail --ssl-reqd \
      --url "${scheme}://${SMTP_HOST}:${port}" \
      --user "${SMTP_USERNAME}:${SMTP_PASSWORD}" \
      --mail-from "$from" \
      "${rcpt_args[@]}" \
      --upload-file "$MAIL_FILE"; then
    EMAIL_STATUS="✅ Email report sent successfully to \`$MAIL_TO\` (Subject: \`$SUBJECT\`)."
    echo "$EMAIL_STATUS"
  else
    EMAIL_STATUS="❌ Email delivery failed via \`${scheme}://${SMTP_HOST}:${port}\`. Check SMTP credentials/port in Repository Secrets."
    echo "$EMAIL_STATUS" >&2
  fi

  rm -f "$BODY_FILE" "$MAIL_FILE"
fi

# 3. Write rich consolidated Markdown dashboard to GitHub Actions Step Summary
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "## Non-Production CI Pipeline Report"
    echo ""
    echo "| Stage | Job Result |"
    echo "| :--- | :--- |"
    echo "| **1. Dependency & SCA Scan** | $(status_badge "${SCA_RESULT:-}") |"
    echo "| **2. Unit Tests** | $(status_badge "${TEST_RESULT:-}") |"
    echo "| **3. Code Quality & SAST** | $(status_badge "${SAST_RESULT:-}") |"
    echo "| **4. Application Build** | $(status_badge "${BUILD_RESULT:-}") |"
    echo "| **5. Container Build, Trivy Scan & ECR Push** | $(status_badge "${CONTAINER_RESULT:-}") |"
    echo ""
    echo "### Security Scan Breakdown (HIGH & CRITICAL)"
    echo ""
    echo "| Scan Type | Target | Critical | High | Total | Status |"
    echo "| :--- | :--- | :---: | :---: | :---: | :--- |"
    printf '%s' "$MD_ROWS"
    echo ""
    echo "### Email Notification"
    echo "$EMAIL_STATUS"
  } >> "$GITHUB_STEP_SUMMARY"
fi
