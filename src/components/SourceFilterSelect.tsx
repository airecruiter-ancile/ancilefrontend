import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CHANGE_SOURCE_LABEL, CHANGE_SOURCES, type ChangeSource } from '@/lib/changeSource';

/** The "All Sources" filter shared by the subscriptions list and the logs. */
export function SourceFilterSelect({
  value,
  onChange,
  sources = [...CHANGE_SOURCES],
  className = 'w-[160px]',
}: {
  value: ChangeSource | 'all';
  onChange: (value: ChangeSource | 'all') => void;
  sources?: ChangeSource[];
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as ChangeSource | 'all')}>
      <SelectTrigger className={className} aria-label="Source">
        <SelectValue placeholder="All Sources" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All Sources</SelectItem>
        {sources.map((source) => (
          <SelectItem key={source} value={source}>
            {CHANGE_SOURCE_LABEL[source]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
