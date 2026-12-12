import {test} from 'node:test'
import assert from 'node:assert/strict'
import {saveRecord} from '../public/panels.js'
import {modules} from '../public/modules.js'
import {icon} from '../public/icons.js'

test('each interactive cloud has a unique position, module and usable icon',()=>{
  assert.equal(modules.length,8)
  assert.equal(new Set(modules.map(m=>m.id)).size,8)
  assert.equal(new Set(modules.map(m=>[m.x,m.y].join(','))).size,8)
  for(const m of modules){
    assert.match(icon(m.glyph),/<(circle|rect|path|line|poly)/)
    assert.match(m.color,/^#[0-9a-f]{6}$/i)
  }
})

test('notes keep independent drafts and update a saved transcript in place',()=>{
  const prior=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const data=new Map()
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}})
  try{
    saveRecord('meeting','일정','첫 번째 전사문','meeting-1')
    saveRecord('draft','메일','안녕하세요.','draft-1')
    saveRecord('meeting','일정','수정한 전사문','meeting-1')
    const saved=JSON.parse(data.get('axon.notes.1'))
    assert.deepEqual(saved.map(r=>r.body),['수정한 전사문','안녕하세요.'])
    assert.throws(()=>saveRecord('note','빈 노트',' \n '))
    assert.equal(data.size,1)
  }finally{
    if(prior)Object.defineProperty(globalThis,'localStorage',prior)
    else delete globalThis.localStorage
  }
})
