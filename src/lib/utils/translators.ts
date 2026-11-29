import collegeMapping from "$assets/colleges.json";
import programMapping from "$assets/programs.json";
import { ACCOUNT_TYPE_LABELS, TRANSACTION_TYPE_CONFIG } from "$lib/types";

export function translateMop(mop: string) {
  const val = mop?.trim().toUpperCase() || "";
  if (val === "CASH") {
    return "CASH";
  }
  if (val === "GCASH") {
    return "G-XCHANGE/GCASH";
  }
  if (val === "MAYA") {
    return "MAYA PHILIPPINES, INC./MAYA WALLET";
  }
  if (val === "") {
    return "N/A";
  }
  return mop;
}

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

export function translateAccountType(val: string | null | undefined): string {
  if (!val) {
    return "—";
  }
  const key = val.trim().toUpperCase() as keyof typeof ACCOUNT_TYPE_LABELS;
  return (ACCOUNT_TYPE_LABELS as Record<string, string>)[key] || val;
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
