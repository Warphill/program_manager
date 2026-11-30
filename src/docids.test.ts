// Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { docName, sharedDocId, splitDocId } from './docids.ts'
import { mergeDoc } from './merge.ts'

test('personal document names are left as they are', () => {
  for (const id of ['meta', 'trash', 'board-abc', 'list-xyz']) assert.deepEqual(splitDocId(id), { projectId: null, doc: id })
})

test('shared project documents carry their project', () => {
  const id = sharedDocId('0b6c-uuid', 'list-xyz')
  assert.equal(id, 'p/0b6c-uuid/list-xyz')
  assert.deepEqual(splitDocId(id), { projectId: '0b6c-uuid', doc: 'list-xyz' })
  assert.equal(docName(id), 'list-xyz')
})

test('a shared list merges card by card like an own list', () => {
  const doc = (cards: string[]) => JSON.stringify({ list: { id: 'L', title: 't', cardIds: cards, color: null }, cards: cards.map((id) => ({ id })) })
  const m = JSON.parse(mergeDoc(sharedDocId('p1', 'list-L'), doc(['a']), doc(['a', 'mine']), doc(['a', 'theirs'])))
  assert.deepEqual(m.list.cardIds, ['a', 'mine', 'theirs'])
})
