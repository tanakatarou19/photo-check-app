# 写真確認支援アプリ

教員が提出写真を確認するための支援PWAです。仕様は別途の資料（SPEC.md / ROADMAP.md）に従います。

現在は **第2段階（グループ登録・写真の手動読み込み）** です。グループ・訪問先・訪問日を指定して写真を複数選び、取り込み結果（ファイル名・形式・サイズ）を保存できます。写真本体はメモリ上だけで扱い、セッション終了・キャンセル・画面移動で破棄します。EXIF・ハッシュ等の検査は未実装です。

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
