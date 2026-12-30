import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PERMISSION } from '@/constants/api-endpoints';
import { fetchSalaryMatches } from '@/services/employee.service';
import { useAuthStore } from '@/stores/auth-store';

export function SalaryMatchBanner() {
  const { t } = useTranslation();
  const canSalary = useAuthStore((s) => s.hasPermission(PERMISSION.EMPLOYEE_SALARY_READ));
  const matches = useQuery({
    queryKey: ['salary-matches'],
    queryFn: fetchSalaryMatches,
    enabled: canSalary,
    staleTime: 30_000,
    retry: 1,
  });

  const total = matches.data?.total ?? 0;
  if (!canSalary || total === 0) {
    return null;
  }

  return (
    <div
      role="status"
      className="mb-3 rounded-xl border border-[#fbbf24]/40 bg-[#fbbf24]/10 px-4 py-3 text-sm text-[#fbbf24]"
    >
      {t('salaryMatches.banner', { count: total })}{' '}
      <Link to="/salary-matches" className="font-medium underline">
        {t('salaryMatches.openQueue')}
      </Link>
    </div>
  );
}
