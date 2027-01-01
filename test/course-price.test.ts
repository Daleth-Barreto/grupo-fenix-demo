import {test} from 'node:test'
import assert from 'node:assert/strict'
import {formatCoursePrice,formatPrice} from '../src/utils/format.ts'

test('Un curso sin precio no se ofrece a cero pesos',()=>{
  assert.equal(formatCoursePrice(null),'Por confirmar')
  assert.equal(formatCoursePrice(0),formatPrice(0))
  assert.equal(formatCoursePrice(1250),formatPrice(1250))
})
