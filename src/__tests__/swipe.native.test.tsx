/// <reference types="jest" />
/** Swipe actions on action rows (Android). The swipe gesture itself is mocked (test/mockSwipeable.js). */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import type { ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import { useStore } from '../store/useStore';

jest.setTimeout(30000);

const { swipeables } = require('../../test/mockSwipeable') as { swipeables: Map<string, Record<string, (...a: unknown[]) => unknown>> };

async function boot() {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null, selecting: false, selectedIds: [], collapsed: {}, focus: null });
  await renderRouter('./src/app', { initialUrl: '/inbox' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
}

const taskId = (title: string) => Object.values(useStore.getState().db.tasks).find((x) => x.title === title)!.id;
const task = (title: string) => Object.values(useStore.getState().db.tasks).find((x) => x.title === title);

/** Presses one of a row's swipe-left buttons (by its label). */
async function pressSwipeButton(id: string, label: string) {
  const panel = swipeables.get(`swipe-${id}`)!.renderRightActions() as ReactElement<{ children: ReactElement<{ label: string; onPress: () => void }>[] }>;
  const button = panel.props.children.find((b) => b.props.label === label);
  if (!button) throw new Error(`No swipe button “${label}”`);
  await act(async () => button.props.onPress());
}

test('swiping right completes an action, with Undo', async () => {
  await boot();
  expect(await screen.findByText('Call the dentist')).toBeOnTheScreen();
  const id = taskId('Call the dentist');
  await act(async () => {
    swipeables.get(`swipe-${id}`)!.onSwipeableWillOpen('right');
  });
  expect(task('Call the dentist')!.completedAt).toBeTruthy();
  expect(await screen.findByText('Completed “Call the dentist”')).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Undo'));
  expect(task('Call the dentist')!.completedAt).toBeFalsy();

  // Opening the swipe-left buttons does nothing by itself.
  await act(async () => {
    swipeables.get(`swipe-${id}`)!.onSwipeableWillOpen('left');
  });
  expect(task('Call the dentist')!.completedAt).toBeFalsy();
});

test('swipe-left buttons flag, defer until tomorrow and delete (undoably)', async () => {
  await boot();
  await screen.findByText('Call the dentist');
  const id = taskId('Call the dentist');

  const flagged = task('Call the dentist')!.flagged;
  await pressSwipeButton(id, flagged ? 'Unflag' : 'Flag');
  expect(task('Call the dentist')!.flagged).toBe(!flagged);

  await pressSwipeButton(id, 'Tomorrow');
  const defer = new Date(task('Call the dentist')!.deferDate!);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  expect(defer.toDateString()).toBe(tomorrow.toDateString());

  await pressSwipeButton(id, 'Delete');
  expect(task('Call the dentist')).toBeUndefined();
  expect(await screen.findByText('Deleted “Call the dentist”')).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Undo'));
  expect(task('Call the dentist')).toBeDefined();
});

test('a resting row covers its swipe buttons', async () => {
  await boot();
  await screen.findByText('Call the dentist');
  const props = swipeables.get(`swipe-${taskId('Call the dentist')}`)! as unknown as Record<string, unknown>;
  // The row layer needs a solid background: the buttons are laid out underneath it.
  expect((props.childrenContainerStyle as { backgroundColor?: string }).backgroundColor).toMatch(/^#/);
  // And the buttons are invisible until a swipe starts.
  const panel = (props.renderRightActions as () => ReactElement<{ style: unknown }>)();
  expect(StyleSheet.flatten(panel.props.style as never).opacity).toBe(0);
});

test('swipes are off while selecting', async () => {
  await boot();
  await screen.findByText('Call the dentist');
  const id = taskId('Call the dentist');
  expect(swipeables.get(`swipe-${id}`)!.enabled).toBe(true);
  await act(async () => {
    useStore.getState().startSelecting(id);
  });
  expect(swipeables.get(`swipe-${id}`)!.enabled).toBe(false);
});

test('swipe settings choose the right-swipe action and the left buttons', async () => {
  await boot();
  await screen.findByText('Call the dentist');
  const id = taskId('Call the dentist');
  await act(async () => {
    useStore.getState().setSwipe({ right: 'flag', left: ['dueToday', 'more'] });
  });
  const flaggedBefore = task('Call the dentist')!.flagged;
  await act(async () => {
    swipeables.get(`swipe-${id}`)!.onSwipeableWillOpen('right');
  });
  expect(task('Call the dentist')!.flagged).toBe(!flaggedBefore);
  expect(task('Call the dentist')!.completedAt).toBeFalsy();

  const panel = swipeables.get(`swipe-${id}`)!.renderRightActions() as ReactElement<{ children: ReactElement<{ label: string }>[] }>;
  expect(panel.props.children.map((b) => b.props.label)).toEqual(['Due today', 'More']);
  await pressSwipeButton(id, 'Due today');
  expect(new Date(task('Call the dentist')!.dueDate!).toDateString()).toBe(new Date().toDateString());
  await pressSwipeButton(id, 'More');
  expect(useStore.getState().menuTaskIds).toEqual([id]);
  await act(async () => {
    useStore.getState().setUI({ menuTaskIds: null });
    useStore.getState().setSwipe({ right: 'complete', left: ['flag', 'tomorrow', 'delete'] });
  });
});

test('project rows swipe: right marks reviewed, left puts on hold or completes', async () => {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null, selecting: false, selectedIds: [], collapsed: {}, focus: null });
  await renderRouter('./src/app', { initialUrl: '/projects' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  await screen.findByText('Household');
  const p = Object.values(useStore.getState().db.projects).find((x) => x.title === 'Household')!;
  const row = () => swipeables.get(`swipe-project-${p.id}`)!;
  await act(async () => {
    row().onSwipeableWillOpen('right');
  });
  expect(useStore.getState().db.projects[p.id].lastReviewedAt).toBeTruthy();
  expect(await screen.findByText('Marked “Household” reviewed')).toBeOnTheScreen();

  const press = async (label: string) => {
    const panel = row().renderRightActions() as ReactElement<{ children: ReactElement<{ label: string; onPress: () => void }>[] }>;
    const button = panel.props.children.find((b) => b.props.label === label)!;
    await act(async () => button.props.onPress());
  };
  await press('On Hold');
  expect(useStore.getState().db.projects[p.id].status).toBe('onHold');
  await press('Resume');
  expect(useStore.getState().db.projects[p.id].status).toBe('active');
  await press('Complete');
  expect(useStore.getState().db.projects[p.id].status).toBe('completed');
});
