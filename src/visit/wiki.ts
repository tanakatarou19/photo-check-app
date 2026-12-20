// 訪問先の公開情報を日本語版 Wikipedia から取得する。
// 送るのは訪問先の名前（検索語）と画像ファイル名だけ。提出写真や写真由来の値は送らない。
import { PHASH_INPUT, phashFromGray, toGray } from '../checks/phash'
import { titleMatches } from './match'

const API = 'https://ja.wikipedia.org/w/api.php'
const IMAGE_HOSTS = ['thumb.wikimedia.org', 'upload.wikimedia.org']
const HEADERS = { 'Api-User-Agent': 'photo-check-app (https://github.com/tanakatarou19/photo-check-app)' }
// 記事に載っている写真は多くても数十枚のため、最大60枚まで確認する（記事の代表画像を先頭にする）
export const MAX_IMAGES = 60

export type PublicImage = {
  title: string
  thumbUrl: string
  pageUrl: string
  license: string
  artist: string
  phash?: string
  error?: string
}

export type PlaceInfo = {
  query: string
  title: string
  pageUrl: string
  coordinates: { lat: number; lon: number } | null
  images: PublicImage[]
  fetchedAt: string
}

async function api(params: Record<string, string>): Promise<unknown> {
  const url = new URL(API)
  for (const [k, v] of Object.entries({ action: 'query', format: 'json', formatversion: '2', origin: '*', ...params }))
    url.searchParams.set(k, v)
  const res = await fetch(url, { headers: HEADERS, credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (!res.ok) throw new Error(`Wikipedia に接続できません（${res.status}）`)
  return res.json()
}

type Page = {
  title: string
  missing?: boolean
  fullurl?: string
  coordinates?: { lat: number; lon: number; primary?: boolean }[]
  imageinfo?: { thumburl?: string; descriptionurl?: string; mime?: string; extmetadata?: Record<string, { value: string }> }[]
  index?: number
  pageimage?: string
}
const pagesOf = (d: unknown): Page[] => ((d as { query?: { pages?: Page[] } }).query?.pages ?? [])

const stripTags = (s: string) => s.replace(/<[^>]*>/g, '').trim()

/** 記事を探す（記事名が一致すればそれ、なければ検索上位5件のうち名前が十分に近いもの） */
async function findArticle(name: string): Promise<Page | null> {
  const props = { prop: 'coordinates|info|pageimages', inprop: 'url', piprop: 'name', redirects: '1' }
  const exact = pagesOf(await api({ titles: name, ...props })).find((p) => !p.missing)
  if (exact) return exact
  const found = pagesOf(await api({ generator: 'search', gsrsearch: name, gsrlimit: '5', ...props }))
  return found.sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).find((p) => titleMatches(name, p.title)) ?? null
}

export async function fetchPlace(name: string): Promise<PlaceInfo | null> {
  const query = name.normalize('NFKC').trim()
  if (!query) return null
  const article = await findArticle(query)
  if (!article) return null
  // 縮小版の URL は1回の問い合わせで返る数に上限があるため、続きがあれば最大3回まで問い合わせる
  const files: Page[] = []
  let cont: Record<string, string> = {}
  for (let round = 0; round < 3; round++) {
    const d = (await api({
      generator: 'images',
      titles: article.title,
      gimlimit: '50',
      prop: 'imageinfo',
      iiprop: 'url|mime|extmetadata',
      iiurlwidth: '500',
      iiextmetadatafilter: 'LicenseShortName|Artist',
      ...cont,
    })) as { continue?: Record<string, string> }
    files.push(...pagesOf(d))
    if (!d.continue) break
    cont = d.continue
  }
  // 続きの問い合わせでは同じファイルが情報なしで重ねて返ることがあるため、情報のあるものを残す
  const byTitle = new Map<string, Page>()
  for (const f of files) if (!byTitle.get(f.title)?.imageinfo?.[0]?.thumburl) byTitle.set(f.title, f)
  files.splice(0, files.length, ...byTitle.values())
  const lead = article.pageimage?.replace(/_/g, ' ')
  const fileName = (f: Page) => f.title.replace(/^(ファイル|File):/, '')
  files.sort((a, b) => Number(fileName(b) === lead) - Number(fileName(a) === lead))
  const images: PublicImage[] = []
  for (const f of files) {
    const ii = f.imageinfo?.[0]
    // ロゴや地図などの図（SVG）は写真と比べないので除く
    if (!ii?.thumburl || !/^image\/(jpeg|png|webp)$/.test(ii.mime ?? '')) continue
    images.push({
      title: fileName(f),
      thumbUrl: ii.thumburl,
      pageUrl: ii.descriptionurl ?? '',
      license: ii.extmetadata?.LicenseShortName?.value ?? '不明',
      artist: stripTags(ii.extmetadata?.Artist?.value ?? ''),
    })
    if (images.length >= MAX_IMAGES) break
  }
  const c = article.coordinates?.find((x) => x.primary) ?? article.coordinates?.[0]
  return {
    query,
    title: article.title,
    pageUrl: article.fullurl ?? '',
    coordinates: c ? { lat: c.lat, lon: c.lon } : null,
    images,
    fetchedAt: new Date().toISOString(),
  }
}

/** 公開画像を受け取り、pHash を求める（画像はメモリ上で使うだけで保存しない） */
export async function hashPublicImage(img: PublicImage): Promise<string> {
  const url = new URL(img.thumbUrl)
  if (url.protocol !== 'https:' || !IMAGE_HOSTS.includes(url.hostname)) throw new Error('想定外の画像の場所です')
  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (!res.ok) throw new Error(`画像を取得できません（${res.status}）`)
  const bitmap = await createImageBitmap(await res.blob(), {
    resizeWidth: PHASH_INPUT,
    resizeHeight: PHASH_INPUT,
    resizeQuality: 'high',
  })
  try {
    const canvas = new OffscreenCanvas(PHASH_INPUT, PHASH_INPUT)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('画像を処理できません')
    ctx.drawImage(bitmap, 0, 0)
    return phashFromGray(toGray(ctx.getImageData(0, 0, PHASH_INPUT, PHASH_INPUT).data))
  } finally {
    bitmap.close()
  }
}
