import { constantsService } from "$api/services/constants-service";
import { type ConstantRecord } from "$lib/types";

export async function fetchConstants(bypassCache = false): Promise<ConstantRecord[]> {
  return constantsService.fetchConstants(bypassCache);
}

export async function fetchConstantByKey(key: string): Promise<string | null> {
  return constantsService.fetchConstantByKey(key);
}

export async function addConstant(key: string, value: string, description = ""): Promise<void> {
  return constantsService.addConstant(key, value, description);
}

export async function updateConstant(key: string, value: string): Promise<void> {
  return constantsService.updateConstant(key, value);
}

export async function batchUpdateConstants(
  updates: { range: string; values: any[][] }[]
): Promise<void> {
  return constantsService.batchUpdateConstants(updates);
}
