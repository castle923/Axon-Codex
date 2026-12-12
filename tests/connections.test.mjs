import test from 'node:test'
import assert from 'node:assert/strict'
import {describeAccount, testResponse} from '../public/connections.js'

test('connection panel distinguishes local outages, checking, login and plan metadata', () => {
  const outage=describeAccount({connected:false,unreachable:true})
  assert.match(outage.help,/Start\.cmd/)
  assert.doesNotMatch(outage.help,/codex login/)
  assert.equal(describeAccount({pending:true,connected:true}).badge,'확인 중')
  assert.match(describeAccount({connected:false}).help,/codex login/)
  const login=describeAccount({connected:true,plan:'prolite'})
  assert.equal(login.badge,'로그인됨')
  assert.match(login.title,/prolite/)
  assert.doesNotMatch(describeAccount({connected:true,plan:'private-string'}).title,/private-string/)
})

test('response test requires the current confirmation code and hides unrelated output', async () => {
  let previous
  const first=await testResponse(async text=>{
    previous=text.split('\n').at(-1)
    assert.match(previous,/^AXON-[A-F0-9]{8}$/)
    return '  '+previous+'\n'
  })
  assert.equal(first.state,'passed')
  assert.ok(first.ms>=0)
  const stale=await testResponse(async()=>previous)
  assert.equal(stale.state,'mismatch')
  assert.ok(!JSON.stringify(stale).includes(previous))
  const failed=await testResponse(async()=>{throw new Error('quota private-detail')})
  assert.equal(failed.state,'failed')
  assert.match(failed.reason,/사용 한도/)
  assert.ok(!JSON.stringify(failed).includes('private-detail'))
})
