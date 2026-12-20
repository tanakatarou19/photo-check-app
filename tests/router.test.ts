import { describe, expect, it } from 'vitest'
import { href, parseHash } from '../src/router'

describe('画面の切り替え（# 付きURL）', () => {
  it.each([
    ['', { name: 'home' }],
    ['#/', { name: 'home' }],
    ['#/import', { name: 'import' }],
    ['#/sessions', { name: 'sessions' }],
    ['#/sessions/abc', { name: 'session', sessionId: 'abc' }],
    ['#/photos/xyz', { name: 'photo', analysisId: 'xyz' }],
    ['#/history', { name: 'history' }],
    ['#/settings', { name: 'settings' }],
    ['#/photos', { name: 'notFound' }],
    ['#/unknown', { name: 'notFound' }],
    ['#/sessions/a/b', { name: 'notFound' }],
  ])('%s', (hash, expected) => {
    expect(parseHash(hash)).toEqual(expected)
  })

  it('href と parseHash が往復する', () => {
    const r = { name: 'session', sessionId: 'id with/slash' } as const
    expect(parseHash(href(r))).toEqual(r)
  })
})
