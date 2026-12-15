import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {snapshot} from '../src/controller.mjs'
import * as adapter from '../example/adapter.mjs'
test('count alone misses the broken Active filter',()=>{
 const model=adapter.build(snapshot('example/todo').files)
 assert(adapter.test(model).ok)
 assert(!adapter.regression(model).ok)
})
test('published example includes docs skip, layered checks and a failing control',()=>{
 const {rows,negative}=JSON.parse(readFileSync('reports/comparison.json'))
 assert.deepEqual(rows.map(r=>r.runner.checks),[0,1,2,4])
 assert.equal(negative.directAccepted,true)
 assert.equal(negative.runnerNext,'build')
})
