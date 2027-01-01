import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from '@/components/layout/app-layout';
import { AuthGuard, CmsPageGuard, GuestGuard } from '@/components/auth/auth-guard';
import { LoginPage } from '@/pages/auth/login-page';
import { ChangePasswordPage } from '@/pages/auth/change-password-page';
import { DashboardPage } from '@/pages/dashboard/dashboard-page';
import { EmployeeCreatePage } from '@/pages/employees/employee-create-page';
import { EmployeesListPage } from '@/pages/employees/employees-list-page';
import { EmployeeRegionsPage } from '@/pages/employees/employee-regions-page';
import { EmployeeImportPage } from '@/pages/employees/employee-import-page';
import { EmployeeWalletImportPage } from '@/pages/employees/employee-wallet-import-page';
import { EmployeeDetailPage } from '@/pages/employees/employee-detail-page';
import { LarkDataSourcesPage } from '@/pages/lark/lark-data-sources-page';
import { LarkSyncedFormsPage } from '@/pages/lark/lark-synced-forms-page';
import { SalaryMatchesPage } from '@/pages/employees/salary-matches-page';
import { SalaryWarningsPage } from '@/pages/employees/salary-warnings-page';
import { ImportCreatePage, ImportDetailPage, ImportsListPage } from '@/pages/imports/imports-pages';
import { AttendanceListPage, PayrollListPage, PenaltiesListPage } from '@/pages/hr/hr-records-pages';
import { ApprovalsListPage, PublishingPage } from '@/pages/workflow/workflow-pages';
import { ComplaintDetailPage, ComplaintsListPage } from '@/pages/complaints/complaints-pages';
import { UserCreatePage, UserDetailPage, UsersListPage } from '@/pages/users/users-pages';
import { WalletRequestDetailPage, WalletRequestsPage } from '@/pages/wallet/wallet-pages';
import { VaultDecryptDetailPage, VaultPage, VaultRecoveryDetailPage } from '@/pages/vault/vault-pages';
import { AuditListPage } from '@/pages/audit/audit-list-page';
import { PeriodOverviewPage } from '@/pages/reports/period-overview-page';
import { PayItemTypesPage } from '@/pages/pay-items/pay-item-types-page';
import { PayrollPoliciesPage } from '@/pages/payroll-policies/payroll-policies-page';
import { DepartmentTagsPage } from '@/pages/pay-tags/department-tags-page';
import { PayTagsPage } from '@/pages/pay-tags/pay-tags-page';
import { HolidaysPage } from '@/pages/holidays/holidays-page';
import { LeaveTypesPage } from '@/pages/leave-types/leave-types-page';
import { PayItemsPage } from '@/pages/pay-items/pay-items-page';
import { PortalPreviewPage } from '@/pages/payroll/portal-preview-page';

export function AppRoutes() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<GuestGuard />}>
          <Route path="/login" element={<LoginPage />} />
        </Route>

        <Route element={<AuthGuard />}>
          <Route element={<AppLayout />}>
            <Route path="account/password" element={<ChangePasswordPage />} />
            <Route path="account" element={<ChangePasswordPage />} />
            <Route element={<CmsPageGuard />}>
              <Route index element={<DashboardPage />} />
              <Route path="employees" element={<EmployeesListPage />} />
              <Route path="employees/create" element={<EmployeeCreatePage />} />
              <Route path="regions" element={<EmployeeRegionsPage />} />
              <Route path="employees/import" element={<EmployeeImportPage />} />
              <Route path="employees/wallets/import" element={<EmployeeWalletImportPage />} />
              <Route path="employees/:id" element={<EmployeeDetailPage />} />
              <Route path="lark-sources" element={<LarkDataSourcesPage />} />
              <Route path="lark-forms" element={<LarkSyncedFormsPage />} />
              <Route path="salary-matches" element={<SalaryMatchesPage />} />
              <Route path="salary-warnings" element={<SalaryWarningsPage />} />
              <Route path="imports" element={<ImportsListPage />} />
              <Route path="imports/create" element={<ImportCreatePage />} />
              <Route path="imports/:id" element={<ImportDetailPage />} />
              <Route path="attendance" element={<AttendanceListPage />} />
              <Route path="penalties" element={<PenaltiesListPage />} />
              <Route path="payroll" element={<PayrollListPage />} />
              <Route path="portal-preview" element={<PortalPreviewPage />} />
              <Route path="pay-tags" element={<PayTagsPage />} />
              <Route path="department-tags" element={<DepartmentTagsPage />} />
              <Route path="payroll-policies" element={<PayrollPoliciesPage />} />
              <Route path="holidays" element={<HolidaysPage />} />
              <Route path="leave-types" element={<LeaveTypesPage />} />
              <Route path="pay-items/types" element={<PayItemTypesPage />} />
              <Route path="pay-items" element={<PayItemsPage />} />
              <Route path="period-overview" element={<PeriodOverviewPage />} />
              <Route path="approvals" element={<ApprovalsListPage />} />
              <Route path="publishing" element={<PublishingPage />} />
              <Route path="complaints" element={<ComplaintsListPage />} />
              <Route path="complaints/:id" element={<ComplaintDetailPage />} />
              <Route path="wallet" element={<WalletRequestsPage />} />
              <Route path="wallet/:id" element={<WalletRequestDetailPage />} />
              <Route path="vault" element={<VaultPage />} />
              <Route path="vault/recovery/:id" element={<VaultRecoveryDetailPage />} />
              <Route path="vault/decrypt/:id" element={<VaultDecryptDetailPage />} />
              <Route path="users" element={<UsersListPage />} />
              <Route path="users/create" element={<UserCreatePage />} />
              <Route path="users/:id" element={<UserDetailPage />} />
              <Route path="audit" element={<AuditListPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
