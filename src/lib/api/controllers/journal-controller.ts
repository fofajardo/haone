import { journalService, type JournalFilters } from "$api/services/journal-service";
import type {
  JournalEntryInput,
  JournalRecord,
  PaginatedResponse,
  PaginationOptions
} from "$lib/types";

export async function fetchJournalEntries(
  filters?: JournalFilters,
  options?: PaginationOptions,
  bypassCache?: boolean
): Promise<JournalRecord[] | PaginatedResponse<JournalRecord>> {
  return journalService.fetchJournalEntries(filters, options, bypassCache);
}

export async function fetchJournalEntryById(
  id: string,
  bypassCache = false
): Promise<JournalRecord | null> {
  return journalService.fetchJournalEntryById(id, bypassCache);
}

export async function addJournalEntry(data: JournalEntryInput): Promise<void> {
  return journalService.addJournalEntry(data);
}

export async function addJournalEntries(entries: JournalEntryInput[]): Promise<void> {
  for (const entry of entries) {
    await journalService.addJournalEntry(entry);
  }
}

export async function updateJournalEntry(id: string, data: JournalEntryInput): Promise<void> {
  return journalService.updateJournalEntry(id, data);
}

export async function deleteJournalEntry(id: string): Promise<void> {
  return journalService.deleteJournalEntry(id);
}

export async function batchAuditEntries(ids: string[]): Promise<void> {
  return journalService.batchAuditEntries(ids);
}

export async function updateJournalReceiptInfo(
  recordId: string,
  dateIssued: string,
  receiptId: string,
  receiptUrl?: string
): Promise<void> {
  return journalService.updateJournalEntry(recordId, {
    receipt: {
      id: receiptId,
      groupId: recordId,
      dateIssued,
      ...(receiptUrl !== undefined ? { receiptUrl } : {})
    }
  });
}
