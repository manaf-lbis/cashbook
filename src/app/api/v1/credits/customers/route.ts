import { CreditService } from '@/server/services/CreditService';
import { withApiHandler } from '@/server/lib/withApiHandler';
import { created } from '@/server/utils/ApiResponse';
import { CreateCustomerSchema } from '@/shared/schemas';

const service = new CreditService();

export const POST = withApiHandler(
  { auth: true, schema: CreateCustomerSchema },
  async ({ body }) => {
    const credit = await service.createCustomer(body);
    return created(credit, 'Customer created');
  }
);
