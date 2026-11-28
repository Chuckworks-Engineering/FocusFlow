import { Redirect } from 'expo-router';

/** The app opens on the Inbox. Phones reach everything else through the tab bar and the ☰ drawer. */
export default function Home() {
  return <Redirect href="/inbox" />;
}
