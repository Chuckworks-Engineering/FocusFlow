/** No swipe actions on the web: the ⋯ menu and keyboard shortcuts cover them. */
import type { ReactNode } from 'react';
import type { ID } from '../../domain/types';

export function SwipeableTaskRow({ children }: { taskId: ID; title: string; flagged: boolean; completed: boolean; children: ReactNode }) {
  return <>{children}</>;
}
