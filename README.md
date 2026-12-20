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
| AI判定（検証中） | ONNX Runtime Web（MIT、wasm 約29MB・gzip約7MB） | 判定モデルを端末内で実行（WebGPU または WASM、1スレッド）。検証画面を開いたときだけ読み込む |
| 判定モデル（検証中） | detectra-v1（MIT、44MB）、imdet pe_tiny（Apache-2.0、12.5MB） | `public/models/` に同梱し、同じ公開場所から取得（SHA-256 を確認）。ライセンスと NOTICE を同梱 |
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

## AI判定の検証（第5段階）

設定 →「AI判定の検証画面を開く」（`#/ai-lab`）。自分で用意した試験用画像を「実写 / AI編集 / AI生成」に分けて選び、次を比べる。結果は保存せず、画面を離れると消える。

- AI編集の記録：IPTC DigitalSourceType（trainedAlgorithmicMedia など）と C2PA の有無
- detectra-v1：短辺440→中央384、ImageNet正規化、sigmoid、しきい値0.65
- pe_tiny：短辺256→中央256、0〜1、softmax の fake、しきい値0.5

PC の Python 版（onnxruntime + Pillow）と同じ画像で比べ、確率の差は数ポイント以内（縮小方法の違い）だった。

モデルファイルと wasm は Service Worker のプリキャッシュに入れない（オフラインでは検証画面のみ使えない）。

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
