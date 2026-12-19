import { withApiHandler } from '@/server/lib/withApiHandler';
import { ok } from '@/server/utils/ApiResponse';
import { SplitPresetService } from '@/server/services/SplitPresetService';
import { CreatePresetSchema } from '@/server/validators/reconciliation.validator';

const presetService = new SplitPresetService();

export const GET = withApiHandler({ auth: true }, async () => {
  const presets = await presetService.listPresets();
  return ok(presets);
});

export const POST = withApiHandler(
  { auth: true, schema: CreatePresetSchema },
  async ({ body }) => {
    const created = await presetService.createPreset(body);
    return ok(created, 'Added to Quick-Add menu', 201);
  }
);

export const DELETE = withApiHandler({ auth: true }, async ({ req }) => {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id') || '';
  await presetService.deletePreset(id);
  return ok(null, 'Removed from Quick-Add menu');
});
