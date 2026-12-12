import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseLedger, ledgerTotals, validPullRequest, exportCalendar, reminderDue } from '../public/desk.js'

test('Korean ledger groups signed and typed KRW, preserving legitimate quotes and line breaks', () => {
  const rows = parseLedger('\uFEFF날짜,구분,내역,금액\r\n2024.2.29,수입,계약금,"5,000원"\r\n2024-02-29,지출,"책, ""모음""",₩500\r\n2024/2/9,,"다음\n줄",-230\r\n')
  assert.deepEqual(rows, [
    { day: '2024-02-29', memo: '계약금', amount: 5000 },
    { day: '2024-02-29', memo: '책, "모음"', amount: -500 },
    { day: '2024-02-09', memo: '다음\n줄', amount: -230 }
  ])
  assert.deepEqual(ledgerTotals(rows), { income: 5000, expense: 730, balance: 4270 })
  assert.deepEqual(ledgerTotals([]), { income: 0, expense: 0, balance: 0 })
})

test('bad dates, units, ambiguous columns and incomplete CSV are rejected rather than partially imported', () => {
  const header = 'date,description,amount\n2025-01-23,a,100\n'
  for (const bad of ['2025-02-29,a,3', '2025-01-31,a,3,000', '2025-01-31,unclosed,"400', '2025-01-31,a,1.2', '2025-01-31,a,"12,34"']) {
    assert.throws(() => parseLedger(header + bad))
  }
  assert.throws(() => parseLedger('date,description,amount,type\n2024-02-29,a,-50,income'))
})

test('PR destinations must reference a concrete GitHub pull request', () => {
  assert.ok(validPullRequest('https://github.com/example/test-repo/pull/7'))
  for (const bad of ['javascript:alert(1)', 'https://github.com.evil.co/a/b/pull/2', 'https://github.com/a/b/issues/1', 'https://github.com/a/b/pull/0']) {
    assert.equal(validPullRequest(bad), false)
  }
})

const meeting = { start: '2027-01-10T09:30', duration: 60, name: '주간 리뷰 💻 '.repeat(10),
  reminder: 10, notes: '회의실 A, B; 기획\\개발\r\nEND:VEVENT', id: 'event-123' }
test('exported calendar translates local dates, folds UTF-8 lines, escapes injected fields and emits alarms', () => {
  const utc = new Date(meeting.start).toISOString().replace(/[-:]/g, '').replace('.000', '')
  const ics = exportCalendar([meeting])
  assert.ok(ics.includes('DTSTART:' + utc))
  assert.ok(ics.includes('TRIGGER:-PT10M'))
  assert.ok(ics.includes('회의실 A\\, B\\; 기획\\\\개발\\nEND:VEVENT'))
  assert.ok(ics.includes('END:VCALENDAR\r\n'))
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75)
  assert.ok(ics.replaceAll('\r\n ', '').includes(meeting.name))
  assert.ok(!exportCalendar([{ ...meeting, reminder: -1 }]).includes('VALARM'))
})

test('an alert fires during its configured interval and stops after delivery or meeting end', () => {
  const start = +new Date(meeting.start)
  assert.equal(reminderDue(meeting, start - 600001), false)
  assert.equal(reminderDue(meeting, start - 600000), true)
  assert.equal(reminderDue({ ...meeting, alerted: true }, start), false)
  assert.equal(reminderDue({ ...meeting, reminder: -1 }, start), false)
  assert.equal(reminderDue(meeting, start + 3600000), false)
})
