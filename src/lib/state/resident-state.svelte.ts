import type { TermRecord } from "$api/services/term-service";
import {
  type JournalRecord,
  type ResidentRecord,
  type UserRecord,
  ReservationType
} from "$lib/types";
import { auth } from "$state/auth.svelte";

export type ResidentProfile = Pick<
  UserRecord,
  | "id"
  | "email"
  | "firstName"
  | "lastName"
  | "studentNo"
  | "college"
  | "program"
  | "tags"
  | "suffix"
  | "metadata"
>;

export type ResidentAccount = Omit<
  ResidentRecord,
  "ceFullName" | "notes" | "residentId" | "ledgerId" | "checkInDate"
>;

export type Transaction = Pick<
  JournalRecord,
  | "id"
  | "date"
  | "type"
  | "amount"
  | "termId"
  | "fundAccountId"
  | "notes"
  | "creatorEmail"
  | "receipt"
  | "runningBalance"
>;

export interface OnboardingAccountEntry {
  room: string;
  bed: string;
  lastName: string;
  firstName: string;
  college: string;
  program: string;
  studentNo: string;
  reservationType: string;
  isEvaluated: boolean;
  checkInDate: string;
  suffix: string;
  nickname?: string;
  livedFirstName?: string;
  livedLastName?: string;
  sex?: string;
  gender?: string;
  declineReason?: string;
}

export interface OccupiedBed {
  room: string;
  bed: string;
}

export interface ConstantOption {
  value: string;
  label: string;
}

export interface ResidentStatus {
  /** User has previously registered in the system */
  isRegistered: boolean;
  /** User has one or more accounts in the system */
  hasExistingAccounts: boolean;
  /** User has an active account for the current term */
  hasActiveAccount: boolean;
  /** User has a pending confirmation for their account */
  waitingForConfirmation: boolean;
  /** Front-end selected term (defaults to system active term) */
  activeTerm: TermRecord | null;
  /** System active term */
  systemActiveTerm: TermRecord | null;
  /** Whether academic terms are configured in constants */
  hasAcademicTerms?: boolean;
  /** An array of all available terms */
  allTerms: string[];
  /** An array of all fund account options */
  fundAccountOptions: ConstantOption[];
  /** Resident's profile information */
  profile: ResidentProfile | null;
  /** Resident's account information */
  account: ResidentAccount | null;
  /** Resident's onboarding information */
  currEntry: OnboardingAccountEntry | null;
  /** An array of all transactions */
  transactions: Transaction[];
  /** An array of all occupied beds */
  occupiedBeds: OccupiedBed[];
}

import { fetchResidentStatus } from "$api/controllers/resident-controller";

class ResidentState {
  status = $state<ResidentStatus | null>(null);
  isLoading = $state(false);
  error = $state<string | null>(null);

  async refresh() {
    if (!auth.isAuthenticated) {
      return;
    }
    this.isLoading = true;
    this.error = null;
    try {
      this.status = await fetchResidentStatus(undefined, true);
    } catch (e: any) {
      this.error = e.message;
    } finally {
      this.isLoading = false;
    }
  }

  forceOnboarding = $state(false);

  get needsOnboarding(): boolean {
    if (this.forceOnboarding) return true;
    if (!this.status) {
      return false;
    }
    if (this.status.currEntry?.reservationType === ReservationType.ALUMNUS) {
      return !this.status.isRegistered;
    }
    return (
      !!(this.status.isRegistered && this.status.hasActiveAccount && this.status.account?.bed) ===
      false
    );
  }
}

export const residentState = new ResidentState();
