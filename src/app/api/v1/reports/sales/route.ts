import { ReportService } from '@/server/services/ReportService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { SalesReportQuerySchema } from '@/shared/schemas';

const service = new ReportService();

export const GET = withApiHandler({ auth: true }, async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const parsed = SalesReportQuerySchema.parse({
    startDate: sp.get('startDate') || undefined,
    endDate: sp.get('endDate') || undefined,
    billerId: sp.get('billerId') || undefined,
    paymentMode: sp.get('paymentMode') || undefined,
  });
  const report = await service.getSalesReport(parsed);
  return ok(report);
});
