import { afterEach, describe, expect, it, vi } from 'vitest'
import { matchText, nameCandidates, normalizeText, titleMatches, verdictFor } from '../src/visit/match'
import { fetchPlace, hashPublicImage } from '../src/visit/wiki'
import { href, parseHash } from '../src/router'

describe('看板の文字との照合', () => {
  it('全角半角・空白・記号の違いをそろえる', () => {
    expect(normalizeText('ＡＢＣ 美術館・本館！')).toBe('abc美術館本館')
  })
  it('名前の候補を作る（かっこ書きや区切りを外す）', () => {
    expect(nameCandidates('みどり公園（北口）', 'みどり公園')).toContain('みどり公園')
    expect(nameCandidates('科学館・天文台')).toEqual(expect.arrayContaining(['科学館天文台', '科学館', '天文台']))
  })
  it('名前がそろえば full、6割以上なら partial、それ以外は none', () => {
    const c = nameCandidates('みどり科学館')
    expect(matchText('ようこそ みどり 科学館 へ', c).kind).toBe('full')
    expect(matchText('どり科学 入口', c).kind).toBe('partial')
    expect(matchText('駐車場', c).kind).toBe('none')
    expect(matchText('', c).kind).toBe('none')
  })
  it('まとめは断定しない表現にする', () => {
    expect(verdictFor({ kind: 'full' }, true)).toBe('several')
    expect(verdictFor({ kind: 'none' }, true)).toBe('insufficient')
    expect(verdictFor({ kind: 'none' }, false)).toBe('failed')
  })
  it('検索結果の記事名が入力した名前に近いときだけ使う', () => {
    expect(titleMatches('みどり科学館', 'みどり科学館')).toBe(true)
    expect(titleMatches('みどり科学館', 'みどり科学館本館')).toBe(true)
    expect(titleMatches('ひかり動物園', 'ひかり動物園 (北海道)')).toBe(true)
    expect(titleMatches('さくら町ふれあい資料館', '栃木県')).toBe(false)
    expect(titleMatches('さくら町ふれあい資料館', 'さくら市')).toBe(false)
  })
  it('使い方の画面', () => {
    expect(parseHash('#/guide')).toEqual({ name: 'guide' })
    expect(href({ name: 'guide' })).toBe('#/guide')
  })
  it('検証画面は外した', () => {
    expect(parseHash('#/visit-lab')).toEqual({ name: 'notFound' })
    expect(href({ name: 'settings' })).toBe('#/settings')
  })
})

describe('公開情報の取得', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('送るのは訪問先の名前だけで、送り先は Wikipedia に限る', async () => {
    const urls: URL[] = []
    const fetchMock = vi.fn(async (input: URL | string, init?: RequestInit) => {
      const url = new URL(String(input))
      urls.push(url)
      expect(init?.method ?? 'GET').toBe('GET')
      expect(init?.body).toBeUndefined()
      expect(init?.credentials).toBe('omit')
      const body = url.searchParams.get('generator') === 'images'
        ? { query: { pages: [
            { title: 'ファイル:a.jpg', imageinfo: [{ thumburl: 'https://thumb.wikimedia.org/a.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:a.jpg', mime: 'image/jpeg', extmetadata: { LicenseShortName: { value: 'CC BY 4.0' }, Artist: { value: '<a href="x">作者</a>' } } }] },
            { title: 'ファイル:logo.svg', imageinfo: [{ thumburl: 'https://thumb.wikimedia.org/logo.png', mime: 'image/svg+xml' }] },
          ] } }
        : { query: { pages: [{ title: 'みどり科学館', fullurl: 'https://ja.wikipedia.org/wiki/x', coordinates: [{ lat: 1, lon: 2, primary: true }] }] } }
      return new Response(JSON.stringify(body), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const info = await fetchPlace(' みどり科学館 ')
    expect(info?.title).toBe('みどり科学館')
    expect(info?.coordinates).toEqual({ lat: 1, lon: 2 })
    expect(info?.images).toHaveLength(1)
    expect(info?.images[0]).toMatchObject({ license: 'CC BY 4.0', artist: '作者' })
    for (const u of urls) {
      expect(u.origin).toBe('https://ja.wikipedia.org')
      const values = [...u.searchParams.entries()].filter(([k]) => ['titles', 'gsrsearch'].includes(k)).map(([, v]) => v)
      expect(values.every((v) => v === 'みどり科学館')).toBe(true)
    }
  })

  it('記事の代表画像を先頭にし、続きの問い合わせもまとめる', async () => {
    const info = (t: string) => ({ title: `ファイル:${t}`, imageinfo: [{ thumburl: `https://thumb.wikimedia.org/${t}`, mime: 'image/jpeg' }] })
    let round = 0
    vi.stubGlobal('fetch', vi.fn(async (input: URL | string) => {
      const url = new URL(String(input))
      if (url.searchParams.get('generator') !== 'images')
        return new Response(JSON.stringify({ query: { pages: [{ title: '公園', pageimage: 'Lead_photo.jpg' }] } }))
      round++
      const body = round === 1
        ? { continue: { iicontinue: 'x', continue: '||' }, query: { pages: [info('a.jpg'), { title: 'ファイル:Lead photo.jpg' }] } }
        : { query: { pages: [{ title: 'ファイル:a.jpg' }, info('Lead photo.jpg')] } }
      return new Response(JSON.stringify(body))
    }))
    const place = await fetchPlace('公園')
    expect(round).toBe(2)
    expect(place?.images.map((i) => i.title)).toEqual(['Lead photo.jpg', 'a.jpg'])
  })

  it('想定外の場所の画像は取得しない', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(
      hashPublicImage({ title: 'x', thumbUrl: 'https://example.com/x.jpg', pageUrl: '', license: '', artist: '' }),
    ).rejects.toThrow('想定外')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('読み取った文字の整理', async () => {
  const { confidentText } = await import('../src/visit/ocr')
  it('確からしい語だけを残し、記号だけの語は外す', () => {
    const w = (text: string, confidence: number) => ({ text, confidence })
    const blocks = [{ paragraphs: [{ lines: [{ words: [w('みどり', 90), w('科学館', 75), w('ン', 20)] }, { words: [w(']', 95), w('*', 80)] }] }] }]
    expect(confidentText(blocks)).toEqual({ text: 'みどり 科学館', dropped: 3 })
  })
})

describe('ファイル名の省略', async () => {
  const { shortenFileName } = await import('../src/format')
  it('短い名前はそのまま、長い名前は真ん中を省略して拡張子を残す', () => {
    expect(shortenFileName('IMG_0001.jpg')).toBe('IMG_0001.jpg')
    const s = shortenFileName('PXL_20261221_123456789_RAW-01.MP.COVER.jpg', 20)
    expect([...s]).toHaveLength(20)
    expect(s.endsWith('.jpg')).toBe(true)
    expect(s).toContain('…')
  })
})
