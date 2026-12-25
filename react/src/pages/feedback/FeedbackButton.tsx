import { useState } from 'react';
import { NewFeedback } from './NewFeedback';

/**
 * Open the feedback dialog with the current page context while keeping its draft local.
 */
export function FeedbackButton({ page }: { page: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="feedback-trigger" onClick={() => setOpen(true)}>
        Send feedback
      </button>
      {open && <NewFeedback page={page} onClose={() => setOpen(false)} />}
    </>
  );
}
