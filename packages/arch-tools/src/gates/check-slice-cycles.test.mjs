import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkBidirectionalSliceEdges,
  SHELL_SLICE_BIDIRECTIONAL_DEBT,
  SHELL_SLICE_EDGES,
} from '../lib/layers.mjs';

test('current manifest bidirectional pairs match SHELL_SLICE_BIDIRECTIONAL_DEBT keys', () => {
  const { newPairs, problems } = checkBidirectionalSliceEdges({
    edges: SHELL_SLICE_EDGES,
    debt: SHELL_SLICE_BIDIRECTIONAL_DEBT,
  });
  assert.deepEqual(newPairs, []);
  assert.deepEqual(problems, []);
});

test('fails on any new bidirectional slice pair', () => {
  const { newPairs } = checkBidirectionalSliceEdges({
    edges: ['a -> b', 'b -> a'],
    debt: {},
    edgeFileCounts: { 'a -> b': 1, 'b -> a': 2 },
  });
  assert.deepEqual(newPairs, [{ pair: 'a <-> b', aToB: 1, bToA: 2 }]);
});

test('enforces strict shrink-only counts and flags stale entries', () => {
  const edges = ['a -> b', 'b -> a'];
  const debt = { 'a <-> b': { aToB: 2, bToA: 3 } };

  assert.deepEqual(
    checkBidirectionalSliceEdges({ edges, debt, edgeFileCounts: { 'a -> b': 2, 'b -> a': 3 } }),
    { newPairs: [], problems: [] },
  );

  assert.deepEqual(
    checkBidirectionalSliceEdges({ edges, debt, edgeFileCounts: { 'a -> b': 3, 'b -> a': 3 } })
      .problems,
    [
      {
        pair: 'a <-> b',
        kind: 'grew',
        recorded: { aToB: 2, bToA: 3 },
        measured: { aToB: 3, bToA: 3 },
      },
    ],
  );

  assert.deepEqual(
    checkBidirectionalSliceEdges({ edges, debt, edgeFileCounts: { 'a -> b': 1, 'b -> a': 3 } })
      .problems,
    [
      {
        pair: 'a <-> b',
        kind: 'shrank',
        recorded: { aToB: 2, bToA: 3 },
        measured: { aToB: 1, bToA: 3 },
      },
    ],
  );

  assert.deepEqual(
    checkBidirectionalSliceEdges({ edges: ['a -> b'], debt, edgeFileCounts: { 'a -> b': 2 } })
      .problems,
    [{ pair: 'a <-> b', kind: 'stale', recorded: { aToB: 2, bToA: 3 }, measured: null }],
  );
});
