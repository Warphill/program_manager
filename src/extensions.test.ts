// Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extensionsOf, folioUrl, normalizeFolioUrl } from './extensions.ts'

test('a Folio address gets https:// and loses its trailing slash', () => {
  assert.equal(normalizeFolioUrl(' folio.amy.workers.dev/ '), 'https://folio.amy.workers.dev')
  assert.equal(normalizeFolioUrl('https://folio.amy.workers.dev/'), 'https://folio.amy.workers.dev')
})

test('only https addresses load (plain http just for this computer)', () => {
  assert.equal(normalizeFolioUrl('http://folio.amy.workers.dev'), null)
  assert.equal(normalizeFolioUrl('javascript:alert(1)'), null)
  assert.equal(normalizeFolioUrl('https://user:pw@folio.example.com'), null)
  assert.equal(normalizeFolioUrl('http://localhost:8787/'), 'http://localhost:8787')
  assert.equal(normalizeFolioUrl(''), null)
})

test('the Folio tab is off until turned on, and needs an address', () => {
  assert.equal(folioUrl(undefined), null)
  assert.deepEqual(extensionsOf(undefined), { folio: { enabled: false, url: '' }, companyCalendar: { enabled: false } })
  assert.equal(folioUrl({ folio: { enabled: false, url: 'folio.amy.workers.dev' } }), null)
  assert.equal(folioUrl({ folio: { enabled: true, url: '' } }), null)
  assert.equal(folioUrl({ folio: { enabled: true, url: 'folio.amy.workers.dev' } }), 'https://folio.amy.workers.dev')
})
