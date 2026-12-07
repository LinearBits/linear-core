import { cn } from '../ui/cn';
import { difficultyTone } from '../ui/tone';
import { Chip } from '../ui/Chip';

/** Compact difficulty chip shared by browse rails, explorer, and mobile surfaces. */
export function DifficultyChip({
  difficulty,
  className,
}: {
  readonly difficulty: string;
  readonly className?: string;
}) {
  return (
    <Chip
      tone={difficultyTone(difficulty)}
      mono
      className={cn('!px-1.5 !py-0 shrink-0 text-[length:var(--fs-2xs)]', className)}
    >
      {difficulty}
    </Chip>
  );
}
