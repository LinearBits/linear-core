import { useId, useState, useSyncExternalStore } from 'react';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import {
  isFeedbackAvailable,
  openFeedbackDialog,
  subscribeFeedbackAvailability,
} from './feedbackBus';
import { normalizeFeedbackTarget } from './feedbackTarget';
import type { FeedbackKind, FeedbackTarget } from './types';
import './feedbackLauncher.css';

export interface FeedbackPromptProps {
  /** What the reader is rating — sent with the report and shown as its "About" chip. */
  target: FeedbackTarget;
  /** The question. Defaults to "Was this helpful?". */
  prompt?: string;
  /** Kind the thumbs-down opens as. Defaults to `improvement`. */
  kind?: FeedbackKind;
  className?: string;
}

type Vote = 'up' | 'down' | 'problem';

const serverAvailability = () => false;

/**
 * "Was this helpful?" under a piece of content. Every answer opens the feedback
 * dialog already pointed at that content, so the report arrives tagged with
 * what it is about instead of a URL someone has to decode.
 *
 * Deliberately depends on the bus alone: it sits on content pages, and the
 * dialog, its capture code and its stylesheet must not ride along with it.
 *
 * Renders nothing while no launcher is listening — the `feedback` flag is off,
 * the host has not loaded yet, or the surface hosts no dialog — because a
 * button that opens nothing is worse than no button. Hosts should still mount
 * it inside their `feedback` flag gate.
 */
export function FeedbackPrompt({
  target,
  prompt = 'Was this helpful?',
  kind = 'improvement',
  className,
}: FeedbackPromptProps) {
  const available = useSyncExternalStore(
    subscribeFeedbackAvailability,
    isFeedbackAvailable,
    serverAvailability,
  );
  const [vote, setVote] = useState<Vote | null>(null);
  const labelId = useId();

  if (!available) return null;

  const send = (next: Vote) => {
    setVote(next);
    const normalized = normalizeFeedbackTarget(target);
    openFeedbackDialog({
      kind: next === 'up' ? 'praise' : next === 'problem' ? 'bug' : kind,
      ...(normalized ? { target: normalized } : {}),
      extra: { feedbackPrompt: next },
    });
  };

  return (
    <div
      className={['lb-fb', 'lb-fb-prompt', className].filter(Boolean).join(' ')}
      role="group"
      aria-labelledby={labelId}
      data-voted={vote ?? undefined}
    >
      <span className="lb-fb-prompt__label" id={labelId}>
        {vote === 'up' || vote === 'down' ? 'Thanks — tell us a little more?' : prompt}
      </span>
      <span className="lb-fb-prompt__votes">
        <button
          type="button"
          className="lb-fb-prompt__vote"
          data-vote="up"
          aria-pressed={vote === 'up'}
          aria-haspopup="dialog"
          title="Yes, this helped"
          onClick={() => send('up')}
        >
          <ThumbsUp size={14} aria-hidden="true" />
          <span>Yes</span>
        </button>
        <button
          type="button"
          className="lb-fb-prompt__vote"
          data-vote="down"
          aria-pressed={vote === 'down'}
          aria-haspopup="dialog"
          title="No — tell us what would make it better"
          onClick={() => send('down')}
        >
          <ThumbsDown size={14} aria-hidden="true" />
          <span>No</span>
        </button>
      </span>
      <button
        type="button"
        className="lb-fb-prompt__report"
        aria-haspopup="dialog"
        onClick={() => send('problem')}
      >
        Report a problem
      </button>
    </div>
  );
}
