/**
 * focusflow://new (the "New action" launcher shortcut): opens Quick Entry over
 * the Inbox.
 */
import { Redirect } from 'expo-router';
import { useEffect } from 'react';
import { useStore } from '../store/useStore';

export default function NewAction() {
  useEffect(() => {
    useStore.getState().setUI({ quickEntryOpen: true });
  }, []);
  return <Redirect href="/inbox" />;
}
