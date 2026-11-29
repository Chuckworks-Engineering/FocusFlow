/** No swipe actions on the web: the project's ⋯ menu and inspector cover them. */
import type { ReactNode } from 'react';
import type { ID } from '../../domain/types';

export function SwipeableProjectRow({ children }: { projectId: ID; onHold: boolean; completed: boolean; background?: string; disabled?: boolean; children: ReactNode }) {
  return <>{children}</>;
}
