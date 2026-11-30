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
  reservationType: string;
  suffix?: string;
  nickname?: string;
  livedFirstName?: string;
  livedLastName?: string;
  sex?: string;
  gender?: string;
  declineReason?: string;
  rowIndex: number;
}

export interface ReservationRow {
  id: string;
  residentId: string;
  termId: number | null;
  room: string;
  bed: string;
  ceRefNo: string;
  ceIssued: string;
  ceLink: string;
  notes: string;
  issuerId: string;
  checkInDate: string;
  type: string;
}

export interface ReservationUpdate {
  id: string;
  room?: string;
  bed?: string;
  checkInDate?: string;
}

function mapReservationRow(row: any): ReservationRow {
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
    notes: row.notes || "",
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
      reservationType: (row.reservation_type || "").trim().toUpperCase(),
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

  async fetchReservations(bypassCache = false): Promise<ReservationRow[]> {
    if (!supabase) {
      return [];
    }
    const sb = supabase;
    const data = await cachedQuery(
      "table:reservations:all",
      () =>
        fetchAllSupabaseRows(() =>
          sb
            .from("reservations")
            .select("*")
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
        ),
      { bypassCache }
    );
    return data.map(mapReservationRow);
  },

  async updateReservations(updates: ReservationUpdate[]): Promise<void> {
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
        .from("reservations")
        .update(payload)
        .eq("id", update.id)
        .select("id");
      if (error) {
        handleSupabaseError(error);
      }
      assertSupabaseFound(data, "Reservation record not found.");
    }
  },

  async appendReservations(reservations: ReservationRow[]): Promise<void> {
    if (!supabase) {
      return;
    }
    const formatted = reservations.map((r) => ({
      id: r.id || crypto.randomUUID(),
      resident_id: parseDbUuid(r.residentId),
      term_id: r.termId ?? null,
      room: r.room,
      bed: r.bed,
      ce_ref_no: r.ceRefNo,
      ce_issued: parseDbDate(r.ceIssued),
      ce_link: r.ceLink,
      notes: r.notes,
      issuer_id: parseDbUuid(r.issuerId),
      check_in_date: parseDbDate(r.checkInDate),
      type: r.type || ""
    }));
    const { error } = await supabase.from("reservations").insert(formatted);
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

  async updateReservationRoomBed(
    residentId: string,
    termId: number,
    room: string,
    bed: string
  ): Promise<void> {
    if (!supabase) {
      return;
    }
    const { data, error } = await supabase
      .from("reservations")
      .update({ room, bed })
      .eq("resident_id", residentId)
      .eq("term_id", termId)
      .select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(data, "Reservation record not found.");
  },

  async addReservation(reservation: ReservationRow): Promise<void> {
    if (!supabase) {
      return;
    }
    const { error } = await supabase.from("reservations").insert({
      id: reservation.id || crypto.randomUUID(),
      resident_id: parseDbUuid(reservation.residentId),
      term_id: reservation.termId ?? null,
      room: reservation.room,
      bed: reservation.bed,
      ce_ref_no: reservation.ceRefNo,
      ce_issued: parseDbDate(reservation.ceIssued),
      ce_link: reservation.ceLink,
      notes: reservation.notes,
      issuer_id: parseDbUuid(reservation.issuerId),
      check_in_date: parseDbDate(reservation.checkInDate),
      type: reservation.type || ""
    });
    if (error) {
      handleSupabaseError(error);
    }
  },

  async deleteReservationRow(residentId: string, termId: number): Promise<void> {
    if (!supabase) {
      return;
    }
    const { data, error } = await supabase
      .from("reservations")
      .delete()
      .eq("resident_id", residentId)
      .eq("term_id", termId)
      .select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(data, "Reservation record not found.");
  },

  async updateReservationBed(residentId: string, termId: number, bed: string): Promise<void> {
    if (!supabase) {
      return;
    }
    const { data, error } = await supabase
      .from("reservations")
      .update({ bed })
      .eq("resident_id", residentId)
      .eq("term_id", termId)
      .select("id");
    if (error) {
      handleSupabaseError(error);
    }
    assertSupabaseFound(data, "Reservation record not found.");
  }
};
