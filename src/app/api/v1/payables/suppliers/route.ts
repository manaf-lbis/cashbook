import { PayableService } from '@/server/services/PayableService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { created } from '@/server/utils/ApiResponse';
import { CreateSupplierSchema } from '@/shared/schemas';

const service = new PayableService();

export const POST = withApiHandler(
  { auth: true, schema: CreateSupplierSchema },
  async ({ body }) => {
    const payable = await service.createSupplier(body);
    return created(payable, 'Supplier created');
  }
);
