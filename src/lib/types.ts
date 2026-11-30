/**
 * Centralized Type & Schema Definitions for HAOne.
 */

/* ==========================================
 * Page & General Types
 * ========================================== */

export interface GoogleUserInfo {
  sub?: string;
  name: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
  email: string;
  email_verified?: boolean;
  hd?: string;
}

export interface GoogleAuthToken {
  access_token: string;
  expires_in: number;
  scope: string;
  token_type: string;
  id_token: string;
}

export interface TokenExchangeResponse {
  tokenData: GoogleAuthToken;
  user: UserRecord;
  isInstanceAdmin: boolean;
  permissions: string[];
}

export interface CredentialPayload {
  email: string;
  sub: string;
  isInstanceAdmin: boolean;
  exp?: number;
}

export interface AuthExchangeResult {
  tokenData: {
    access_token: string;
    id_token: string;
    scope?: string;
  };
  user: UserRecord;
  isInstanceAdmin: boolean;
  savedType: "admin" | "resident";
  target: string;
}

export interface ReceiptItem {
  name: string;
  amount: number;
}

export type PaymentReferenceKey =
  "ref" | "ref_2" | "instapay" | "lbp" | "maya" | "bpi_otc" | "bdo" | "url" | (string & {});
export type PaymentReferences = Partial<Record<PaymentReferenceKey, string>>;

export const PAYMENT_REFERENCE_LABELS: Record<string, string> = {
  ref: "Reference Number",
  ref_2: "Reference Number (Secondary)",
  instapay: "InstaPay Invoice Number",
  lbp: "Reference ID (LBP)",
  maya: "Reference ID (MAYA PHILIPPINES, INC)",
  bpi_otc: "Reference ID (BPI OTC DEPOSIT)",
  bdo: "Reference ID (BDO)",
  url: "Reference URL"
};

export interface ReceiptData {
  dateIssued: string;
  paymentDate: string;
  processor: string;
  paymentReferences: PaymentReferences | null;
  termId: number | null;
  seriesNumber: string;
  receivedFrom: string;
  receivedBy: string;
  notes: string;
  transactionType: string;
  branding: string;
  stno: string;
  items: ReceiptItem[];
}

export interface ClearanceData {
  name: string;
  stno: string;
  termId: number | null;
  dateIssued: string;
  refNo: string;
  branding: string;
  signatory: string;
  signatoryTitle: string;
}

export interface FeaturedImageItem {
  id?: string;
  image: string;
  author: string;
  title: string;
  award?: string;
  description: string;
  camera?: string;
  cameraDetails?: string;
  voteLink?: string;
  hidden?: boolean;
}

export interface BrandingProfile {
  name: string;
  shortName: string;
  logoUrl: string;
  logoUrlDark: string;
  logoAlt: string;
  letterheadUrl: string;
  issuerName: string;
  emailHeaderUrl: string;
  googleClientId: string;
  replyTo: string;
  sectionRules?: string;
  regFormUrl?: string;
  paymentInstructionsUrl?: string;
  defaultReminders?: string;
  laundryRules?: string[];
  hero?: FeaturedImageItem[];
}

export interface EmailTemplate<T> {
  subject: (data: T, branding: BrandingProfile) => string;
  generateHtml: (data: T, branding: BrandingProfile) => string;
}

/* ==========================================
 * Data Record Interfaces
 * ========================================== */

export interface ResidentRecord {
  email: string;
  termId: number;
  room: string;
  bed: string;
  name: string;
  stno: string;
  totalBase: number;
  paid: number;
  waived: number;
  bal: number;
  feeBalances?: Record<
    string,
    { base: number; paid: number; waived: number; balance: number; collectionPeriods: number }
  >;
  isFullyPaid: boolean;
  notes: string;
  college: string;
  program: string;
  ceIssued: string;
  ceRefNo: string;
  ceLink: string;
  ceFullName: string;
  id: string;
  residentId: string;
  ledgerId: string;
  checkInDate: string;
  type: string;
}

export interface AcknowledgmentReceiptRecord {
  id: string;
  groupId: string;
  dateIssued?: string | null;
  receiptUrl?: string | null;
}

export interface JournalItemRecord {
  id?: string;
  groupId?: string;
  feeCode: FeeCode;
  value: number;
}

export interface JournalRecord {
  /** Primary key of the `journal_groups` row. */
  id: string;
  /** Transaction date (`YYYY-MM-DD`). */
  date: string;
  /** UUID of the officer/user who recorded the transaction (`journal_groups.creator_id`). */
  creatorId?: string;
  /** UUID of the resident associated with the transaction (`journal_groups.resident_id`); omitted for funds-only entries. */
  residentId?: string;
  /** UUID of the fund account / mode of payment (`journal_groups.fund_account_id`). */
  fundAccountId: string;
  /** Academic term ID (`journal_groups.term_id`), or `null` if unscoped. */
  termId: number | null;
  /** Transaction type (e.g. `PAYMENT`, `COLLECTION`, `EXPENSE`, `FUND_TRANSFER`). */
  type: string;
  /** Public transaction notes visible to residents and officers. */
  notes: string;
  /** Officer-only internal notes (redacted for resident sessions). */
  notesPrivate: string;
  /** Structured external payment reference numbers (e.g. GCash, bank transfer). */
  paymentReferences: PaymentReferences | null;
  /** UUID of the auditor who verified this transaction (`00000000-0000-0000-0000-000000000000` for migrated audits), or `null` if unaudited. */
  auditorId: string | null;
  /** Line items from `journal` belonging to this group. */
  items: JournalItemRecord[];
  /** Linked acknowledgment receipt, if issued (only applicable when `residentId` is set). */
  receipt?: AcknowledgmentReceiptRecord | null;
  /** Joined email of the creator (`users.email`). */
  creatorEmail: string;
  /** Joined email of the resident (`users.email`). */
  residentEmail: string;
  /** Joined display name of the creator (`users_view.display_name`). */
  creatorName: string;
  /** Joined display name of the resident (`users_view.display_name`). */
  residentName: string;
  /** Joined student number of the resident (`users.student_no`). */
  residentStudentNo: string;
  /** Computed sum of line item values. */
  amount: number;
  /** Client-derived numeric weight of `date` used for chronological sorting. */
  dateWeight?: number;
  /** Client-derived tie-breaker index within a ledger view. */
  ledgerIndex?: number;
  /** Client-derived cumulative balance at this entry in a ledger/report. */
  runningBalance?: number;
  /** Client-derived inflow amount for financial reports. */
  incoming?: number;
  /** Client-derived outflow amount for financial reports. */
  outgoing?: number;
}

export type JournalEntryInput = Partial<
  Omit<
    JournalRecord,
    "creatorEmail" | "residentEmail" | "creatorName" | "residentName" | "residentStudentNo"
  >
>;

export interface UserMetadata {
  phone?: string;
  alt_email?: string;
  secondary_contact?: string;
  address?: string;
  notes?: string;
  nickname?: string;
  lived_first_name?: string;
  lived_last_name?: string;
  fb_link?: string;
  birthday?: string;
  sex?: string;
  gender?: string;
  [key: string]: string | undefined;
}

export const SEX_OPTIONS = [
  { value: "Male", label: "Male" },
  { value: "Female", label: "Female" },
  { value: "Intersex", label: "Intersex" },
  { value: "Prefer not to say", label: "Prefer not to say" }
] as const;

export interface UserRecord {
  permissions?: string[];
  email: string;
  lastName: string;
  firstName: string;
  middleName: string;
  suffix: string;
  displayName: string;
  displayNameFormal: string;
  studentNo: string;
  avatarUrl?: string;
  college: string;
  program: string;
  tags?: string;
  metadata?: UserMetadata | null;
  id: string;
}

export interface LaundryRecord {
  id: string;
  residentId: string;
  date: string;
  timeStart: string;
  timeEnd: string;
  status: LaundryStatus | string;
  cancelReason: string;
  creationTimestamp?: string;
  cancelTimestamp?: string;
  displayName?: string;
  room?: string;
}

export interface PaymentRequestItemRecord {
  feeCode: FeeCode;
  value: number;
}

export interface PaymentRequestRecord {
  id: string;
  residentId: string;
  date: string;
  items: PaymentRequestItemRecord[];
  amount: number;
  fundAccountId: string;
  type: string;
  proofLink: string;
  status: string;
  notes: string;
  statusReason?: string;
  name?: string;
}

export interface AnnouncementRecord {
  id: string;
  creatorId: string;
  dateCreated: string;
  startDate: string;
  expiryDate: string;
  isIndefinite: boolean;
  isAdminOnly: boolean;
  isUnlisted: boolean;
  slug: string;
  creatorName?: string;
  tags: string;
  title: string;
  content: string;
  broadcastCount: number;
}

export interface OfficerRecord {
  id: string;
  residentId: string;
  position: string;
  name: string;
  nickname?: string;
  email: string;
  fbLink?: string;
  termId: number | null;
  committee: string;
  status: OfficerStatus | string;
}

export interface AchievementRecord {
  id: string;
  creatorId: string;
  name: string;
  description: string;
  icon: string;
  extraUrl: string;
  termId?: number | null;
  points: number;
  totalEligibleCount?: number;
}

export interface AchievementLogRecord {
  id: string;
  creatorId: string;
  residentId: string;
  date: string;
  achievementId: string;
  termId?: number | null;
  displayName?: string;
  isPublic?: boolean;
}

export interface UserSettingsRecord {
  residentId: string;
  isPublicAchievementList: boolean;
  residentNav: string;
  adminNav: string;
  density: string;
  typography: string;
  theme: string;
  isReducedMotion: boolean;
  clockFormat: string;
  calendarView: "month" | "week" | "day" | "history";
}

export interface ConstantRecord {
  key: string;
  value: string;
  description: string;
}

export interface FridgeItemRecord {
  id: string;
  residentId: string;
  name: string;
  compartment: FridgeCompartment | string;
  locationDetails: string;
  dateStored: string;
  expiryDate?: string;
  photoUrl?: string;
  status: FridgeItemStatus | string;
  notes?: string;
  checkOutDate?: string;
  tags?: string[];
  actionBy?: string;
  // Joined / enriched display fields
  residentName?: string;
  actionByName?: string;
  room?: string;
}

/* ==========================================
 * Enums & Associated Constants
 * ========================================== */

export enum UserTag {
  STUDENT = "STUDENT",
  BOOTCAMP = "BOOTCAMP",
  ALUMNUS = "ALUMNUS",
  FACULTY = "FACULTY",
  STAFF = "STAFF",
  REPS = "REPS",
  INTERNAL = "INTERNAL",
  DECEASED = "DECEASED",
  BACKED_OUT = "BACKED-OUT",
  RETURNING = "RETURNING",
  GUEST = "GUEST",
  TRANSFERRED_DORM = "TRANSFERRED_DORM",
  TRANSFERRED_OUTSIDE = "TRANSFERRED_OUTSIDE",
  UNKNOWN = "UNKNOWN"
}

export enum ReservationType {
  STUDENT = "STUDENT",
  TRANSIENT = "TRANSIENT",
  BOOTCAMP = "BOOTCAMP",
  ALUMNUS = "ALUMNUS",
  FACULTY = "FACULTY",
  STAFF = "STAFF",
  REPS = "REPS"
}

export const RESERVATION_TYPE_LABELS: Record<ReservationType, string> = {
  [ReservationType.STUDENT]: "Student (UP Mail required)",
  [ReservationType.TRANSIENT]: "Transient without classification",
  [ReservationType.BOOTCAMP]: "Bootcamp/Associate Degree Candidate",
  [ReservationType.ALUMNUS]: "Former Resident/Alum",
  [ReservationType.FACULTY]: "UHO Beneficiary: Faculty",
  [ReservationType.STAFF]: "UHO Beneficiary: Staff",
  [ReservationType.REPS]: "UHO Beneficiary: Research, Extension, and Professional Staff"
};

export const USER_TAG_LABELS: Record<string, string> = {
  [UserTag.STUDENT]: "Student",
  [UserTag.BOOTCAMP]: "Bootcamp/Associate Degree Candidate",
  [UserTag.ALUMNUS]: "Former Resident/Alum",
  [UserTag.FACULTY]: "UHO Beneficiary: Faculty",
  [UserTag.STAFF]: "UHO Beneficiary: Staff",
  [UserTag.REPS]: "UHO Beneficiary: Research, Extension, and Professional Staff",
  [UserTag.INTERNAL]: "Internal (Do Not Use)",
  [UserTag.DECEASED]: "Deceased",
  [UserTag.BACKED_OUT]: "Backed-out",
  [UserTag.RETURNING]: "Returning",
  [UserTag.GUEST]: "Guest",
  [UserTag.TRANSFERRED_DORM]: "Transferred to another UP residence hall",
  [UserTag.TRANSFERRED_OUTSIDE]: "Transferred to an outside housing facility",
  [UserTag.UNKNOWN]: "Unknown"
};

export const USER_TAG_COLORS: Record<string, string> = {
  [UserTag.STUDENT]: "bg-emerald-100 text-emerald-700 border-emerald-200",
  [UserTag.BOOTCAMP]: "bg-emerald-100 text-emerald-700 border-emerald-200",
  [UserTag.ALUMNUS]: "bg-blue-100 text-blue-700 border-blue-200",
  [UserTag.FACULTY]: "bg-purple-100 text-purple-700 border-purple-200",
  [UserTag.STAFF]: "bg-purple-100 text-purple-700 border-purple-200",
  [UserTag.REPS]: "bg-purple-100 text-purple-700 border-purple-200",
  [UserTag.INTERNAL]: "bg-amber-100 text-amber-700 border-amber-200",
  [UserTag.DECEASED]: "bg-red-100 text-red-700 border-red-200",
  [UserTag.BACKED_OUT]: "bg-red-100 text-red-700 border-red-200",
  [UserTag.RETURNING]: "bg-cyan-100 text-cyan-700 border-cyan-200",
  [UserTag.GUEST]: "bg-slate-100 text-slate-700 border-slate-200",
  [UserTag.TRANSFERRED_DORM]: "bg-orange-100 text-orange-700 border-orange-200",
  [UserTag.TRANSFERRED_OUTSIDE]: "bg-orange-100 text-orange-700 border-orange-200",
  [UserTag.UNKNOWN]: "bg-stone-100 text-stone-700 border-stone-200",
  DEFAULT: "bg-muted text-muted-foreground border-border"
};

export enum TransactionType {
  COLLECTION = "COLLECTION",
  COLLECTION_OTHERS = "COLLECTION_OTHERS",
  CARRYOVER = "CARRYOVER",
  FUND_TRANSFER = "FUND_TRANSFER",
  TRANSFER_FROM = "TRANSFER_FROM",
  TRANSFER_TO = "TRANSFER_TO",
  DISCREPANCY = "DISCREPANCY",
  REFUND = "REFUND",
  REFUND_COLLECTION = "COLLECTION_REFUND",
  RECLASSIFY = "RECLASSIFY",
  PURCHASE = "PURCHASE",
  WATER = "WATER",
  WATER_AA = "WATER_AQUA_ALTRIA",
  TRANSACTION_FEE = "TRANSACTION_FEE",
  UPLB_ADA_FEE = "UPLB_ADA_FEE",
  TRANSPORTATION = "TRANSPORTATION",
  EOS = "EOS",
  EOS_UNSETTLED = "EOS_UNSETTLED",
  WAIVED = "WAIVED",
  NOTE_MARKER = "NOTE_MARKER",
  TYPE_RESERVED = "TYPE_RESERVED"
}

export interface TransactionTypeMetadata {
  key: TransactionType;
  value: string;
  label: string;
}

export const TRANSACTION_TYPE_CONFIG: Record<TransactionType, { val: string; label: string }> = {
  [TransactionType.COLLECTION]: { val: "COLLECTION", label: "Collection" },
  [TransactionType.COLLECTION_OTHERS]: { val: "COLLECTION_OTHERS", label: "Collection (Others)" },
  [TransactionType.CARRYOVER]: { val: "CARRYOVER", label: "Carryover" },
  [TransactionType.FUND_TRANSFER]: { val: "FUND_TRANSFER", label: "Fund Transfer" },
  [TransactionType.TRANSFER_FROM]: { val: "TRANSFER_FROM", label: "Transfer From" },
  [TransactionType.TRANSFER_TO]: { val: "TRANSFER_TO", label: "Transfer To" },
  [TransactionType.DISCREPANCY]: { val: "DISCREPANCY", label: "Discrepancy" },
  [TransactionType.REFUND]: { val: "REFUND", label: "Refund (General)" },
  [TransactionType.REFUND_COLLECTION]: { val: "COLLECTION_REFUND", label: "Refund (Collection)" },
  [TransactionType.RECLASSIFY]: { val: "RECLASSIFY", label: "Reclassify" },
  [TransactionType.PURCHASE]: { val: "PURCHASE", label: "Purchase" },
  [TransactionType.WATER_AA]: { val: "WATER_AQUA_ALTRIA", label: "Purchase: Water (Aqua Altria)" },
  [TransactionType.WATER]: { val: "WATER", label: "Purchase: Water" },
  [TransactionType.TRANSACTION_FEE]: { val: "TRANSACTION_FEE", label: "Transaction Fees" },
  [TransactionType.UPLB_ADA_FEE]: { val: "UPLB_ADA_FEE", label: "UPLB ADA Fees" },
  [TransactionType.TRANSPORTATION]: { val: "TRANSPORTATION", label: "Transportation Fees" },
  [TransactionType.EOS]: { val: "EOS", label: "End of Term" },
  [TransactionType.EOS_UNSETTLED]: { val: "EOS_UNSETTLED", label: "End of Term (Unsettled)" },
  [TransactionType.WAIVED]: { val: "WAIVED", label: "Waived" },
  [TransactionType.NOTE_MARKER]: { val: "NOTE_MARKER", label: "Note Marker" },
  [TransactionType.TYPE_RESERVED]: { val: "DO_NOT_USE", label: "Reserved (Hidden)" }
};

export const TRANSACTION_TYPE_OPTIONS: TransactionTypeMetadata[] = (
  Object.keys(TRANSACTION_TYPE_CONFIG) as TransactionType[]
)
  .filter((k) => k !== TransactionType.TYPE_RESERVED && k !== TransactionType.NOTE_MARKER)
  .map((key) => ({
    key,
    value: TRANSACTION_TYPE_CONFIG[key].val,
    label: TRANSACTION_TYPE_CONFIG[key].label
  }))
  .sort((a, b) => a.label.localeCompare(b.label));

export const TRANSACTION_TYPE_FUNDS_ONLY: TransactionType[] = [
  TransactionType.CARRYOVER,
  TransactionType.DISCREPANCY,
  TransactionType.EOS,
  TransactionType.EOS_UNSETTLED,
  TransactionType.PURCHASE,
  TransactionType.REFUND,
  TransactionType.TRANSPORTATION,
  TransactionType.UPLB_ADA_FEE,
  TransactionType.WATER_AA,
  TransactionType.WATER
];

export const TRANSACTION_TYPE_WITH_RECEIPT: TransactionType[] = [
  TransactionType.WAIVED,
  TransactionType.COLLECTION
];

export const TRANSACTION_TYPE_MAYBE_WITH_RECEIPT: TransactionType[] = [
  TransactionType.RECLASSIFY,
  TransactionType.COLLECTION_OTHERS,
  TransactionType.TRANSFER_TO,
  TransactionType.TRANSFER_FROM,
  TransactionType.REFUND_COLLECTION,
  TransactionType.REFUND
];

export enum PaymentRequestStatus {
  PENDING = "PENDING",
  APPROVED = "APPROVED",
  DECLINED = "DECLINED",
  CANCELLED = "CANCELLED"
}

export const PAYMENT_REQUEST_STATUS_COLORS: Record<string, string> = {
  [PaymentRequestStatus.PENDING]: "bg-amber-100 text-amber-700 border-amber-200",
  [PaymentRequestStatus.APPROVED]: "bg-emerald-100 text-emerald-700 border-emerald-200",
  [PaymentRequestStatus.DECLINED]: "bg-rose-100 text-rose-700 border-rose-200",
  [PaymentRequestStatus.CANCELLED]: "bg-slate-100 text-slate-700 border-slate-200",
  DEFAULT: "bg-muted text-muted-foreground border-border"
};

export enum OfficerStatus {
  ACTIVE = "ACTIVE",
  RESIGNED = "RESIGNED",
  CHANGED_POSITION = "CHANGED_POSITION"
}

export enum LaundryStatus {
  ACTIVE = "ACTIVE",
  COMPLETED = "COMPLETED",
  CANCELLED_BY_ADMIN = "CANCELLED_BY_ADMIN",
  CANCELLED_BY_USER = "CANCELLED_BY_USER"
}

export type FeeCode = string;

export const FeeCode = {
  WATER: "1",
  ASSOC: "2",
  MISC: "3"
} as const;

export type FundAccountStatus = "ACTIVE" | "INACTIVE" | "RETIRED";

export interface FundAccountRecord {
  id: string;
  code: string;
  label: string;
  shortLabel: string;
  handlerId: string | null;
  accountNumber: string | null;
  notes: string | null;
  qrContents: string | null;
  status: FundAccountStatus;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
  updatedBy?: string | null;
}

export interface FeeCodeConfig {
  id: string;
  label: string;
  shortLabel: string;
  color: string;
  canWaive: boolean;
  isMandatory: boolean;
  sortOrder: number;
}

export function getJournalFeeValue(
  record: { items?: { feeCode: FeeCode; value: number }[]; feeCode?: FeeCode; value?: number },
  code: FeeCode
): number {
  if (record.items && record.items.length > 0) {
    return record.items
      .filter((item) => item.feeCode === code)
      .reduce((sum, item) => sum + item.value, 0);
  }
  if (record.feeCode === code) {
    return record.value || 0;
  }
  return 0;
}

export function getJournalActiveItems(
  record: { items?: { feeCode: FeeCode; value: number }[]; feeCode?: FeeCode; value?: number },
  configs: FeeCodeConfig[] = []
): { code: FeeCode; name: string; amount: number }[] {
  return configs
    .map((cfg) => ({
      code: cfg.id,
      name: cfg.label,
      amount: getJournalFeeValue(record, cfg.id)
    }))
    .filter((item) => item.amount !== 0);
}

export function isPendingReceipt(
  record: Pick<JournalRecord, "termId" | "residentId" | "receipt" | "type">,
  termId: number | null
): boolean {
  if (record.termId !== termId || !record.residentId) {
    return false;
  }
  if (record.receipt?.dateIssued) {
    return false;
  }
  const isReceiptType =
    TRANSACTION_TYPE_WITH_RECEIPT.includes(record.type as TransactionType) ||
    record.type === TransactionType.COLLECTION_OTHERS;
  return Boolean(record.receipt) || isReceiptType;
}

export enum AnnouncementStatus {
  ACTIVE = "ACTIVE",
  FUTURE = "FUTURE",
  EXPIRED = "EXPIRED"
}

export const ANNOUNCEMENT_STATUS_COLORS: Record<string, string> = {
  [AnnouncementStatus.ACTIVE]: "bg-emerald-100 text-emerald-700 border-emerald-200",
  [AnnouncementStatus.FUTURE]: "bg-blue-100 text-blue-700 border-blue-200",
  [AnnouncementStatus.EXPIRED]: "bg-slate-100 text-slate-700 border-slate-200",
  DEFAULT: "bg-muted text-muted-foreground border-border"
};

export enum AnnouncementTag {
  IMPORTANT = "IMPORTANT",
  MAINTENANCE = "MAINTENANCE",
  EVENT = "EVENT",
  BILLING = "BILLING",
  SECURITY = "SECURITY",
  NEWS = "NEWS",
  REGISTRATION = "REGISTRATION",
  CLEANING = "CLEANING"
}

export const ANNOUNCEMENT_TAG_LIST = Object.values(AnnouncementTag);

export const ANNOUNCEMENT_TAG_COLORS: Record<string, string> = {
  [AnnouncementTag.IMPORTANT]: "bg-red-100 text-red-700 border-red-200",
  [AnnouncementTag.MAINTENANCE]: "bg-amber-100 text-amber-700 border-amber-200",
  [AnnouncementTag.EVENT]: "bg-purple-100 text-purple-700 border-purple-200",
  [AnnouncementTag.BILLING]: "bg-blue-100 text-blue-700 border-blue-200",
  [AnnouncementTag.SECURITY]: "bg-rose-100 text-rose-700 border-rose-200",
  [AnnouncementTag.NEWS]: "bg-emerald-100 text-emerald-700 border-emerald-200",
  [AnnouncementTag.REGISTRATION]: "bg-cyan-100 text-cyan-700 border-cyan-200",
  [AnnouncementTag.CLEANING]: "bg-slate-100 text-slate-700 border-slate-200",
  DEFAULT: "bg-muted text-muted-foreground border-border"
};

export enum FridgeTag {
  PRIVATE = "PRIVATE",
  FOR_SHARING = "FOR_SHARING",
  HALAL = "HALAL",
  VEGETARIAN = "VEGETARIAN",
  VEGAN = "VEGAN",
  DAIRY_FREE = "DAIRY_FREE",
  GLUTEN_FREE = "GLUTEN_FREE",
  CONTAINS_NUTS = "CONTAINS_NUTS",
  CONTAINS_SEAFOOD = "CONTAINS_SEAFOOD",
  CONTAINS_PORK = "CONTAINS_PORK",
  LEFTOVER = "LEFTOVER",
  MEAL_PREP = "MEAL_PREP",
  SNACK = "SNACK",
  DESSERT = "DESSERT",
  BAKERY = "BAKERY",
  CONDIMENT = "CONDIMENT",
  BEVERAGE = "BEVERAGE",
  DAIRY_MILK = "DAIRY_MILK",
  PRODUCE_FRUIT = "PRODUCE_FRUIT",
  PRODUCE_VEGGIE = "PRODUCE_VEGGIE",
  MEAT_POULTRY = "MEAT_POULTRY",
  SEAFOOD = "SEAFOOD",
  FROZEN_MEAL = "FROZEN_MEAL",
  ICE_CREAM = "ICE_CREAM",
  MEDICINE = "MEDICINE",
  EXPIRING_SOON = "EXPIRING_SOON"
}

export const FRIDGE_TAG_LABELS: Record<string, string> = {
  [FridgeTag.PRIVATE]: "Private/Do Not Touch",
  [FridgeTag.FOR_SHARING]: "For Sharing/Free to Eat",
  [FridgeTag.HALAL]: "Halal",
  [FridgeTag.VEGETARIAN]: "Vegetarian",
  [FridgeTag.VEGAN]: "Vegan",
  [FridgeTag.DAIRY_FREE]: "Dairy-Free",
  [FridgeTag.GLUTEN_FREE]: "Gluten-Free",
  [FridgeTag.CONTAINS_NUTS]: "Contains Nuts",
  [FridgeTag.CONTAINS_SEAFOOD]: "Contains Seafood",
  [FridgeTag.CONTAINS_PORK]: "Contains Pork",
  [FridgeTag.LEFTOVER]: "Leftovers",
  [FridgeTag.MEAL_PREP]: "Meal Prep",
  [FridgeTag.SNACK]: "Snacks/Finger Food",
  [FridgeTag.DESSERT]: "Dessert/Sweet",
  [FridgeTag.BAKERY]: "Bakery/Bread",
  [FridgeTag.CONDIMENT]: "Condiment/Sauce/Spread",
  [FridgeTag.BEVERAGE]: "Beverage/Drink",
  [FridgeTag.DAIRY_MILK]: "Milk/Dairy/Cheese",
  [FridgeTag.PRODUCE_FRUIT]: "Fresh Fruit",
  [FridgeTag.PRODUCE_VEGGIE]: "Vegetables/Salad",
  [FridgeTag.MEAT_POULTRY]: "Meat/Poultry",
  [FridgeTag.SEAFOOD]: "Seafood/Fish",
  [FridgeTag.FROZEN_MEAL]: "Frozen Meal",
  [FridgeTag.ICE_CREAM]: "Ice Cream/Popsicle",
  [FridgeTag.MEDICINE]: "Medicine/Insulin",
  [FridgeTag.EXPIRING_SOON]: "Expiring Soon"
};

export const FRIDGE_TAG_COLORS: Record<string, string> = {
  [FridgeTag.PRIVATE]: "bg-rose-100 text-rose-700 border-rose-200",
  [FridgeTag.FOR_SHARING]: "bg-emerald-100 text-emerald-700 border-emerald-200",
  [FridgeTag.HALAL]: "bg-teal-100 text-teal-700 border-teal-200",
  [FridgeTag.VEGETARIAN]: "bg-green-100 text-green-700 border-green-200",
  [FridgeTag.VEGAN]: "bg-emerald-100 text-emerald-800 border-emerald-300",
  [FridgeTag.DAIRY_FREE]: "bg-sky-100 text-sky-700 border-sky-200",
  [FridgeTag.GLUTEN_FREE]: "bg-amber-100 text-amber-800 border-amber-300",
  [FridgeTag.CONTAINS_NUTS]: "bg-orange-100 text-orange-800 border-orange-200",
  [FridgeTag.CONTAINS_SEAFOOD]: "bg-cyan-100 text-cyan-800 border-cyan-200",
  [FridgeTag.CONTAINS_PORK]: "bg-pink-100 text-pink-700 border-pink-200",
  [FridgeTag.LEFTOVER]: "bg-amber-100 text-amber-700 border-amber-200",
  [FridgeTag.MEAL_PREP]: "bg-indigo-100 text-indigo-700 border-indigo-200",
  [FridgeTag.SNACK]: "bg-yellow-100 text-yellow-800 border-yellow-200",
  [FridgeTag.DESSERT]: "bg-fuchsia-100 text-fuchsia-700 border-fuchsia-200",
  [FridgeTag.BAKERY]: "bg-amber-100 text-amber-700 border-amber-200",
  [FridgeTag.CONDIMENT]: "bg-purple-100 text-purple-700 border-purple-200",
  [FridgeTag.BEVERAGE]: "bg-blue-100 text-blue-700 border-blue-200",
  [FridgeTag.DAIRY_MILK]: "bg-blue-100 text-blue-800 border-blue-200",
  [FridgeTag.PRODUCE_FRUIT]: "bg-lime-100 text-lime-800 border-lime-200",
  [FridgeTag.PRODUCE_VEGGIE]: "bg-emerald-100 text-emerald-700 border-emerald-200",
  [FridgeTag.MEAT_POULTRY]: "bg-red-100 text-red-700 border-red-200",
  [FridgeTag.SEAFOOD]: "bg-cyan-100 text-cyan-700 border-cyan-200",
  [FridgeTag.FROZEN_MEAL]: "bg-sky-100 text-sky-800 border-sky-300",
  [FridgeTag.ICE_CREAM]: "bg-pink-100 text-pink-700 border-pink-200",
  [FridgeTag.MEDICINE]: "bg-violet-100 text-violet-700 border-violet-200",
  [FridgeTag.EXPIRING_SOON]: "bg-orange-100 text-orange-700 border-orange-200",
  DEFAULT: "bg-muted text-muted-foreground border-border"
};

export const FRIDGE_TAG_LIST = Object.values(FridgeTag);

export enum FridgeCompartment {
  FREEZER = "FREEZER",
  REFRIGERATOR = "REFRIGERATOR"
}

export const FRIDGE_COMPARTMENT_LABELS: Record<string, string> = {
  [FridgeCompartment.FREEZER]: "Freezer",
  [FridgeCompartment.REFRIGERATOR]: "Refrigerator (Lower)"
};

export enum FridgeItemStatus {
  STORED = "STORED",
  CHECKED_OUT = "CHECKED_OUT",
  CHECKED_OUT_HISTORY = "CHECKED_OUT_HISTORY",
  DISCARDED = "DISCARDED"
}

export const FRIDGE_ITEM_STATUS_COLORS: Record<string, string> = {
  [FridgeItemStatus.STORED]: "bg-emerald-100 text-emerald-700 border-emerald-200",
  [FridgeItemStatus.CHECKED_OUT]: "bg-slate-100 text-slate-700 border-slate-200",
  [FridgeItemStatus.CHECKED_OUT_HISTORY]: "bg-zinc-100 text-zinc-500 border-zinc-200",
  [FridgeItemStatus.DISCARDED]: "bg-rose-100 text-rose-700 border-rose-200",
  DEFAULT: "bg-muted text-muted-foreground border-border"
};

export interface PaginationOptions {
  page?: number;
  pageSize?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  filters?: Record<string, any>;
  bypassCache?: boolean;
}

export interface PaginatedResponse<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface CustomServiceItem {
  title: string;
  url: string;
  icon: any;
  description?: string;
  target: "admin" | "resident";
  isAllowed?: (reservationType: string, room?: string) => boolean;
}

export enum FeatureFlagKey {
  LAUNDRY_SERVICE = "services.laundry",
  FRIDGE_SERVICE = "services.fridge",

  ONBOARDING_ACCTYPE_UHO = "onboarding.accountType.uho",
  ONBOARDING_ACCTYPE_ALUMNI = "onboarding.accountType.alumni"
}
