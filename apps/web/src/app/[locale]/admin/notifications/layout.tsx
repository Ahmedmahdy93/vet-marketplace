import type { ReactNode } from 'react';
import { NotificationsNav } from '@/components/notifications/notifications-nav';

/** The notifications half of the staff area: the templates, the delivery log and the test message. */
export default function NotificationsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <NotificationsNav />
      <div className="space-y-6">{children}</div>
    </>
  );
}
