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
