export type ReasonSeverity = "critical" | "high" | "medium" | "low";

const SEVERITY_ORDER: Record<ReasonSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3
};

export function severityForReason(reason: string): ReasonSeverity {
  const prefixed = reason.match(/^(critical|high|medium|low):/i);
  if (prefixed) return prefixed[1].toLowerCase() as ReasonSeverity;
  if (/^(NO_DATA|MIRAGE_CREATE_VS_HOLD|THRESHOLD_MISMATCH|UNDERLYING_MISMATCH|RESOLUTION_SOURCE_MISMATCH|RESOLUTION_TRIGGER_MISMATCH)\b/.test(reason)) return "critical";
  if (/^RESOLUTION_(SCOPE|TIMING)_MISMATCH\b/.test(reason)) return "high";
  if (/^CLOSE_DATE_MISMATCH\b/.test(reason)) return "medium";
  if (/^LLM_RULE_CHECK\b/.test(reason)) return "low";
  return "medium";
}

export function withReasonSeverity(reason: string): string {
  if (/^(critical|high|medium|low):/i.test(reason)) return reason;
  return `${severityForReason(reason).toUpperCase()}: ${reason}`;
}

function reasonCodePriority(reason: string): number {
  if (reason.includes("MIRAGE_CREATE_VS_HOLD")) return 0;
  if (reason.includes("RESOLUTION_TRIGGER_MISMATCH")) return 1;
  return 10;
}

export function sortReasonsBySeverity(reasons: string[]): string[] {
  return reasons
    .map(withReasonSeverity)
    .map((reason, index) => ({ reason, index, severity: severityForReason(reason), priority: reasonCodePriority(reason) }))
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.priority - b.priority || a.index - b.index)
    .map((item) => item.reason);
}
