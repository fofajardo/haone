import { fundAccountService } from "$api/services/fund-account-service";
import type { FundAccountRecord } from "$lib/types";

class FundAccountsState {
  list = $state<FundAccountRecord[]>([]);
  loaded = $state(false);
  loading = $state(false);

  activeList = $derived(this.list.filter((a) => a.status === "ACTIVE"));

  byId = $derived(
    Object.fromEntries(this.list.map((a) => [a.id, a])) as Record<string, FundAccountRecord>
  );

  byCode = $derived(
    Object.fromEntries(this.list.map((a) => [a.code.toUpperCase(), a])) as Record<
      string,
      FundAccountRecord
    >
  );

  async load(force = false) {
    if (this.loaded && !force) {
      return this.list;
    }
    this.loading = true;
    try {
      this.list = await fundAccountService.getFundAccounts(force);
      this.loaded = true;
    } finally {
      this.loading = false;
    }
    return this.list;
  }

  getLabel(idOrCode: string | null | undefined): string {
    if (!idOrCode) {
      return "N/A";
    }
    const key = idOrCode.trim();
    if (!key) {
      return "N/A";
    }
    const byId = this.byId[key];
    if (byId) {
      return byId.label;
    }
    const byCode = this.byCode[key.toUpperCase()];
    if (byCode) {
      return byCode.label;
    }
    return key;
  }

  getShortLabel(idOrCode: string | null | undefined): string {
    if (!idOrCode) {
      return "N/A";
    }
    const key = idOrCode.trim();
    if (!key) {
      return "N/A";
    }
    const byId = this.byId[key];
    if (byId) {
      return byId.shortLabel;
    }
    const byCode = this.byCode[key.toUpperCase()];
    if (byCode) {
      return byCode.shortLabel;
    }
    return key;
  }

  async upsert(
    account: Partial<FundAccountRecord> & {
      code: string;
      label: string;
      shortLabel: string;
    },
    updatedBy?: string | null
  ) {
    const saved = await fundAccountService.upsertFundAccount(account, updatedBy);
    await this.load(true);
    return saved;
  }

  async remove(id: string) {
    await fundAccountService.deleteFundAccount(id);
    await this.load(true);
  }
}

export const fundAccountsState = new FundAccountsState();
