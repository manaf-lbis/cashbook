import { renderPwaIcon } from '@/components/ui/PwaIconRenderer';

export const dynamic = 'force-static';

export function GET() {
  return renderPwaIcon(192);
}
