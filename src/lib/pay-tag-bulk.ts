export interface BulkListRow {
  employeeCode: string;
  anchorOn?: string;
}

export interface BulkListIssue {
  line: number;
  text: string;
  reason: 'code' | 'date';
}

const HEADER_CODES = new Set([
  'employeecode',
  'employee code',
  'code',
  'mã nhân viên',
  'ma nhan vien',
  'mã nv',
  'ma nv',
  '工号',
  '卡号',
]);

const CODE_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

export function isRealIsoDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function unquote(cell: string) {
  return cell.trim().replace(/^["']+|["']+$/g, '').trim();
}

/**
 * Moi dong mot nhan vien: `MA` hoac `MA,YYYY-MM-DD` (phay, cham phay hoac tab).
 * Chi nhan ngay ISO de khong nham thang/ngay giua kieu My va kieu Viet.
 */
export function parseBulkList(text: string): { rows: BulkListRow[]; issues: BulkListIssue[] } {
  const rows: BulkListRow[] = [];
  const issues: BulkListIssue[] = [];
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  let seenContent = false;

  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;

    const cells = line.split(/[,;\t]/).map(unquote);
    const code = cells[0] ?? '';
    const anchor = cells[1] ?? '';

    if (!seenContent) {
      seenContent = true;
      if (HEADER_CODES.has(code.toLowerCase())) return;
    }

    if (!CODE_PATTERN.test(code)) {
      issues.push({ line: index + 1, text: line, reason: 'code' });
      return;
    }
    if (anchor && !isRealIsoDay(anchor)) {
      issues.push({ line: index + 1, text: line, reason: 'date' });
      return;
    }
    rows.push(anchor ? { employeeCode: code, anchorOn: anchor } : { employeeCode: code });
  });

  return { rows, issues };
}
