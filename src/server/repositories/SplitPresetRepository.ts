import { SplitPresetModel } from '@/server/models/SplitPreset';
import type { SplitCategory } from '@/server/models/DailyCashLog';
import type {
  ISplitPresetRepository,
  SplitPresetDTO,
} from '@/server/repositories/interfaces';

export class SplitPresetRepository implements ISplitPresetRepository {
  async findAllSorted(): Promise<SplitPresetDTO[]> {
    const presets = await SplitPresetModel.find().sort({ category: 1, label: 1 }).lean();
    return presets.map((p) => ({
      _id: p._id.toString(),
      category: p.category,
      label: p.label,
    }));
  }

  async findByCategoryAndLabel(
    category: SplitCategory,
    label: string
  ): Promise<SplitPresetDTO | null> {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const existing = await SplitPresetModel.findOne({
      category,
      label: { $regex: new RegExp(`^${escaped}$`, 'i') },
    }).lean();

    if (!existing) return null;
    return {
      _id: existing._id.toString(),
      category: existing.category,
      label: existing.label,
    };
  }

  async createPreset(category: SplitCategory, label: string): Promise<SplitPresetDTO> {
    const created = await SplitPresetModel.create({ category, label });
    return {
      _id: created._id.toString(),
      category: created.category,
      label: created.label,
    };
  }

  async deletePresetById(id: string): Promise<void> {
    await SplitPresetModel.findByIdAndDelete(id);
  }
}
