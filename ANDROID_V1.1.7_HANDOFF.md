# Kaimono Clock Android v1.1.7 引き継ぎ

## 作業場所

- リポジトリ: `C:\Users\yoko_dev\Desktop\for_codex\nsp-ver3.2-app`
- ブランチ: `feature/android-local-first`
- 変更は未コミット。既存のWeb版HTML原本は変更していない。

## 実装済み

- Android用バンドルを許可リスト方式に変更。
- APK/AABから`debug.html`、`store.html`、広告・共有スクリプト、特殊ログイン情報を除外。
- releaseを`debuggable=false`、R8・リソース縮小・署名付きに変更。
- `usesCleartextTraffic=false`を確認。
- debug/releaseでWebViewデバッグとCapacitorログを分離する定数を追加。
- 初回月予算設定と「あとで設定する」を追加。
- 未設定時の5万円表示を廃止し「予算を設定」「予算未設定」と表示。
- 保存・同期とテーマ変更をメニュー内設定へ移動。
- 保存状態、最終同期、未同期有無を表示。
- 端末データのクラウド送信は明示操作のみ。
- 繰り返し購入をAndroid版のみ折りたたみ表示。
- レシートOCRを読み取り開始時の遅延読み込みへ変更。
- Androidホームへ「買い物の予定、割引、生活費をまとめて管理」を追加。

## 確認済み

- `npm.cmd run test:android-local`: 成功。
- `npm.cmd run android:build:release`: 成功。
- release APKに`application-debuggable`なし。
- APK署名v2/v3検証成功。
- APK展開検査で管理画面、広告・共有スクリプト、テスト認証情報なし。
- Androidエミュレーターで以下を確認。
  - 初回予算設定とスキップ
  - 3ページをアカウントなしで利用可能
  - 買い物メモ追加、再読み込み後の保持
  - バックグラウンド復帰、画面寸法変更後の保持
  - 端末保存とクラウド保存の切替後も端末データを保持
  - 360px相当で3ページとも横スクロール0
  - 広告・共有UIなし
  - 登録地点の選択では位置権限を要求しない
  - 現在地検索時だけ位置権限を要求
  - 位置情報拒否後の案内表示
  - 初回起動時はカメラ・位置情報とも未許可

## 成果物

- APK: `android\app\build\outputs\apk\release\app-release.apk`
- AAB: `android\app\build\outputs\bundle\release\app-release.aab`
- 署名鍵: `android\release-signing\kaimono-clock-upload.jks`
- 署名設定: `android\keystore.properties`
- 鍵と設定はGit管理対象外。公開前に安全な場所へバックアップすること。

## 残件（優先順）

1. 製品版Android実機でrelease APKをインストールし、WebView検査が無効なことを確認する。
   - エミュレーターは`userdebug`、`ro.debuggable=1`のため、release設定がfalseでもOS側の検査ソケットが残った。
   - 生成済み`BuildConfig.java`では`ENABLE_WEBVIEW_DEBUGGING=false`を確認済み。
2. 実際のSupabaseテストアカウントで、同じ端末データを2回クラウド保存し重複しないことを確認する。
3. クラウド保存後、端末保存への切替・ログアウト・再ログインを行い、クラウドデータが削除されないことを確認する。
4. Android実機でレシート撮影を開始し、カメラ権限拒否時の挙動と案内を確認する。
5. 署名鍵をバックアップした後、変更をレビューしてコミット・pushする。

## 再開時のコマンド

```powershell
cd C:\Users\yoko_dev\Desktop\for_codex\nsp-ver3.2-app
npm.cmd run test:android-local
$env:JAVA_HOME='C:\Program Files\Microsoft\jdk-21.0.11.10-hotspot'
$env:Path="$env:JAVA_HOME\bin;$env:Path"
npm.cmd run android:build:release
```

## 注意

- Web版の共有、店舗、広告、デバッグ機能は削除しないこと。
- Android専用変換・バンドル処理でのみ除外すること。
- 実DBテストでは既存ユーザーデータを削除しないこと。
- テストで作成した一時画像は作業後に削除すること。

## 2026-07-14 23:11 追加確認

- 明示的なゴール使用量制限は設定されていなかった。
- `npm.cmd run test:android-local`: 成功。
- 実DBテストで、`nsp_household_shopping_items.id`がUUID型であることを確認。非UUIDの端末内IDをそのまま送ると400になるため、Androidアップロード時に非UUIDを安定したUUIDへ変換する修正を追加。
- UUID行を実DBへ2回POSTし、`UPSERT_ROWS=1`を確認。テスト行は削除し、`AFTER_CLEANUP=0`を確認。
- 修正後にrelease APK/AABを再ビルド済み。
- 再ビルド後の確認:
  - release APKに`application-debuggable`なし。
  - `usesCleartextTraffic=false`。
  - APK署名v2/v3検証成功。
  - APK展開検査で管理画面、広告・共有スクリプト、テスト認証情報なし。
- エミュレーター再起動を試したが、この回ではADB接続まで進まず基本操作再テストは未実施。前回のエミュレーター確認結果は上記「確認済み」の通り。

## 2026-07-14 時点の残件

1. 製品版Android実機でrelease APKをインストールし、WebView検査が無効なことを確認する。
2. Android実機でレシート撮影を開始し、カメラ権限拒否時の挙動と案内を確認する。
3. 実機または安定起動したエミュレーターで、再ビルド後のAPKの買い物メモ・割引メモ・家計簿の基本操作を再確認する。
4. 署名鍵を安全な場所へバックアップした後、変更をレビューしてコミット・pushする。

## 2026-08-28 00:48 追加確認

- 明示的なゴール使用量制限は設定されていなかった。
- 作業ブランチは`feature/android-local-first`、変更は未コミットのまま。
- `npm.cmd run test:android-local`: 成功。
- `git diff --check`: CRLF警告のみ。実際の空白エラーなし。
- release APKの確認:
  - `aapt dump badging`で`application-debuggable`なし。
  - `AndroidManifest.xml`上の`usesCleartextTraffic=false`を確認。
  - `apksigner verify --verbose`でv2/v3署名検証成功。
  - APK展開検査で`debug.html`、`store.html`、広告・共有スクリプト、テスト認証情報なし。
- ADB/エミュレーター:
  - `Kaimono_Release_API_36`の起動を試したが、今回も`adb wait-for-device`が60秒で戻らなかった。
  - `adb kill-server`で待機プロセスを終了済み。
  - 今回の再ビルド後APKのエミュレーター基本操作再確認は未実施。

## 2026-09-03 15:21 追加確認

- 家計簿カレンダーで今日の日付を分かりやすくするため、`.day-cell.is-today`に控えめな背景色と内側の枠を追加。
- `cool`、`warm`、`white-blue`それぞれに今日表示用のテーマ変数を追加し、テーマ全体から浮きすぎない濃さに調整。
- Edge headlessでスマホ幅390pxの家計簿ページを確認。今日セルが通常日より少し濃く表示され、選択状態ほど強くなりすぎないことを確認。確認用画像は削除済み。
- `npm.cmd run test:android-local`: 成功。
- `git diff --check`: CRLF警告のみ。実際の空白エラーなし。
- release APK/AABを再ビルド済み。
- 再ビルド後の確認:
  - release APKに`application-debuggable`なし。
  - `usesCleartextTraffic=false`。
  - APK署名v2/v3検証成功。
  - APK展開検査で管理画面、広告・共有スクリプト、テスト認証情報なし。

## 2026-12-14 QR共有・OTA更新（ブランチ feature/qr-share-ota）

設計思想（ローカル完結、外部サービス最小、ユーザーデータをDBに置かない）に沿って、
割引共有と更新配布をサーバーなしで回る形に実装した。知らないユーザーへの自動配信は対象外で、
共有範囲は知り合い／校内グループを想定する。

### 目標1: QR・リンク・ファイルによる割引共有＋グループ

- `share-core.js`: 共有ペイロードのコア。店名・商品名・価格・割引日のみを共有し、
  個人情報・店舗ラベル・メモは含めない。グループ鍵（AES-GCM）で暗号化・認証する。
  招待（グループID＋鍵）はQR／リンク／ファイルで渡す。招待はパスワードと同等の扱い。
- `qr-share-ui.js`: 割引一覧画面に共有パネルを追加。グループ作成・招待表示、
  1件共有／選択まとめ共有、QR表示、リンクコピー・共有シート・ファイル保存、
  カメラQR読み取り（BarcodeDetector優先、無ければ同梱jsQR）、QR画像・ファイル・
  貼り付け・リンクフラグメントからの取り込みに対応。
- 受信データは端末内（localStorage）にだけ保存し、重複はハッシュで排除、
  期限切れ（単発・期間限定で日付経過）は自動削除。受信した情報は転送（再共有）できる。
- QR生成（qrcode-generator 2.0.4, MIT）とデコード（jsQR 1.4.0, Apache-2.0）は
  `vendor/` に同梱し、外部CDNに依存しない。ライセンス表記は各ファイルと
  `vendor/jsQR-LICENSE.txt` に残した。
- Androidローカルファースト版バンドルにも共有機能を含めた
  （`scripts/build-android-web.cjs` でコピー）。広告・店舗・デバッグ除外は維持。
- debug APKビルドは未実施。Android SDKがメインアカウント配下にあり、作業用アカウントからは
  SDK location not found で失敗した。プラグイン登録自体は `cap sync` で確認済み
  （@capacitor/app と @capgo/capacitor-updater を検出）。
- テスト: `npm.cmd run test:share`（暗号化往復・別グループ復号不可・リンク往復・
  重複排除・期限切れ・転送・期限切れ削除）と `npm.cmd run test:android-local` が成功。
  `npm.cmd test` で両方実行できる。

### 目標2: 静的ファイル配布によるOTA更新

- `@capgo/capacitor-updater` 8.54.3（Capacitor 8対応）を手動モードで組み込んだ。
  `capacitor.config.json` で `autoUpdate: false`、統計・チャンネルURLは空。
  Capgoクラウドは使わない。
- `ota-update.js`: 起動時に `notifyAppReady()`（失敗バンドルの自動ロールバック用）を呼び、
  静的マニフェストを確認して新版があればzipをダウンロードし、プラグインが
  SHA-256を検証してから次回起動時に適用する。確認は6時間に1回まで。
  マニフェストURLはこのファイル冒頭の `MANIFEST_URL` 1か所で管理する。
- `scripts/build-ota-bundle.cjs`（`npm.cmd run ota:bundle`）: Android用wwwを再生成し、
  `ota/bundle-<version>.zip` と `ota/manifest.json`（version / url / sha256）を生成する。
- 置き場所: GitHub Pagesが稼働していることを確認済み
  （`https://cangtaihengchuan-bit.github.io/nsp-ver3.2-app/` が200）。
  マニフェストURLは `.../ota/manifest.json` を想定。ただしPagesが配信するブランチに
  `ota/` が入るまでは404になるため、その間アプリ側は静かにスキップする。
  公開手順は、版数を上げて `ota:bundle` を実行し、`ota/` をPages配信ブランチへ入れること。
- SHA-256はマニフェストとの一致確認であり署名ではない。マニフェスト／バンドルの
  署名は、鍵の保管方針を決めてから実装する残件。署名鍵の新規作成はしていない。

### 残件

1. プラグイン入りのAPKを実機へ1回入れ直し、QR共有（招待・共有・読み取り）と
   OTA（旧版→新版の適用、失敗時ロールバック）を実機確認する。
2. OTAマニフェスト／バンドルの署名と鍵保管の方針決定。
3. Pages配信ブランチへの `ota/` 反映（マージ判断）と、版数運用（package.jsonのversionを
   上げてから `ota:bundle`）の定着。
4. Supabaseは任意のバックアップ・同期として残すか、データを取り出して撤去するかの判断。
5. 従来残件: 製品版実機でのrelease APK確認（WebView検査無効・カメラ権限拒否時の挙動）。
