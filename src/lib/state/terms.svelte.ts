import { termService, type TermRecord } from "$api/services/term-service";
import { formatTermLabel } from "$utils/formatters";

class TermsState {
  list = $state<TermRecord[]>([]);
  loaded = $state(false);
  loading = $state(false);

  byId = $derived(
    Object.fromEntries(this.list.map((t) => [String(t.termId), t])) as Record<string, TermRecord>
  );

  async load(force = false) {
    if (this.loaded && !force) {
      return this.list;
    }
    this.loading = true;
    try {
      this.list = await termService.getTerms(force);
      this.loaded = true;
    } finally {
      this.loading = false;
    }
    return this.list;
  }

  getLabel(termId: string | number | null | undefined): string {
    if (termId === null || termId === undefined || termId === "") {
      return "N/A";
    }
    const key = String(termId).trim();
    const found = this.byId[key];
    if (found) {
      return formatTermLabel(found);
    }
    return key;
  }
}

export const termsState = new TermsState();
