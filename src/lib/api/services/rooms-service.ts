import { parseDbDate, parseDbUuid } from "$utils/parsers";
import {
  assertSupabaseFound,
  cachedQuery,
  fetchAllSupabaseRows,
  handleSupabaseError,
  supabase
} from "./common";

export interface CurrRecord {
  timestamp: string;
  email: string;
  room: string;
  bed: string;
  lastName: string;
  firstName: string;
  college: string;
  program: string;
  studentNo: string;
  checkInDate: string;
  isEvaluated: boolean;
  termId: number | null;
  accountType: string;
  suffix?: string;
  nickname?: string;
  livedFirstName?: string;
  livedLastName?: string;
  sex?: string;
  gender?: string;
  declineReason?: string;
  rowIndex: number;
}

export interface AccountRow {
  id: string;
  residentId: string;
  termId: number | null;
  room: string;
  bed: string;
  ceRefNo: string;
  ceIssued: string;
  ceLink: string;
  accountNotes: string;
  issuerId: string;
  checkInDate: string;
  type: string;
}

export interface AccountUpdate {
  id: string;
  room?: string;
  bed?: string;
  checkInDate?: string;
}

function mapAccountRow(row: any): AccountRow {
  return {
    id: row.id || "",
    residentId: row.resident_id || "",
    termId: row.term_id ?? null,
    room: row.room || "",
    bed: row.bed || "",
    ceRefNo: row.ce_ref_no || "",
    ceIssued: row.ce_issued || "",
    ceLink:
      (row.ce_link || "").trim() ||
      (row.ce_issued && row.ce_ref_no ? `/clearance/${row.ce_ref_no}` : ""),
    accountNotes: row.account_notes || "",
    issuerId: row.issuer_id || "",
    checkInDate: row.check_in_date || "",
    type: row.type || ""
  };
}

export const roomsService = {
  async fetchCurrRecords(bypassCache = false): Promise<CurrRecord[]> {
    if (!supabase) {
      return [];
    }
    const sb = supabase;
    const data = await cachedQuery(
      "table:registrations:all",
      () =>
        fetchAllSupabaseRows(() =>
          sb
            .from("registrations")
            .select("*")
            .order("timestamp", { ascending: true })
            .order("id", { ascending: true })
        ),
      { bypassCache }
    );
    return data.map((row: any, idx: number) => ({
      timestamp: row.timestamp || "",
      email: (row.email || "").trim().toLowerCase(),
      room: (row.room || "").trim(),
      bed: (row.bed || "").trim(),
      program: (row.program || "").trim(),
      studentNo: (row.student_no || "").trim(),
      checkInDate: row.check_in_date || "",
      lastName: (row.last_name || "").trim().toUpperCase(),
      firstName: (row.first_name || "").trim().toUpperCase(),
      college: (row.college || "").trim(),
      isEvaluated: row.evaluated ?? false,
      termId: row.term_id ?? null,
      accountType: (row.account_type || "").trim().toUpperCase(),
      suffix: (row.suffix || "").trim().toUpperCase(),
      nickname: (row.nickname || "").trim(),
      livedFirstName: (row.lived_first_name || "").trim().toUpperCase(),
      livedLastName: (row.lived_last_name || "").trim().toUpperCase(),
      sex: (row.sex || "").trim(),
      gender: (row.gender || "").trim(),
      declineReason: (row.decline_reason || row.declination_reason || "").trim(),
      rowIndex: idx + 2
    }));
  },

  async fetchAccounts(bypassCache = false): Promise<AccountRow[]> {
    if (!supabase) {
      return [];
    }
    const sb = supabase;
    const data = await cachedQuery(
      "table:accounts:all",
      () =>
        fetchAllSupabaseRows(() =>
          sb
            .from("accounts")
            .select("*")
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
        ),
      { bypassCache }
    );
    return data.map(mapAccountRow);
  },

  async updateAccounts(updates: AccountUpdate[]): Promise<void> {
    if (!supabase) {
      return;
    }
    for (const update of updates) {
      const payload: Record<string, any> = {};
      if (update.room !== undefined) {
        payload.room = update.room;
      }
      if (update.bed !== undefined) {
        payload.bed = update.bed;
      }
      if (update.checkInDate !== undefined) {
        payload.check_in_date = parseDbDate(update.checkInDate);
      }
      if (Object.keys(payload).length === 0) {
        continue;
      }
      const { data, error } = await supabase
        .from("accounts")
        .update(payload)
        .eq("id", update.id)
        .select("id");
      if (error) {
        handleSupabaseError(error);
      }
      assertSupabaseFound(data, "Account record not found.");
    }
  },

  async appendAccounts(accounts: AccountRow[]): Promise<void> {
    if (!supabase) {
      return;
    }
    const formatted = accounts.map((a) => ({
      id: a.id || crypto.randomUUID(),
      resident_id: parseDbUuid(a.residentId),
      term_id: a.termId ?? null,
      room: a.room,
      bed: a.bed,
      ce_ref_no: a.ceRefNo,
      ce_issued: parseDbDate(a.ceIssued),
      ce_link: a.ceLink,
      account_notes: a.accountNotes,
      issuer_id: parseDbUuid(a.issuerId),
      check_in_date: parseDbDate(a.checkInDate),
      type: a.type || ""
    }));
    const { error } = await supabase.from("accounts").insert(formatted);
    if (error) {
      handleSupabaseError(error);
    }
  },

  async markCurrEvaluated(
    entries: { email: string; term: number | null; rowId?: string | number }[]
  ): Promise<void> {
    if (!supabase) {
      return;
    }
    for (const entry of entries) {
      let query = supabase.from("registrations").update({ evaluated: true });
      if (entry.rowId !== undefined && typeof entry.rowId === "string") {
        query = query.eq("id", entry.rowId);
      } else {
        query = query
          .ilike("email", entry.email.trim())
          .eq("term_id", entry.term)
          .eq("evaluated", false);
      }
      const { error } = await query;
      if (error) {
        handleSupabaseError(error);
      }
    }
  },

  async declineCurrRecord(
    email: string,
    term: number | null,
    reason: string,
    rowId?: string | number
  ): Promise<void> {
    if (!supabase) {
      return;
    }
    let query = supabase.from("registrations").update({ evaluated: true, decline_reason: reason });
    if (rowId !== undefined && typeof rowId === "string") {
      query = query.eq("id", rowId);
    } else {
      query = query.ilike("email", email.trim()).eq("term_id", term).eq("evaluated", false);
    }
    const { error } = await query;
    if (error) {
      handleSupabaseError(error);
    }
  },

  async updateAccountRoomBed(
    residentId: string,
    termId: number,
    room: string,
    bed: string
  ): Promise<void> {
    if (!supabase) {
      return;
    }
    const { data, error } = await supabase
      .from("accounts")
      .update({ room, bed })
      .eq("resident_id", residentId)
      .eq("term_id", termId)
      .select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(data, "Account record not found.");
  },

  async addAccount(account: AccountRow): Promise<void> {
    if (!supabase) {
      return;
    }
    const { error } = await supabase.from("accounts").insert({
      id: account.id || crypto.randomUUID(),
      resident_id: parseDbUuid(account.residentId),
      term_id: account.termId ?? null,
      room: account.room,
      bed: account.bed,
      ce_ref_no: account.ceRefNo,
      ce_issued: parseDbDate(account.ceIssued),
      ce_link: account.ceLink,
      account_notes: account.accountNotes,
      issuer_id: parseDbUuid(account.issuerId),
      check_in_date: parseDbDate(account.checkInDate),
      type: account.type || ""
    });
    if (error) {
      handleSupabaseError(error);
    }
  },

  async deleteAccountRow(residentId: string, termId: number): Promise<void> {
    if (!supabase) {
      return;
    }
    const { data, error } = await supabase
      .from("accounts")
      .delete()
      .eq("resident_id", residentId)
      .eq("term_id", termId)
      .select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(data, "Account record not found.");
  },

  async updateAccountBed(residentId: string, termId: number, bed: string): Promise<void> {
    if (!supabase) {
      return;
    }
    const { data, error } = await supabase
      .from("accounts")
      .update({ bed })
      .eq("resident_id", residentId)
      .eq("term_id", termId)
      .select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(data, "Account record not found.");
  }
};
