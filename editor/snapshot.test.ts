import { assert, test } from 'orca/testing'
import { newDoc } from './doc'
import { MAX_AGE_MS, persist, restore, SNAPSHOT_KEY } from './snapshot'

/** localStorage stand-in that refuses values longer than `quota` characters, as a full store does. */
function store(quota = Infinity) {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (v.length > quota) throw new DOMException('full', 'QuotaExceededError')
      map.set(k, v)
    },
    removeItem: (k: string) => void map.delete(k)
  }
}

const cp949 = new Uint8Array([0xc0, 0xcc, 0xb8, 0xa7, 0x2c, 0x31, 0x0d, 0x0a, 0x00, 0xff])

test('brings back open files with their bytes, edits, view choices and undo history', () => {
  const a = newDoc(cp949, 'csv', 'a.csv')
  a.encoding = 'euc-kr'
  a.editing = true
  a.edits.set(1, ['김', '2'])
  a.dirty = true
  a.query = '김'
  a.sort = { col: 1, dir: 'desc' }
  a.widths.set(0, 120)
  a.frozen = 1
  a.history.undo.push({ row: 1, col: 0, before: '이', after: '김' })
  const b = newDoc(new Uint8Array([0x61]), 'txt', 'b.txt')
  b.editedText = 'changed'
  const s = store()
  assert.equal(persist(s, [a, b], 1, 1000), 0)

  const back = restore(s, 2000)!
  assert.equal(back.current, 1)
  assert.equal(back.docs.length, 2)
  const r = back.docs[0]
  assert.deepEqual([...r.bytes], [...cp949])
  assert.equal(r.name, 'a.csv')
  assert.equal(r.encoding, 'euc-kr')
  assert.equal(r.editing, true)
  assert.deepEqual([...r.edits], [[1, ['김', '2']]])
  assert.equal(r.dirty, true)
  assert.equal(r.query, '김')
  assert.deepEqual(r.sort, { col: 1, dir: 'desc' })
  assert.deepEqual([...r.widths], [[0, 120]])
  assert.equal(r.frozen, 1)
  assert.deepEqual(r.history.undo, [{ row: 1, col: 0, before: '이', after: '김' }])
  assert.equal(back.docs[1].editedText, 'changed')
})

test('keeps only edited files when all of them do not fit, and says how many were left out', () => {
  const big = newDoc(new Uint8Array(3000), 'csv', 'big.csv')
  const edited = newDoc(new Uint8Array([0x61]), 'csv', 'edited.csv')
  edited.edits.set(0, ['b'])
  const s = store(2000)
  assert.equal(persist(s, [big, edited], 0), 1)
  const back = restore(s)!
  assert.deepEqual(back.docs.map((d) => d.name), ['edited.csv'])
  assert.equal(back.current, 0)
})

test('stores nothing when even the edited files do not fit', () => {
  const edited = newDoc(new Uint8Array(3000), 'csv', 'edited.csv')
  edited.edits.set(0, ['b'])
  const s = store(100)
  s.map.set(SNAPSHOT_KEY, 'old')
  assert.equal(persist(s, [edited], 0), 1)
  assert.equal(s.map.has(SNAPSHOT_KEY), false)
})

test('closing the last file removes the stored copy', () => {
  const s = store()
  persist(s, [newDoc(new Uint8Array([0x61]), 'csv', 'a.csv')], 0)
  persist(s, [], -1)
  assert.equal(s.map.has(SNAPSHOT_KEY), false)
})

test('drops a stale, damaged or foreign snapshot instead of loading it', () => {
  const s = store()
  persist(s, [newDoc(new Uint8Array([0x61]), 'csv', 'a.csv')], 0, 0)
  assert.equal(restore(s, MAX_AGE_MS + 1), null)
  assert.equal(s.map.has(SNAPSHOT_KEY), false)
  for (const bad of ['{', '{"v":2,"docs":[]}', '{"v":1,"savedAt":0,"docs":[{"bytes":1}]}']) {
    s.map.set(SNAPSHOT_KEY, bad)
    assert.equal(restore(s, 1), null)
  }
})

test('keeps the detected encoding and ignores unknown encodings or separators', () => {
  const a = newDoc(cp949, 'csv', 'a.csv')
  a.detected = 'euc-kr'
  const s = store()
  persist(s, [a], 0)
  const saved = JSON.parse(s.map.get(SNAPSHOT_KEY)!)
  assert.equal(restore(s)!.docs[0].detected, 'euc-kr')
  saved.docs[0].encoding = 'x-unknown'
  saved.docs[0].delimiter = '|'
  saved.docs[0].detected = 'nope'
  s.map.set(SNAPSHOT_KEY, JSON.stringify(saved))
  const d = restore(s)!.docs[0]
  assert.deepEqual([d.encoding, d.delimiter, d.detected], ['auto', 'auto', null])
})

test('one damaged file does not cost the others', () => {
  const s = store()
  persist(s, [newDoc(new Uint8Array([0x61]), 'csv', 'a.csv'), newDoc(new Uint8Array([0x62]), 'csv', 'b.csv')], 1)
  const saved = JSON.parse(s.map.get(SNAPSHOT_KEY)!)
  saved.docs[0].bytes = '%%%not base64'
  s.map.set(SNAPSHOT_KEY, JSON.stringify(saved))
  assert.deepEqual(restore(s)!.docs.map((d) => d.name), ['b.csv'])
})

test('a set too large to store goes straight to the edited files', () => {
  const big = newDoc(new Uint8Array(3_100_000), 'csv', 'big.csv') // over 4M base64 characters
  const edited = newDoc(new Uint8Array([0x61]), 'csv', 'edited.csv')
  edited.edits.set(0, ['b'])
  let longest = 0
  const s = store()
  const spy = { ...s, setItem: (k: string, v: string) => ((longest = Math.max(longest, v.length)), s.setItem(k, v)) }
  assert.equal(persist(spy, [big, edited], 0), 1)
  assert.ok(longest < 10_000, `tried to store ${longest} characters`)
})
