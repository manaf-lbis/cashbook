import type { SplitCategory } from '@/server/models/DailyCashLog';
import { SplitPresetRepository } from '@/server/repositories/SplitPresetRepository';
import type {
  ISplitPresetRepository,
  SplitPresetDTO,
} from '@/server/repositories/interfaces';
import { ApiError } from '@/server/utils/ApiError';

export class SplitPresetService {
  constructor(
    private readonly presetRepo: ISplitPresetRepository = new SplitPresetRepository()
  ) {}

  async listPresets(): Promise<SplitPresetDTO[]> {
    return this.presetRepo.findAllSorted();
  }

  async createPreset(input: { category: SplitCategory; label: string }): Promise<SplitPresetDTO> {
    const cleanLabel = input.label.trim();
    const existing = await this.presetRepo.findByCategoryAndLabel(input.category, cleanLabel);
    if (existing) {
      throw ApiError.badRequest(`"${cleanLabel}" is already in your Quick-Add menu`);
    }
    return this.presetRepo.createPreset(input.category, cleanLabel);
  }

  async deletePreset(id: string): Promise<void> {
    if (!id) throw ApiError.badRequest('Preset id is required');
    await this.presetRepo.deletePresetById(id);
  }
}
