import { describe, expect, it } from 'vitest';
import { collapseLibrary, type Row } from '../perspectives';

const f = (id: string, depth: number): Row => ({ kind: 'folder', key: `f:${id}`, folderId: id, depth });
const p = (id: string, depth: number): Row => ({ kind: 'project', key: `p:${id}`, projectId: id, depth });
// Work/ (Clients/ P1) P2 · P3
const rows = [f('work', 0), f('clients', 1), p('p1', 2), p('p2', 1), p('p3', 0)];

describe('collapsing library folders', () => {
  it('hides what is inside a collapsed folder and counts its projects', () => {
    const { rows: shown, hiddenProjects } = collapseLibrary(rows, (id) => id === 'work');
    expect(shown.map((r) => r.key)).toEqual(['f:work', 'p:p3']);
    expect(hiddenProjects.get('work')).toBe(2);
  });

  it('a collapsed sub-folder hides only its own contents', () => {
    const { rows: shown, hiddenProjects } = collapseLibrary(rows, (id) => id === 'clients');
    expect(shown.map((r) => r.key)).toEqual(['f:work', 'f:clients', 'p:p2', 'p:p3']);
    expect(hiddenProjects.get('clients')).toBe(1);
  });

  it('nothing collapsed shows everything', () => {
    expect(collapseLibrary(rows, () => false).rows).toEqual(rows);
  });
});
