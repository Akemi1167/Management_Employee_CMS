export interface ApiErrorBody {
  statusCode: number;
  message?: string | string[];
  code?: string;
  sharedWithEmployeeCodes?: string[];
  errors?: unknown;
  requestId?: string;
  timestamp?: string;
}

export interface Paginated<T> {
  total: number;
  page: number;
  pageSize: number;
  items: T[];
}

export interface Listed<T> {
  total: number;
  items: T[];
}

export interface DataScope {
  allEmployees: boolean;
  departmentCodes: string[];
  regionCodes?: string[];
  employeeIds: string[];
}

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  fullName: string;
  roles: string[];
  extraPermissions: string[];
  permissions: string[];
  dataScope: DataScope;
  status: string;
  mustChangePassword: boolean;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  session?: {
    sessionId: string;
    mfaCompleted: boolean;
    stepUpAt: string | null;
  };
}

export interface MfaRequiredResult {
  status: 'MFA_REQUIRED';
  mfaToken: string;
  expiresIn: number;
}

export interface AuthenticatedResult {
  status: 'AUTHENTICATED';
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  mustChangePassword: boolean;
}

export type LoginResult = MfaRequiredResult | AuthenticatedResult;

export interface ImportTotals {
  totalRows: number;
  validRows: number;
  errorRows: number;
  warningRows: number;
  totalAmount: string | null;
}

export interface ImportSessionFinding {
  code: string;
  severity: 'ERROR' | 'WARNING';
  message: string;
  affectedCount: number;
  sampleEmployeeCodes: string[];
  rosterCount: number | null;
  coveredCount: number | null;
}

export interface ImportSessionListItem {
  id: string;
  code: string;
  dataType: DataType;
  period: string;
  status: WorkflowStatus;
  templateVersion: string;
  totals: ImportTotals;
  uploadedAt: string | null;
  submittedAt: string | null;
}

export interface ImportSessionDetail extends ImportSessionListItem {
  sessionFindings: ImportSessionFinding[];
  validatedAt: string | null;
}

export interface ImportRowError {
  rowNumber: number;
  columnName: string;
  code: string;
  severity: 'ERROR' | 'WARNING';
  message: string;
  valueMasked: string | null;
  employeeCode: string | null;
}

export interface ImportErrorCounts {
  all: number;
  error: number;
  warning: number;
}

export interface ImportErrorsPage extends Paginated<ImportRowError> {
  counts: ImportErrorCounts;
}

export type DataType = 'ATTENDANCE' | 'PENALTY' | 'PAYROLL';

export type WorkflowStatus =
  | 'DRAFT'
  | 'UPLOADED'
  | 'VALIDATED'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'PUBLISHED'
  | 'LOCKED'
  | 'REJECTED'
  | 'SUPERSEDED';

export type PeriodStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'PUBLISHED'
  | 'LOCKED'
  | 'CANCELLED';

export type EmployeeRosterDriftKind =
  | 'CODE_MISMATCH'
  | 'ACTIVE_NOT_ON_EMPLOYEE_LIST'
  | 'ACTIVE_ON_LEAVERS'
  | 'ACTIVE_MISSING_BOTH'
  | 'ACTIVE_ON_BOTH_LISTS'
  | 'TERMINATED_ON_EMPLOYEE_LIST'
  | 'LEAVERS_IDENTITY_MISMATCH';

export interface EmployeeRosterDriftItem {
  kind: EmployeeRosterDriftKind;
  employeeId: string;
  cmsCode: string;
  fullName: string;
  departmentCode: string;
  employmentStatus: string;
  previousCode: string | null;
  nextCode: string | null;
  previousSessionCode: string | null;
  previousSessionAt: string | null;
  laterSessionCode: string | null;
  laterSessionAt: string | null;
  latestSessionCode: string | null;
  latestSessionAt: string | null;
  unionId: string | null;
  recordId: string | null;
  onEmployeeList: boolean;
  onLeavers: boolean;
  larkName: string | null;
  larkDepartment: string | null;
  reason: string;
}

export interface EmployeeRosterDriftReport {
  fetchedAt: string;
  employeeListCount: number;
  leaversListCount: number;
  cmsCount: number;
  items: EmployeeRosterDriftItem[];
  counts: Record<EmployeeRosterDriftKind, number>;
}

export interface SalaryMatchItem {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  departmentCode: string;
  position: string | null;
  salaryCurrency: string | null;
  current: {
    baseSalary: string | null;
    probationSalary: string | null;
    confirmedSalary: string | null;
    raiseMax: string | null;
  };
  form: {
    baseSalary: string | null;
    probationSalary: string | null;
    confirmedSalary: string | null;
    raiseMax: string | null;
    salaryCurrency: string | null;
  };
  positionAdjust: {
    fromPosition: string | null;
    toPosition: string | null;
    effectiveOn: string | null;
    baseSalaryBefore: string | null;
    baseSalaryAfter: string | null;
    confirmedSalaryBefore: string | null;
    confirmedSalaryAfter: string | null;
    larkBaseRecordId: string | null;
    larkRecordUrl: string | null;
  } | null;
  salaryFormRecordId: string | null;
  salaryFormUrl: string | null;
  reason: string | null;
  detectedAt: string | null;
}

export interface SalaryMatchList {
  total: number;
  items: SalaryMatchItem[];
}

export type SalaryRangeWarningKind = 'ABOVE_RAISE_MAX' | 'BELOW_PROBATION_AND_CONFIRMED';

export interface SalaryWarningItem {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  departmentCode: string;
  position: string | null;
  salaryCurrency: string | null;
  baseSalary: string | null;
  probationSalary: string | null;
  confirmedSalary: string | null;
  raiseMax: string | null;
  kinds: SalaryRangeWarningKind[];
}

export interface SalaryWarningList {
  total: number;
  aboveRaiseMax: number;
  belowProbationAndConfirmed: number;
  items: SalaryWarningItem[];
}

export interface Employee {
  id: string;
  employeeCode: string;
  fullName: string;
  workEmail: string | null;
  departmentCode: string;
  regionCode?: string | null;
  workMode?: EmployeeWorkMode | null;
  position: string | null;
  employmentStatus: string;
  payrollProcess?: 'LARK' | 'INTERNAL';
  payrollPolicyCode?: string | null;
  payrollPolicyLocked?: boolean;
  hiredAt: string;
  terminatedAt: string | null;
  baseSalary?: string | null;
  probationSalary?: string | null;
  confirmedSalary?: string | null;
  raiseMax?: string | null;
  salaryCurrency?: string | null;
  pendingSalarySync?: {
    baseSalary: string | null;
    probationSalary: string | null;
    confirmedSalary: string | null;
    raiseMax: string | null;
    salaryCurrency?: string | null;
    detectedAt: string | null;
    larkBaseRecordId?: string | null;
    reason?: string | null;
  } | null;
  positionAdjustLock?: {
    fromPosition: string | null;
    toPosition: string | null;
    effectiveOn: string | null;
    larkBaseRecordId: string | null;
    baseSalaryBefore: string | null;
    baseSalaryAfter: string | null;
    confirmedSalaryBefore: string | null;
    confirmedSalaryAfter: string | null;
  } | null;
  payTagAssignments?: Array<YearEndSnapshot & {
    tagId: string;
    anchorOn: string;
    /** Ngày xuống chức, chỉ dùng cho thẻ cơm. */
    endedOn?: string | null;
    rateKey?: string | null;
    assignedAt: string;
  }>;
  larkSyncStatus: string | null;
  wallet: {
    addressMasked: string | null;
    platform: string | null;
    network: string | null;
    ownerNameMasked: string | null;
    effectiveAt: string | null;
    source: string | null;
    hasImage: boolean;
  };
  portalAccount?: EmployeePortalAccount | null;
}

export type PayTagKind = 'TEMPORARY' | 'PERMANENT';
export type PayTagCadence = 'MONTHLY' | 'EVERY_6_MONTHS' | 'INSTALLMENTS' | 'ONCE';
export type PayTagSettlement = 'STANDARD' | 'MEAL' | import('@/lib/year-end-pay').YearEndSettlement;
export interface YearEndSnapshot {
  yearEndBasis?: string;
  yearEndHireOn?: string;
  yearEndAmount?: string;
}
export type PayTagAnchorType = 'HIRE' | 'PROMOTION' | 'RELOCATION' | 'EFFECTIVE' | 'START';

export type PayTagPerson = Pick<Employee, 'id' | 'employeeCode' | 'fullName' | 'hiredAt'> & {
  cutoffDay?: number;
  payTagAssignments: Array<Omit<NonNullable<Employee['payTagAssignments']>[number], 'assignedAt'>>;
};

export type PayTagGroup = { departmentCode: string; workMode: EmployeeWorkMode };

export interface PayTagInstallment {
  monthsAfterAnchor: number;
  amount: string;
}

export interface PayTag {
  id: string;
  code: string;
  name: string;
  description: string;
  anchorType?: PayTagAnchorType | null;
  group?: string | null;
  rates?: Array<{ key: string; label: string; amount: string }>;
  amount: string | null;
  currency: string;
  kind: PayTagKind;
  cadence: PayTagCadence;
  applyCutoff?: boolean;
  startAfterMonths?: number;
  halfIfAfterCutoff?: boolean;
  settlement?: PayTagSettlement;
  installments?: PayTagInstallment[];
  enabled: boolean;
}

export type PayTagBulkStatus =
  | 'ASSIGNED'
  | 'ALREADY_ASSIGNED'
  | 'NOT_FOUND'
  | 'TERMINATED'
  | 'DUPLICATE_IN_LIST'
  | 'MISSING_ANCHOR'
  | 'INVALID_YEAR_END'
  | 'INVALID_ANCHOR';

export interface PayTagBulkResult {
  dryRun: boolean;
  total: number;
  counts: Record<PayTagBulkStatus, number>;
  rows: Array<{ employeeCode: string; anchorOn: string | null; status: PayTagBulkStatus; yearEndAmount?: string }>;
}

export interface EmployeePortalAccount {
  id: string;
  username: string;
  email: string | null;
  status: string;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  passwordChangedAt: string | null;
}

export interface AttendanceRecord {
  id: string;
  source: 'staging' | 'published';
  employeeId: string | null;
  employeeCode?: string;
  employeeName?: string | null;
  period: string;
  importSessionId: string | null;
  status?: WorkflowStatus;
  version: number;
  changeReason?: string | null;
  periodWorkingDays: string | null;
  actualWorkedDays: string | null;
  overtimeDays: string | null;
  overtimeHours: string | null;
  specialLeaveDays: string | null;
  unpaidLeaveDays: string | null;
  employedDays: string | null;
  penaltyAmount?: string | null;
  note: string | null;
  isCurrent?: boolean;
  isLocked?: boolean;
  publishedAt?: string | null;
  summary?: {
    periodWorkingDays: string | null;
    actualWorkedDays: string | null;
    overtimeDays: string | null;
    overtimeHours: string | null;
    specialLeaveDays: string | null;
    unpaidLeaveDays: string | null;
  };
}

export interface PenaltyRecord {
  id: string;
  source: 'staging' | 'published';
  employeeId: string | null;
  employeeCode?: string;
  employeeName?: string | null;
  period: string;
  importSessionId: string | null;
  status?: WorkflowStatus;
  version: number;
  amount: string | null;
  currency: string | null;
  penaltyReason: string | null;
  penaltyStatus: string | null;
  items?: PortalPreviewPenaltyItem[];
  note: string | null;
  totalAmount?: string | null;
  isCurrent?: boolean;
  isLocked?: boolean;
  publishedAt?: string | null;
}

export interface PayrollComponent {
  code: string;
  kind: string;
  label?: string;
  amount?: string | number;
}

export interface PayrollRecord {
  id: string;
  source: 'staging' | 'published';
  employeeId: string | null;
  employeeCode?: string;
  employeeName?: string | null;
  period: string;
  importSessionId: string | null;
  status?: WorkflowStatus;
  version: number;
  baseSalary: string | null;
  totalBaseSalary: string | null;
  periodSalary: string | null;
  payableDays: string | null;
  overtimeHours: string | null;
  grossAmount: string | null;
  totalDeduction: string | null;
  netAmount: string | null;
  usdtAmount: string | null;
  components?: PayrollComponent[];
  formulaVersion: string | null;
  note: string | null;
  isCurrent?: boolean;
  isLocked?: boolean;
  publishedAt?: string | null;
}

export interface PendingApproval {
  sessionId: string;
  code: string;
  dataType: DataType;
  period: string;
  totals: {
    totalRows: number;
    validRows: number;
    warningRows: number;
    totalAmount: string | null;
  };
  submittedAt: string | null;
  submittedBy: string | null;
}

export interface DataPeriod {
  id: string;
  dataType: DataType;
  period: string;
  status: PeriodStatus;
  currentVersion: number;
  recordCount: number;
  publishedAt: string | null;
  lockedAt: string | null;
  isLocked?: boolean;
}

export interface ComplaintMessage {
  id: string;
  authorType: string;
  authorId: string;
  content: string;
  internalOnly: boolean;
  createdAt: string | null;
}

export interface ComplaintCorrection {
  cannotPatchPublished: boolean;
  instruction: string;
  listPath: string;
  patchPath: string;
  patchPermission: string;
  query: {
    period: string;
    employeeId: string;
    source: 'staging' | 'published';
  };
}

export interface Complaint {
  id: string;
  code: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string | null;
  departmentCode: string | null;
  subjectType: DataType;
  period: string;
  dataVersion: number;
  subjectId: string | null;
  reason: string;
  attachments: Array<{
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    malwareScanned: boolean;
  }>;
  status: string;
  assigneeId: string | null;
  assigneeName?: string | null;
  assigneeUsername?: string | null;
  assignedAt: string | null;
  messages: ComplaintMessage[];
  resolution: string | null;
  resolvedBy: string | null;
  resolvedByName?: string | null;
  resolvedAt: string | null;
  adjustmentImportSessionId: string | null;
  periodLocked?: boolean;
  currentPublishedVersion?: number | null;
  correction?: ComplaintCorrection | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AdminUser {
  id: string;
  username: string;
  email: string;
  fullName: string;
  roles: string[];
  extraPermissions: string[];
  dataScope: DataScope;
  status: string;
  mustChangePassword: boolean;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface EmployeeFileImportResult {
  sheetName: string;
  created: number;
  updated: number;
  unchanged: number;
  portalAccountsCreated?: number;
  assignedRegion?: string | null;
  errors: { rowNumber: number; employeeCode: string | null; message: string }[];
}

export interface EmployeeWalletImportResult {
  sheetName: string;
  applied: number;
  unchanged: number;
  skipped: number;
  summary: {
    alreadyHasWallet: number;
    sameWallet: number;
    duplicateInFile: number;
    walletOwnedByOther: number;
    employeeNotFound: number;
    imageFailed: number;
    sharedAccepted: number;
    other: number;
  };
  errors: {
    rowNumber: number;
    employeeCode: string | null;
    addressMasked: string | null;
    code: string;
    message: string;
  }[];
}

export interface WalletChangeRequest {
  id: string;
  code: string;
  employeeId: string;
  employeeCode: string;
  platform: string;
  network: string;
  addressMasked: string;
  ownerNameMasked: string;
  previousAddressMasked: string | null;
  reason: string;
  status: string;
  requiresException: boolean;
  exceptionReason: string | null;
  hrVerifiedBy: string | null;
  hrVerifiedAt: string | null;
  hrNote: string | null;
  employeeConsentedAt: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  hasImage: boolean;
  effectiveAt: string | null;
  appliedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface WalletLockWindow {
  id: string;
  period: string;
  lockFrom: string;
  lockUntil: string;
  isActive: boolean;
  requiredApproverPermission: string;
  requiredApproverCount: number;
  note: string | null;
}

export interface VaultApproval {
  approverId: string;
  approvedAt: string;
  mfaVerified: boolean;
}

export interface VaultRecoveryRequest {
  id: string;
  code: string;
  employeeId: string;
  employeeCode: string | null;
  reason: string;
  scopes: string[];
  requestedBy: string;
  requestedAt: string;
  expiresAt: string;
  status: string;
  requiredApprovals: number;
  approvals: VaultApproval[];
  rejectionReason: string | null;
  executedAt: string | null;
  dekRewrapped: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface ControlledDecryptRequest {
  id: string;
  code: string;
  purpose: string;
  justification: string;
  employeeIds: string[];
  fieldScopes: string[];
  requestedBy: string;
  requestedAt: string;
  expiresAt: string;
  status: string;
  requiredApprovals: number;
  approvals: VaultApproval[];
  rejectionReason: string | null;
  executedAt: string | null;
  decryptedRecordCount: number | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export type PeriodOverviewView = 'all' | 'missing' | 'unconfirmed';
export type PeriodOverviewSource = 'staging' | 'published';
export type HrDataType = 'ATTENDANCE' | 'PENALTY' | 'PAYROLL';

export interface PeriodEmployeeTypeStatus {
  staging: boolean;
  published: boolean;
  confirmed: boolean;
  confirmedAt: string | null;
}

export interface PeriodCoverageSummary {
  dataType: HrDataType;
  periodStatus: string | null;
  currentVersion: number | null;
  rosterCount: number;
  stagingPresent: number;
  stagingMissing: number;
  publishedPresent: number;
  publishedMissing: number;
  confirmed: number;
  unconfirmed: number;
}

export interface PeriodOverviewEmployee {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  departmentCode: string;
  employmentStatus: string;
  attendance: PeriodEmployeeTypeStatus;
  penalty: PeriodEmployeeTypeStatus;
  payroll: PeriodEmployeeTypeStatus;
  missingTypes: HrDataType[];
  unconfirmedTypes: HrDataType[];
}

export interface PeriodOverview {
  period: string;
  view: PeriodOverviewView;
  source: PeriodOverviewSource;
  rosterCount: number;
  summaries: PeriodCoverageSummary[];
  page: number;
  pageSize: number;
  total: number;
  items: PeriodOverviewEmployee[];
}

export type LarkDataSourceKind = 'BASE' | 'SHEET';
export type LarkDataSourcePurpose =
  | 'ATTENDANCE'
  | 'PAYROLL'
  | 'PENALTY'
  | 'EMPLOYEE'
  | 'POSITION'
  | 'GENERIC';

export type LarkCredentialSource = 'database' | 'env' | 'none';

export interface LarkBotStatus {
  enabled: boolean;
  configured: boolean;
  baseUrl: string;
  source?: LarkCredentialSource;
  appId?: string | null;
}

export interface LarkAppSettings {
  enabled: boolean;
  baseUrl: string;
  appId: string | null;
  appSecretConfigured: boolean;
  source: LarkCredentialSource;
  /** Gia tri hieu luc (phut). 0 = tat cron. */
  employeeSyncIntervalMinutes: number;
  payItemSyncIntervalMinutes: number;
  employeeSyncIntervalSource: 'database' | 'env';
  payItemSyncIntervalSource: 'database' | 'env';
  updatedAt: string | null;
}

export interface LarkAppSettingsUpdate {
  enabled: boolean;
  baseUrl?: string;
  appId?: string;
  appSecret?: string;
  employeeSyncIntervalMinutes?: number;
  payItemSyncIntervalMinutes?: number;
}

export interface LarkAppSettingsTestResult {
  ok: boolean;
  message: string;
  source: LarkCredentialSource;
}

export interface LarkDataSource {
  id: string;
  code: string;
  name: string;
  kind: LarkDataSourceKind;
  purpose: LarkDataSourcePurpose;
  enabled: boolean;
  sourceUrl: string | null;
  appToken: string | null;
  tableId: string | null;
  viewId: string | null;
  spreadsheetToken: string | null;
  sheetId: string | null;
  range: string | null;
  fieldMap: Record<string, string> | null;
  defaultPayItemTypeCode: string | null;
  /** EMPLOYEE: tự cập nhật TERMINATED khi Base báo đã nghỉ và CMS đã có hồ sơ. */
  syncApplyTerminated: boolean;
  /** null = lịch chung. 0 = không tự đồng bộ nguồn này. */
  syncIntervalMinutes: number | null;
  lastAutoSyncAt: string | null;
  lastTestedAt: string | null;
  lastTestOk: boolean;
  lastTestMessage: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface LarkDataSourceList {
  bot: LarkBotStatus;
  items: LarkDataSource[];
}

export interface LarkInspectResult {
  kind: LarkDataSourceKind;
  appToken: string | null;
  spreadsheetToken: string | null;
  tables: Array<{ id: string; name: string }>;
  sheets: Array<{ id: string; title: string; index: number }>;
  fields: Array<{ id: string; name: string; type: string }>;
  suggestedFieldMap?: Record<string, string>;
}

export interface LarkPreviewResult {
  kind: LarkDataSourceKind;
  columns: string[];
  rows: Array<Record<string, string>>;
  truncated: boolean;
  title: string | null;
}

export type PayrollProcess = 'LARK' | 'INTERNAL';
export type EmployeeWorkMode = 'ONLINE' | 'OFFLINE';
export type PayrollPolicyBindingWorkMode = 'ONLINE' | 'OFFLINE' | 'ANY';
export type PayItemSource = 'MANUAL' | 'FILE_IMPORT' | 'LARK_BASE';
export type PayItemStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'INCLUDED';

export interface PayItem {
  id: string;
  code: string;
  employeeId: string;
  employeeCode: string;
  occurredOn: string;
  period: string;
  payItemTypeCode: string;
  hours: string | null;
  amount: string | null;
  currency: string;
  reason: string | null;
  source: PayItemSource;
  status: PayItemStatus;
  duplicateOfId: string | null;
  larkDataSourceId: string | null;
  larkDataSourceName: string | null;
  larkBaseRecordId: string | null;
  larkApprovalInstanceId: string | null;
  larkRecordUrl: string | null;
  employeeFullName: string | null;
  createdBy: string;
  decidedBy: string | null;
  decidedAt: string | null;
}

export interface LarkSyncedForm extends PayItem {
  kind?: 'PAY_ITEM' | 'POSITION';
}

export interface LarkSyncedFormSource {
  id: string;
  name: string;
  purpose: string;
  defaultPayItemTypeCode: string | null;
}

export interface LarkSyncedFormList extends Paginated<LarkSyncedForm> {
  sources: LarkSyncedFormSource[];
}

export type PayrollComponentKind = 'EARNING' | 'DEDUCTION';
export type PayrollComponentCode =
  | 'BASE_SALARY'
  | 'ALLOWANCE'
  | 'BONUS'
  | 'OVERTIME'
  | 'PENALTY'
  | 'TAX'
  | 'INSURANCE'
  | 'ADVANCE'
  | 'ADJUSTMENT'
  | 'OTHER';
export type PayItemUnit = 'HOURS' | 'AMOUNT' | 'BOTH';
/** POLICY = CMS policy calc; MANUAL = CMS/Excel entry; LARK = requires Base form sync. */
export type PayItemIntake = 'POLICY' | 'MANUAL' | 'LARK';

export interface PayItemType {
  id: string;
  code: string;
  kind: PayrollComponentKind;
  label: string;
  enabled: boolean;
  mapsToPayrollComponent: PayrollComponentCode;
  unit: PayItemUnit;
  intake: PayItemIntake;
  /** Preset amount when Lark Base has no money column; only applied on approved Lark sync. */
  defaultAmount: string | null;
}

export type PayrollPolicyItemGroup = 'SALARY' | 'BENEFIT' | 'RELOCATION' | 'DEDUCTION';
export type PayrollPolicyRuleKind = 'NONE' | 'CUTOFF' | 'CAP' | 'FACT' | 'FX';
export type PayrollPolicyAnchor =
  | 'HIRED_AT'
  | 'DEMOTION_OR_HIRED'
  | 'RELOCATED_AT'
  | 'CONFIRMATION'
  | 'PROBATION_SALARY'
  | 'PROMOTION'
  | 'DEMOTION'
  | 'FORM'
  | 'BIRTHDAY'
  | 'JOB'
  | 'CALENDAR';
export type PayrollPolicyCutoffMode =
  | 'NONE'
  | 'DELAY_NEXT_MONTH'
  | 'PRORATE_100_50'
  | 'SAME_MONTH'
  | 'FROM_EVENT_DAY'
  | 'SKIP_FIRST_MONTH';
export type PayrollPolicyFormulaKind =
  | 'FLAT'
  | 'PER_MONTH'
  | 'DAYS_IN_MONTH'
  | 'PER_DAY_DIVISOR'
  | 'PERCENT_BASE';
export type PayrollPolicyResolveSource =
  | 'EMPLOYEE_OVERRIDE'
  | 'DEPARTMENT_PROCESS'
  | 'DEPARTMENT'
  | 'NONE';

export interface PayrollPolicyDepartmentBinding {
  departmentCode: string;
  workMode: PayrollPolicyBindingWorkMode;
}

export interface PayrollPolicyDepartmentStats {
  departmentCode: string;
  employeeCount: number;
  byWorkMode: { ONLINE: number; OFFLINE: number; UNKNOWN: number };
  assignedPolicies: Array<{
    policyCode: string;
    policyName: string;
    enabled: boolean;
    workMode: PayrollPolicyBindingWorkMode;
  }>;
}

export interface PayrollPolicyRateRow {
  key: string;
  label: string | null;
  amount: string;
  currency: string | null;
}

export interface PayrollPolicyItem {
  payItemTypeCode: string;
  group: PayrollPolicyItemGroup;
  enabled: boolean;
  ruleKind: PayrollPolicyRuleKind;
  capAmount: string | null;
  capCurrency: string | null;
  factKey: string | null;
  anchorKey: PayrollPolicyAnchor | null;
  cutoffMode: PayrollPolicyCutoffMode;
  milestoneMonths: number | null;
  milestoneDays: number | null;
  eligibilityKey: string | null;
  rateAmount: string | null;
  rateCurrency: string | null;
  formulaKind?: PayrollPolicyFormulaKind;
  rateDivisorDays?: number | null;
  rateTable?: PayrollPolicyRateRow[];
  note: string | null;
}

export interface PayrollPolicy {
  id: string;
  code: string;
  name: string;
  enabled: boolean;
  cutoffDay: number;
  workHoursPerDay: number;
  overtimeBreakHours?: number;
  fx: { source: string; payoutDay: number };
  departmentCodes: string[];
  departmentBindings: PayrollPolicyDepartmentBinding[];
  items: PayrollPolicyItem[];
}

export interface PayrollPolicyResolve {
  source: PayrollPolicyResolveSource;
  departmentCode: string | null;
  workMode?: EmployeeWorkMode | null;
  payrollPolicyCode: string | null;
  payrollPolicyLocked: boolean;
  policy: PayrollPolicy | null;
}

export interface PayItemReconcile {
  period: string;
  bySource: Record<
    string,
    {
      count: number;
      amount: string;
      hours?: string;
      profileAmount?: string;
      unconverted?: Record<string, string>;
    }
  >;
  employees: Array<{
    employeeId: string;
    employeeCode: string;
    payrollProcess: PayrollProcess;
    overtimeHours: string | null;
    overtimeAmount: string | null;
    penaltyAmount: string | null;
    duplicateCount: number;
    sources: PayItemSource[];
    components: Array<{ code: string; kind: string; label: string; amount: string | null }>;
  }>;
  duplicates: PayItem[];
  missingItems: {
    count: number;
    sample: Array<{ employeeId: string; employeeCode: string; payrollProcess: PayrollProcess }>;
  };
}

export interface PayItemImportResult {
  sheetName: string;
  created: number;
  errors: Array<{ rowNumber: number; message: string }>;
}

export type PayItemLarkSyncRunStatus = 'RUNNING' | 'SUCCESS' | 'PARTIAL' | 'FAILED';
export type PayItemLarkSyncRowOutcome =
  | 'created'
  | 'updated'
  | 'unchanged'
  | 'skipped'
  | 'error';

export interface LarkPayItemSyncResult {
  runId?: string;
  code?: string;
  status?: PayItemLarkSyncRunStatus;
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
  errors: string[];
  employeeSync?: {
    ran: boolean;
    reason?: string | null;
    created: number;
    updated: number;
    terminated?: number;
    unchanged: number;
    skipped: number;
    portalAccountsCreated: number;
    errors: string[];
    sessionId?: string | null;
  };
}

export interface PayItemLarkSyncRun {
  id: string;
  code: string;
  triggeredBy: string;
  sourceIds: string[];
  sourceCodes: string[];
  startedAt: string;
  finishedAt: string | null;
  status: PayItemLarkSyncRunStatus;
  counters: {
    created: number;
    updated: number;
    unchanged: number;
    skipped: number;
    errors: number;
  };
  requestId: string | null;
}

export interface PayItemLarkSyncRow {
  id: string;
  runId: string;
  larkDataSourceId: string;
  sourceCode: string;
  outcome: PayItemLarkSyncRowOutcome;
  employeeCode: string | null;
  employeeId: string | null;
  payItemTypeCode: string | null;
  payItemId: string | null;
  larkBaseRecordId: string | null;
  larkApprovalInstanceId: string | null;
  amount: string | null;
  hours: string | null;
  occurredOn: string | null;
  message: string | null;
  createdAt: string | null;
}

export interface PayItemLarkSyncRunDetail {
  run: PayItemLarkSyncRun;
  rows: {
    total: number;
    page: number;
    pageSize: number;
    items: PayItemLarkSyncRow[];
  };
}

export interface LarkDataSourceUpsert {
  code?: string;
  name: string;
  kind: LarkDataSourceKind;
  purpose?: LarkDataSourcePurpose;
  enabled?: boolean;
  sourceUrl?: string;
  appToken?: string;
  tableId?: string;
  viewId?: string;
  spreadsheetToken?: string;
  sheetId?: string;
  range?: string;
  fieldMap?: Record<string, string>;
  defaultPayItemTypeCode?: string | null;
  syncApplyTerminated?: boolean;
  /** null = lịch chung. 0 = không tự đồng bộ nguồn này. */
  syncIntervalMinutes?: number | null;
}

export interface EmployeeFieldChange {
  field: string;
  before: string | null;
  after: string | null;
}

export interface EmployeeChangeLogItem {
  id: string;
  occurredAt: string;
  actor: string | null;
  actorUserId: string | null;
  action: string;
  source: 'cms' | 'lark_sync' | 'lark_salary' | 'lark_position';
  reason: string | null;
  result: string;
  changes: EmployeeFieldChange[];
}

export interface AuditEvent {
  eventId: string;
  sequence: number;
  occurredAt: string;
  actorUserId: string | null;
  actorRole: string | null;
  actorLabel: string | null;
  actor: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  resourceLabel?: string | null;
  employeeId: string | null;
  employeeCode: string | null;
  employeeName: string | null;
  reason: string | null;
  result: string;
  ip: string | null;
  requestId: string | null;
  detail: Record<string, unknown> | null;
  payload: Record<string, unknown>;
}

export interface Holiday {
  id: string;
  date: string;
  name: string;
  overtimeMultiplier: number;
  enabled: boolean;
  note: string | null;
}

export interface LeaveTypeRule {
  id: string;
  keyword: string;
  label: string;
  deductionPercent: number;
  enabled: boolean;
  note: string | null;
}

export type PortalPreviewSource = 'PUBLISHED' | 'STAGING' | 'LIVE';

export interface PortalPreviewAttendance {
  period: string;
  version: number;
  summary: {
    periodWorkingDays: string | null;
    actualWorkedDays: string | null;
    overtimeDays: string | null;
    overtimeHours: string | null;
    specialLeaveDays: string | null;
    unpaidLeaveDays: string | null;
  };
  note: string | null;
  publishedAt: string;
  confirmed: boolean;
  confirmedAt: string | null;
}

export interface PortalPreviewPenaltyItem {
  reason: string;
  amount: string | null;
  occurredOn: string | null;
  penaltyStatus: string;
}

export interface PortalPreviewPenalty {
  period: string;
  version: number;
  totalAmount: string | null;
  currency: string;
  reason: string | null;
  items: PortalPreviewPenaltyItem[];
  publishedAt: string;
  confirmed: boolean;
  confirmedAt: string | null;
}

export interface PortalPreviewPayrollComponent {
  code: string;
  kind: string;
  label: string;
  amount: string | null;
}

export interface PortalPreviewPayroll {
  period: string;
  version: number;
  baseSalary: string | null;
  totalBaseSalary: string | null;
  periodSalary: string | null;
  periodWorkingDays: string | null;
  actualWorkedDays: string | null;
  overtimeDays: string | null;
  overtimeHours: string | null;
  netAmount: string | null;
  usdtAmount: string | null;
  currency: string;
  grossAmount: string | null;
  totalDeduction: string | null;
  components: PortalPreviewPayrollComponent[];
  note: string | null;
  publishedAt: string;
  confirmed: boolean;
  confirmedAt: string | null;
}

export interface PortalPreview {
  period: string;
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    departmentCode: string;
  };
  sources: {
    attendance: PortalPreviewSource;
    penalties: PortalPreviewSource;
    payroll: PortalPreviewSource;
  };
  skipReason: string | null;
  attendance: PortalPreviewAttendance;
  penalties: PortalPreviewPenalty | null;
  payroll: PortalPreviewPayroll | null;
}
