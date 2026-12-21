# 写真確認支援アプリ

教員が提出写真を確認するための支援PWAです。仕様は別途の資料（SPEC.md / ROADMAP.md）に従います。

現在は **第4段階（一時データのライフサイクル）** です。第3段階の基本検査に加えて、起動時の中断記録、設定画面の「保存領域の確認」、写真の取り扱いの自動チェックを行います。取り込み確定後に、EXIF・画像の基本情報・SHA-256・pHash を端末内で1枚ずつ自動計算し、端末内の過去の記録と比べて同一・類似の候補を表示します。位置情報は「あり/なし」だけを保存し、緯度・経度は取り込み中にだけ表示します。

## 採用技術

| 項目 | 採用 | 理由 |
| --- | --- | --- |
| フロントエンド | React 19 + TypeScript | 仕様書の方針。情報・保守が豊富 |
| ビルド | Vite 8 | 起動・ビルドが速く、LAN公開・HTTPSの設定が簡単 |
| PWA | vite-plugin-pwa 2（Workbox, MIT） | Manifest と Service Worker を生成。キャッシュ対象を明示的に限定できる |
| Lint | oxlint | Vite標準テンプレートの構成 |
| IndexedDB | idb 8（ISC、約1.5KB） | 小さく、DBのバージョン管理（upgrade）を扱える |
| 画面の切り替え | 自作（`#/` 付きURL） | 6画面なら十分。GitHub Pagesで再読み込みしても404にならない |
| HEIC/HEIF | libheif-js（LGPL-3.0、約2MB・gzip約730KB） | Android Chrome は HEIC を開けないため端末内で変換。HEICを選んだときだけ読み込む。改変せずに利用し、ライセンス全文を `public/licenses/` に同梱 |
| EXIF | ExifReader（MPL-2.0、gzip約50KB） | 更新が続いていて、JPEG・HEIC・PNG・WebP に対応 |
| 文字読み取り | tesseract.js 7・tesseract.js-core（Apache-2.0）、日本語 tessdata_best_int（約2MB） | 看板の文字を端末内で読む。`npm run build` / `dev` の前に `public/ocr/` へコピーし、同じ公開場所から読み込む（外部の配信サイトは使わない）。プリキャッシュ対象外 |
| SHA-256 / pHash | Web Crypto / 自作 | 追加ライブラリなし |
| テスト | Vitest + fake-indexeddb（開発時のみ） | Viteと同じ設定で動き、IndexedDBをNode上で試せる |

Service Worker がキャッシュするのは、ビルド済みのアプリ資材（HTML・JS・CSS・アイコン）だけです。実行時キャッシュは設定していないため、提出写真はキャッシュされません。

## 必要な環境（Windows PC）

- Node.js LTS（v24 または v26）。Vite 8 は Node 20.19 以上 / 22.12 以上が必要です
- Git
- mkcert（LAN内HTTPSを使う場合）

## 起動方法

```powershell
git clone https://github.com/<アカウント名>/photo-check-app.git
cd photo-check-app
npm install
npm run dev
```

表示される `Network: http://192.168.x.x:5173/` が、同じWi-Fiにつないだ Galaxy の Chrome で開くURLです。

初回起動時に Windows ファイアウォールの確認が出たら、**プライベートネットワーク** で許可してください。PCのWi-Fiのネットワークプロファイルが「パブリック」だとつながらないことがあります。

### テスト

```powershell
npm test              # DB・画面切り替え・集計のテスト
npm run build
npm run check:sw      # Service Worker がアプリ資材以外をキャッシュしないことの確認
npm run check:privacy # Object URL・Web Storage・Cache 書き込み・通信などのコードが src に無いことの確認
```

### 本番ビルドとPWAの確認

```powershell
npm run build
npm run preview
```

`Network: ...:4173/` を Galaxy で開きます。Service Worker と PWAのインストールは、この本番ビルドで確認します（開発サーバーでは Service Worker を動かしません）。

## 公開版（GitHub Pages）

`main` に push すると GitHub Actions がビルドし、`https://tanakatarou19.github.io/photo-check-app/` に公開します。PWAのインストール、Service Worker、SHA-256 は、HTTPS の公開版で確認します。

- 公開されるのはアプリのファイルだけです。写真は端末のブラウザ内で処理し、どこにも送信しません。
- リポジトリは公開です。**生徒の写真・試験用の実画像・学校や生徒が分かる情報は、コード・資料・コミットメッセージに含めないでください。**

## （任意）LAN内HTTPS

`http://192.168.x.x` で開いたページは安全な接続とみなされないため、PWAのインストール、Service Worker、Web Crypto（SHA-256）が使えません。PC内で作った証明書で HTTPS にします。

1. mkcert を入れて、ルート証明書を作ります。
   ```powershell
   winget install FiloSottile.mkcert
   mkcert -install
   ```
2. PCのIPアドレス（`ipconfig` の IPv4 アドレス）を指定して証明書を作ります。
   ```powershell
   mkdir certs
   mkcert -cert-file certs/dev-cert.pem -key-file certs/dev-key.pem localhost 192.168.x.x
   ```
   `certs/` があると `npm run dev` と `npm run preview` は自動で HTTPS になります。
3. `mkcert -CAROOT` で表示されるフォルダの **`rootCA.pem` だけ** を Galaxy に送り、
   「設定 → セキュリティとプライバシー → その他のセキュリティ設定 → 端末のストレージからインストール → CA証明書」で入れます。
   - `rootCA-key.pem` は絶対に送らない・共有しないでください。
   - 確認が終わったら、同じ画面の「ユーザー証明書」から削除できます。
4. Galaxy の Chrome で `https://192.168.x.x:5173/`（または `:4173`）を開きます。

PCのIPアドレスが変わった場合は、手順2をやり直してください。`certs/` と `*.pem` は Git に含めません。

## 類似画像のしきい値（実測）

pHash の違い（0〜64）が **10 以下** を「類似候補」としています（`src/checks/compare.ts`）。試験用に生成した画像（実写ではありません）での実測値は次のとおりです（PC版Chrome、2026-12-20）。

| 元の写真との関係 | 違い |
| --- | --- |
| 同じファイル | 0（SHA-256 も一致） |
| 50%・25%に縮小、PNG・HEIC に変換、ぼかし | 0 |
| 再圧縮（画質50 / 20） | 0 / 2 |
| 明るさ +20% | 4 |
| 一部を塗りつぶし | 6 |
| 周囲を 5% / 10% / 20% トリミング | 6 / 8 / 14（20%は候補にならない） |
| 90度回転 | 26（候補にならない） |
| 別の写真どうし | 14〜36 |

実際の写真、とくに同じ場所で続けて撮った写真では、別の写真でも違いが小さくなることがあります。実写で確かめてから調整します。

## AI判定（第5段階の結果）

写真に書き込まれた AI 編集・生成の記録（IPTC DigitalSourceType、C2PA）の有無を、基本検査と同時に読み取る（`src/checks/aiMeta.ts`、通信なし）。試験では AI 画像すべてで記録が見つかり、実写では0件だったが、スクリーンショットや LINE 通常画質では記録が消える。記録がなくても AI 不使用とは言えない。

端末内の判定モデル2種（detectra-v1、imdet pe_tiny）を ONNX Runtime Web で試したが、AI 画像10枚のうち検出は0枚・2枚で精度不足のため搭載しない。

## 訪問先照合

取り込み画面の「訪問先照合を実行」（セッション中のみ、先生が押したときだけ）。結果の要約・使った記事と画像の出典URL・取得日時を保存し、読み取った文字は保存しない。

- 公開情報：日本語版 Wikipedia の API（`origin=*` の匿名 CORS）。記事・座標・記事内の写真（JPEG/PNG、最大20枚、縮小版）と、ライセンス・作者・出典URL・取得日時
- 外部へ送るのは訪問先の名前（検索語）と画像ファイル名だけ。fetch は `src/visit/wiki.ts` に限り、送り先を ja.wikipedia.org・thumb/upload.wikimedia.org に限定（`check:privacy` とテストで確認）
- 流用チェック：公開画像と提出写真の pHash の違いが 10 以下なら「流用の可能性」
- 看板の文字：読み取った文字に訪問先名（6割以上の連続一致で「一部」）があるか

## 写真の一時データ

- 写真（File）と縮小プレビュー（ImageBitmap）はメモリ上だけに置き、IndexedDB・キャッシュ・Web Storage・OPFS には保存しません。Object URL も作りません。
- 取り込みセッションの終了・キャンセル・関係のない画面への移動で参照を外し、プレビューを `close()` します。
- 検査の途中でアプリが終了した写真は、次の起動時に「中断」と記録します。
- ブラウザや OS のメモリ・一時領域から完全に消去されたことまでは保証できません。端末のダウンロードフォルダの元写真は別途削除が必要です。

## 画面

| URL | 画面 |
| --- | --- |
| `#/` | ホーム（件数の集計） |
| `#/import` | 新しい取り込み（グループ・訪問先・訪問日、写真の複数選択） |
| `#/sessions` | 提出・解析一覧 |
| `#/sessions/<id>` | 取り込み結果・写真一覧 |
| `#/photos/<id>` | 写真詳細（第1段階は仮データの表示のみ） |
| `#/history` | 履歴・集計 |
| `#/settings` | 設定・データ管理（仮データの作成・更新・削除、全削除、環境） |
