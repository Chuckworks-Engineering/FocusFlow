/** Short explanations behind each view's (?) button, with a link into the user guide. */
const WIKI = 'https://github.com/Chuckworks-Engineering/FocusFlow/wiki';

export interface ViewHelp {
  title: string;
  body: string;
  link: string;
}

export const VIEW_HELP = {
  inbox: {
    title: 'Inbox',
    body: 'Everything you’ve captured but not yet decided about. Get things out of your head quickly, then use Process to give each item a home: a project, tags and dates, or done or deleted. An empty Inbox means nothing is waiting for a decision.',
    link: `${WIKI}/GTD-with-FocusFlow`,
  },
  today: {
    title: 'Today',
    body: 'What needs your attention today: overdue actions, actions due today, actions that start today, and flagged actions, each listed once. Actions you add here are flagged. Flag what you intend to do today; keep due dates for real deadlines.',
    link: `${WIKI}/Perspectives#built-in-perspectives`,
  },
  projects: {
    title: 'Projects',
    body: 'Every outcome that takes more than one step, grouped in folders by area of your life. Sequential projects show only their next step as available. Put projects you aren’t working on now On Hold.',
    link: `${WIKI}/Concepts#projects`,
  },
  project: {
    title: 'Project',
    body: 'A project should always have a clear next action. Parallel projects make all their actions available; sequential ones only the first remaining; single-action lists hold unrelated actions. Review it regularly to keep it current.',
    link: `${WIKI}/Concepts#projects`,
  },
  tags: {
    title: 'Tags',
    body: 'Tags say where, with whom or with what you can do something: Calls, Errands, Computer, a person. Choose a tag by your situation and pick from its list. A tag that’s On Hold (like Waiting For) keeps its actions out of your available lists.',
    link: `${WIKI}/Concepts#tags`,
  },
  forecast: {
    title: 'Forecast',
    body: 'What’s overdue, due today, becoming available today, and coming up. Switch between List and Calendar for a month grid; tap a day there to list just that day. Use due dates only for real deadlines, so this view stays meaningful. On Android, it can also show your calendar events (Settings → Calendar in Forecast).',
    link: `${WIKI}/Perspectives#built-in-perspectives`,
  },
  flagged: {
    title: 'Flagged',
    body: 'Actions you’ve marked as important right now, including everything inside a flagged project. Keep the list short: flag what you want to do soon, not everything that matters.',
    link: `${WIKI}/Perspectives#built-in-perspectives`,
  },
  nearby: {
    title: 'Nearby',
    body: 'Actions you can do at a place, grouped by place, nearest first. An action’s place is its own location, or else the place of one of its tags (give a tag like “Hardware store” a place once, and every action with it shows here). Uses your location only while FocusFlow is open.',
    link: `${WIKI}/Perspectives#built-in-perspectives`,
  },
  anytime: {
    title: 'Anytime',
    body: 'Things you could do whenever you have a moment: available actions without a due date, grouped by project. Good for filling gaps between commitments. Actions you add here go to the Inbox.',
    link: `${WIKI}/Perspectives#built-in-perspectives`,
  },
  someday: {
    title: 'Someday',
    body: 'Ideas parked for later, so they don’t clutter your active lists: projects that are On Hold, and actions tagged Someday (any tag whose name starts with “Someday”, like “Someday/Maybe”). Look through it in your weekly review and activate what’s ready.',
    link: `${WIKI}/Perspectives#built-in-perspectives`,
  },
  all: {
    title: 'All Actions',
    body: 'Every action in one place: the Inbox first, then each project (including ones on hold, completed or dropped), with sub-actions under their parents. Use it to find an action that ended up in the wrong place: type in the filter box, or switch to All to include completed and dropped actions. Open an action to move it. Tree shows the same as one nested list of folders, projects and actions that you can fold.',
    link: `${WIKI}/Perspectives#built-in-perspectives`,
  },
  review: {
    title: 'Review',
    body: 'Projects due for review. For each: is it still relevant, and does it have a clear next action? Then mark it reviewed. A weekly review keeps your system trustworthy.',
    link: `${WIKI}/Weekly-Review`,
  },
  completed: {
    title: 'Completed',
    body: 'What you’ve finished, by date. Useful for weekly reviews and for remembering when you last did something.',
    link: `${WIKI}/Perspectives#built-in-perspectives`,
  },
  search: {
    title: 'Search',
    body: 'Finds actions by words in their title or note. Switch to All to include completed and dropped items.',
    link: `${WIKI}/Perspectives#built-in-perspectives`,
  },
  perspective: {
    title: 'Custom perspective',
    body: 'A saved question to ask your lists, like “what can I do in 15 minutes?” or “what’s due this week?”. Edit it to change what it shows and how it’s grouped. Keep a few you actually use.',
    link: `${WIKI}/Perspectives#custom-perspectives`,
  },
  notes: {
    title: 'Notes',
    body: 'Reference material that isn’t an action: meeting notes, ideas, checklists, project support material. Write in Markdown with the toolbar, and switch to Preview to read it formatted and tick checklist items. Actions belong in projects, not in notes.',
    link: `${WIKI}/Notes`,
  },
} satisfies Record<string, ViewHelp>;

export type ViewHelpKey = keyof typeof VIEW_HELP;
