const vi = {
  title: 'Tổng hợp chấm công và phạt từ đơn đã duyệt',
  hint: 'Hệ thống gom ngày công, tăng ca, nghỉ phép và từng khoản phạt của kỳ vào một phiên. Phiên này đi qua luồng duyệt và công bố như file nhập.',
  needPeriod: 'Chọn một kỳ cụ thể để tổng hợp.',
  preview: 'Xem trước',
  generate: 'Ghi chấm công và phạt',
  reason: 'Lý do ghi (ít nhất 10 ký tự)',
  summary: '{{count}}/{{total}} nhân viên. Tăng ca {{otDays}} ngày và {{otHours}} giờ. Off có lương {{paid}} ngày, nghỉ trừ lương {{unpaid}} ngày.',
  penalties: '{{items}} khoản phạt của {{people}} nhân viên, tổng {{amount}} VND.',
  skipped: 'Bỏ qua {{count}} nhân viên có khoản phạt ngoại tệ chưa quy đổi được. Nhập tỷ giá kỳ trên trang Bảng lương: {{codes}}',
  generated: 'Đã ghi phiên {{code}}.',
  openSession: 'Mở phiên để gửi duyệt',
  itemCount: '{{count}} khoản',
  details: 'Chi tiết khoản phạt',
  adjustHint: 'Nếu sửa tổng tiền, phần chênh lệch sẽ hiện thành một dòng điều chỉnh.',
};

const en: typeof vi = {
  title: 'Build attendance and penalties from approved forms',
  hint: 'Working days, overtime, leave, and each penalty of the period go into one session. It follows the same approval and publishing flow as an imported file.',
  needPeriod: 'Choose a specific period.',
  preview: 'Preview',
  generate: 'Save attendance and penalties',
  reason: 'Reason (at least 10 characters)',
  summary: '{{count}}/{{total}} employees. Overtime {{otDays}} days and {{otHours}} hours. Paid leave {{paid}} days, unpaid leave {{unpaid}} days.',
  penalties: '{{items}} penalties for {{people}} employees, total {{amount}} VND.',
  skipped: 'Skipped {{count}} employees with unconverted foreign-currency penalties. Enter the period rate on the Payroll page: {{codes}}',
  generated: 'Saved session {{code}}.',
  openSession: 'Open session to submit',
  itemCount: '{{count}} items',
  details: 'Penalty details',
  adjustHint: 'If you change the total, the difference appears as an adjustment line.',
};

const zh: typeof vi = {
  title: '根据已审批单据汇总考勤和罚款',
  hint: '系统将本期出勤、加班、请假和每笔罚款汇总为一个批次，审批和发布流程与导入文件相同。',
  needPeriod: '请选择具体期间。',
  preview: '预览',
  generate: '写入考勤和罚款',
  reason: '写入原因（至少 10 个字符）',
  summary: '{{count}}/{{total}} 名员工。加班 {{otDays}} 天、{{otHours}} 小时。带薪假 {{paid}} 天，扣薪假 {{unpaid}} 天。',
  penalties: '{{people}} 名员工共 {{items}} 笔罚款，合计 {{amount}} VND。',
  skipped: '已跳过 {{count}} 名外币罚款无法换算的员工。请在工资页面录入本期汇率：{{codes}}',
  generated: '已写入批次 {{code}}。',
  openSession: '打开批次提交审批',
  itemCount: '{{count}} 笔',
  details: '罚款明细',
  adjustHint: '修改总额后，差额将显示为一行调整。',
};

export const attendanceGenerateLocales = { vi, en, zh };
