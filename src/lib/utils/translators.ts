import collegeMapping from "$assets/colleges.json";
import programMapping from "$assets/programs.json";
import { RESERVATION_TYPE_LABELS, TRANSACTION_TYPE_CONFIG } from "$lib/types";

export function translateCollege(college: string): string[] {
  if (!college) {
    return ["—"];
  }
  return college
    .split(",")
    .map((p) => p.trim())
    .map((p) => (collegeMapping as Record<string, string>)[p] || p);
}

export function translateProgram(program: string): string[] {
  if (!program) {
    return ["—"];
  }
  return program
    .split(":")
    .map((p) => p.trim())
    .map((p) => (programMapping as Record<string, string>)[p] || p);
}

export function translateReservationType(val: string | null | undefined): string {
  if (!val) {
    return "—";
  }
  const key = val.trim().toUpperCase() as keyof typeof RESERVATION_TYPE_LABELS;
  return (RESERVATION_TYPE_LABELS as Record<string, string>)[key] || val;
}

export function translateTransactionType(type: string | null | undefined): string {
  if (!type) {
    return "—";
  }
  const key = type.trim().toUpperCase() as keyof typeof TRANSACTION_TYPE_CONFIG;
  return (
    (TRANSACTION_TYPE_CONFIG as Record<string, { label: string }>)[key]?.label ||
    `${type} (Unknown)`
  );
}
