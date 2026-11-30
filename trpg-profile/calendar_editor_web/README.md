# 卓予定カレンダー Web編集版

このREADMEは、CloudflareやGitHubに慣れていなくても、所有者用の編集画面を最初から公開し、実際に保存できるところまで進められるように書いた手順書です。

編集画面は一般公開しません。初回認証をCloudflare Accessで行い、その後はPages Functionsが署名付きの長期Cookieを検証します。保存処理はCloudflare Pages FunctionsからGitHubへ行います。

## 最初に知っておくこと

### 完成後の構成

このリポジトリには、用途が違う2つのWebサイトがあります。

| サイト | 利用者 | 役割 |
| --- | --- | --- |
| 既存の公開Pages | 誰でも閲覧可能 | calendar.htmlで卓予定を見る |
| 新しい編集用Pages | 所有者だけ | calendar.jsonを編集してGitHubへ保存する |

編集用Pagesを作るとき、既存の公開Pagesプロジェクトの設定は変更しません。Cloudflare Dashboardで、同じGitHubリポジトリから別のPagesプロジェクトを1つ追加します。

### 保存の流れ

1. 所有者が編集用URLを開く。
2. このブラウザーに有効な所有者Cookieがなければ、Cloudflare Accessが初回ログインを求める。
3. 許可されたメールアドレスなら、365日有効の所有者Cookieを発行して編集画面を開く。
4. 編集画面がPages Functionへ読込を依頼する。
5. FunctionがGitHubの calendar-data ブランチから trpg-profile/data/calendar.json を取得する。
6. 画面内で編集し、「GitHubへ保存」を押す。
7. Functionが calendar-data ブランチへ新しいコミットを作る。
8. 公開 calendar.html を再読み込みし、専用ブランチのJSONから変更を表示する。

予定・月メモの保存先は `calendar-data`、プロフィールと編集サイトのソースは `main` です。Web保存だけでは `main` が進まないため、ローカルのプロフィール更新前に予定をFetch／Pullする必要はありません。保存コミットには `[skip ci]` を付け、Pagesの再デプロイを省略します。公開ページは専用ブランチのJSONを直接取得します。

### 安全のための仕組み

- GitHubトークンはCloudflareのSecretにだけ保存し、ブラウザへ渡しません。
- Cloudflare Accessは `/auth/bootstrap` だけを保護し、初回認証時にFunctionでもJWTの署名、issuer、audience、有効期限、メールアドレスを検証します。
- 初回認証後は、GitHub tokenから用途を分離して導出した鍵で署名する365日Cookieを使います。Cookieは有効な状態で利用すると24時間ごとに期限を365日後へ更新します。
- Cookieはホスト限定の `__Host-` 名、`Secure`、`HttpOnly`、`SameSite=Strict` を使用し、ブラウザーのJavaScriptから読み取れないようにします。初回認証直後は同一サイトの完了ページを一度表示してから編集画面へ移動し、Strict Cookieを最初の画面要求から確実に送信します。
- 全ページとAPIの前でFunction middlewareが所有者Cookieを検証します。未認証の画面は初回認証へ転送し、未認証のAPIは拒否します。
- APIは同一サイトからのリクエストだけを受け付けます。
- 読み込んだ時点のGitHub blob SHAと保存直前のSHAが違う場合は、他の更新を上書きせず409エラーにします。
- 認証設定が不足している状態では、編集画面を公開せずエラーで停止するfail-closed構成です。

## 作業前チェック

次のものを用意します。

- GitHubの対象リポジトリを管理できるアカウント
- Cloudflareアカウント
- Cloudflare Zero Trust Free plan
- Cloudflare Zero Trustで利用できるログイン方法
- 編集を許可する自分のメールアドレス
- Node.js 20以上とnpm（ローカル確認をする場合）

設定中に何度も使う値を、先にメモしておくと迷いません。

| 項目 | このプロジェクトの値 |
| --- | --- |
| GitHub所有者 | raindex9630 |
| GitHubリポジトリ | trpg-profile |
| ソースの本番ブランチ | main |
| 予定・月メモの保存ブランチ | calendar-data |
| GitHub上のJSONパス | trpg-profile/data/calendar.json |
| CloudflareのRoot directory | trpg-profile/calendar_editor_web |
| Build output directory | public |
| 編集用Pagesプロジェクト名 | 自分で決める。例: trpg-calendar-editor |
| 許可メールアドレス | 自分のメールアドレス |
| Access team domain | 設定途中で確認する |
| Production用Access AUD | 設定途中で確認する |
| Preview用Access AUD | 設定途中で確認する |

GitHub連携時にCloudflareが trpg-profile フォルダ内をリポジトリルートとして表示する場合だけ、Root directoryは calendar_editor_web になります。通常、このリポジトリの現在の配置では trpg-profile/calendar_editor_web です。

### 予定データの準備

既存の `calendar-data` ブランチにある `trpg-profile/data/calendar.json` を使用します。新しく同じ構成を用意する場合は、GitHubで `calendar-data` ブランチを作り、そのパスへversion 1形式のJSONを配置します。初回コミットのメッセージも `[skip ci]` から始めます。公開 `calendar.js` のJSON取得先は、このリポジトリの `calendar-data` ブランチです。

## 1. 先にローカルで画面を確認する

この作業はCloudflareやGitHubを変更しません。PowerShellで次を実行します。

~~~powershell
cd C:\Users\raindex963\Documents\GitHub\trpg-profile\trpg-profile\calendar_editor_web
npm install
npm test
npm run preview
~~~

ブラウザで次を開きます。

~~~text
http://127.0.0.1:8788
~~~

確認すること:

- 通常時は閲覧用と同じ月間カレンダーが全面表示される。
- 年月・月移動ボタン・凡例は中央3段、最終更新日時は右上に表示される。PCの文字サイズ、種別色、土日祝の色、枠と月メモの寸法は公開閲覧画面に合わせている。
- ローカル確認用の data/calendar.json があればその予定、なければ calendar-data ブランチの予定が見える。
- カレンダー上でホイールを1段回すごとに、待ち時間なく1か月ずつ連続して移動する。大きく回した入力では入力量に応じて複数月を移動する。
- 「＋ セッション追加」で左編集パネルが開き、カレンダーが右へ縮小される。
- 新規追加で最後の日付の選択を外すと左編集パネルが閉じる。名前・時刻などを入力済みの場合は破棄確認が表示され、キャンセルすると日付と入力内容が維持される。
- 小さい画面では編集パネルとカレンダーが縦に並び、横スクロールが出ない。
- 月メモへポインターまたはキーボードフォーカスを合わせ、「月メモを編集」を押す。タッチ環境では編集ボタンが常に表示される。
- 複数日選択、日程ごとの時間編集、キャンセル、Undo、Redo、JSON退避を試せる。

このプレビューで「GitHubへ保存」を押しても、保存先はプレビューサーバーのメモリだけです。実ファイルもGitHubも変更しません。サーバーを止めると変更は消えます。終了するときはPowerShellで Ctrl+C を押します。

### Wranglerのローカル起動について

Pages Functions自体は次で起動できます。

~~~powershell
Copy-Item .dev.vars.example .dev.vars
# .dev.varsへローカル検証用の実値を入力
npm run dev
~~~

ただし、全ページに適用されるmiddlewareが実際のCloudflare Access JWTを要求します。通常のlocalhostにはAccess JWTがないため、認証エラーになるのが正常です。

- 画面操作の確認: npm run preview
- JWT、API、SHA競合の確認: npm test
- 本番の結合確認: Accessを設定したデプロイ先

.dev.vars はGit対象外です。実トークンを .dev.vars.example やソースへ書かないでください。

## 2. GitHubの保存用トークンを作る

GitHubで、対象リポジトリと権限を限定したfine-grained personal access tokenを作成します。

1. GitHubへログインする。
2. 右上のプロフィール画像から Settings を開く。
3. 左メニューの一番下付近にある Developer settings を開く。
4. Personal access tokens を開く。
5. Fine-grained tokens を開く。
6. Generate new token を押す。
7. 必要ならGitHubのパスワードや2段階認証を入力する。
8. Token nameへ用途が分かる名前を入れる。例: Cloudflare calendar editor
9. Expirationは No expiration を選ぶ。この運用では定期的なトークン交換を行わない。
10. Resource ownerで raindex9630 を選ぶ。
11. Repository accessで Only select repositories を選ぶ。
12. Select repositoriesから trpg-profile だけを選ぶ。
13. Permissions欄で Repositories タブが選ばれていることを確認する。
14. 右上の「＋ Add permissions」を押す。
15. 表示された権限一覧から Contents を選ぶ。
16. 追加されたContentsのAccessを Read and write にする。
17. Repositoriesの横の件数が2になっていることを確認する。内訳は、自分で追加した Contents（Read and write）と、GitHubが必須権限として自動追加する Metadata（Read-only）。
18. Accountタブには何も追加しない。
19. Generate token を押す。
20. 表示されたトークンを一時的に安全な場所へコピーする。

トークンはこの画面を離れると再表示できません。README、ソース、チャット、スクリーンショットには貼らず、後述のCloudflare Secretへ直接登録します。

No expirationを選ぶため、期限による定期交換は不要です。ただし、トークンの漏えいが疑われる場合、GitHubアカウントやリポジトリの管理方針が変わった場合は、「10. トークンの交換と漏えい時の対応」の手順で古いトークンをRevokeし、新しいトークンへ交換してください。

GitHub公式:

- [Fine-grained personal access tokenの作成と管理](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)
- [Contents APIの必要権限](https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents)

## 3. 編集用Cloudflare Pagesを作る

この手順は、編集版のファイルがGitHubの対象ブランチへpush済みであることを前提にします。

1. [Cloudflare Dashboard](https://dash.cloudflare.com/)へログインする。
2. Workers & Pages を開く。
3. Create application を押す。
4. 「Make something new」画面の一番下にある Continue to Pages を押す。
5. Pagesの「Get started」画面で「Import an existing Git repository」の Get started を押す。
6. GitHub account欄で raindex9630 が選択され、リポジトリ一覧が表示されていることを確認する。
7. リポジトリ一覧の trpg-profile を押す。
8. Begin setup または選択後の設定ボタンを押す。
9. Project nameへ既存の公開Pagesとは別の名前を入れる。例: trpg-calendar-editor
10. Production branchで main を選ぶ。
11. Build settingsを次のように設定する。

| Cloudflareの項目 | 入力値 |
| --- | --- |
| Framework preset | None |
| Build command | exit 0 |
| Build output directory | public |
| Root directory（Advanced） | trpg-profile/calendar_editor_web |

12. Save and Deploy を押す。

Build commandの exit 0 は、ビルド工程のない静的サイトでPages Functionsを利用するための設定です。FunctionsはRoot directory直下の functions フォルダから自動検出されます。

Cloudflareの新しい作成画面では「Pages」タブが表示されず、Pagesが「legacy Pages workflow」と表記されています。このプロジェクトは pages_build_output_dir と functions フォルダを使用するCloudflare Pages用の構成なので、Continue to Pagesを選びます。その次の画面では、以前の「Connect to Git」に相当する項目が「Import an existing Git repository」と表示されます。

初回デプロイ直後は、まだ認証用環境変数がないため、URLを開いても「認証設定が不足しています」と表示されます。これは編集画面を無防備に公開しないための正常な状態です。

Cloudflare公式:

- [Git integrationでPagesを作成する](https://developers.cloudflare.com/pages/get-started/git-integration/)
- [PagesのBuild configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/)
- [ビルド不要の静的サイトをデプロイする](https://developers.cloudflare.com/pages/framework-guides/deploy-anything/)

## 4. Cloudflare Accessで初回認証を保護する

ここが最重要です。Preview URLとProductionの pages.dev URLの `/auth/bootstrap` を保護します。編集画面とAPIはPages Functionsのmiddlewareが長期Cookieで保護します。

### 4-0. Zero Trust Free planを有効にする

Access controls → Applicationsを初めて開いたときに「Finish your account setup」と表示された場合に行います。

1. Choose a planを押す。
2. Zero Trust Free plan（$0 forever）を選ぶ。
3. team nameの入力欄が表示されたら、自分で識別できる英数字の名前を入力する。
4. Cloudflareが求める支払い情報を入力してFree planを有効にする。
5. Access controls → Applicationsへ戻る。

Free planの利用料金は$0です。CloudflareはFree planの有効化時にも支払い情報の登録を求めます。team nameは、後でCF_ACCESS_TEAM_DOMAINへ設定するteam domainの一部になります。

### 4-1. Preview用Access applicationを設定する

1. Cloudflare Dashboardの Workers & Pages を開く。
2. 作成した編集用Pagesプロジェクトを選ぶ。
3. Settings を開く。
4. General 内の Preview access 行を確認する。
5. 右端の Restrict previews を押す。
6. Preview access 行の右端に表示された Manage を押す。
7. Application detailsのDestinationsで、`*.trpg-calendar-editor.pages.dev` のPathへ `auth/bootstrap` と入力する。
8. Saveを押す。

Pagesのこの機能はPreview deployment用のapplicationを作成します。Pathを空欄にするとサイト全体がAccessの最大セッション期間に制限されるため、`auth/bootstrap` を設定します。Productionの project-name.pages.dev は、この操作だけでは保護されません。

### 4-2. Production用Access applicationを作る

手順4-1のManageを押すと、Preview用applicationのApplication details画面が開きます。Pagesが自動作成したPublic hostnamesは固定表示されます。このapplicationはPreview用として維持し、Production用を追加します。

1. 画面右下の Cancel を押す。
2. 画面上部の Applications を押して一覧へ戻る。
3. Create new applicationを押す。
4. Self-hosted and privateを選ぶ。
5. Application nameへ trpg-calendar-editor-production と入力する。
6. Add public hostnameを押す。
7. Productionのホスト名 trpg-calendar-editor.pages.dev を入力し、Pathへ `auth/bootstrap` と入力する。
8. 所有者のメールアドレスを許可するAllow policyを設定する。
9. CreateまたはSaveを押す。

最後にApplications一覧へ、次の2つがあることを確認します。

- Productionの `project-name.pages.dev/auth/bootstrap` を保護するapplication
- Previewの `*.project-name.pages.dev/auth/bootstrap` を保護するapplication

カスタムドメインを編集サイトへ追加した場合、そのドメイン用のSelf-hosted applicationも別途必要です。

Cloudflare公式:

- [PagesのPreview deployment access](https://developers.cloudflare.com/pages/configuration/preview-deployments/)
- [Production pages.devもAccessで保護する手順](https://developers.cloudflare.com/pages/platform/known-issues/#enable-access-on-your-pagesdev-domain)

### 4-3. 許可するメールアドレスを1件だけにする

Production用とPreview用の両方で行います。

1. Zero Trust Dashboardの Access controls → Applications を開く。
2. 対象applicationを選ぶ。
3. Policiesを開く。
4. Add a policy、または既存policyのEditを押す。
5. Action / Decisionを Allow にする。
6. Includeルールで Emails を選ぶ。
7. 所有者のメールアドレスを入力する。
8. Everyone、Emails ending in、Bypassなど、範囲が広いルールが残っていないことを確認する。
9. 保存する。
10. もう一方のapplicationにも同じ設定を行う。

ログイン方法がまだない場合は、Zero Trustの Settings → Authentication でOne-time PINや利用するIdentity Providerを有効にします。

### 4-4. team domainとAUDを控える

環境変数へ入れるため、次の3つを控えます。

#### Access team domain

Accessログイン画面へ移動したときのホスト名が team-name.cloudflareaccess.com です。環境変数には次の形で入力します。

~~~text
https://team-name.cloudflareaccess.com
~~~

末尾のスラッシュは付けません。

#### Production用AUD

1. Access controls → Applications でProduction用applicationを開く。
2. Configure → Additional settings を開く。
3. Application Audience (AUD) Tag をコピーする。

#### Preview用AUD

同じ手順でPreview用applicationのAUDをコピーします。

ProductionとPreviewは別applicationなので、通常はAUDも別です。次の手順で、Cloudflare PagesのProduction環境とPreview環境へ別々に設定します。

Cloudflare公式:

- [Access JWTの検証項目とAUDの確認場所](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)

## 5. Pagesへ環境変数とSecretを登録する

1. Cloudflare Dashboardの Workers & Pages を開く。
2. 編集用Pagesプロジェクトを選ぶ。
3. Settings を開く。
4. Variables and Secrets を開く。
5. Production環境へ下表の値を追加する。
6. Preview環境へも同じ項目を追加する。

値を追加するとき、GITHUB_TOKENは必ずEncrypt / Secretを選びます。ALLOWED_EMAILも個人情報を画面上で隠したい場合はSecretにします。

### Production環境

| 名前 | 種類 | 値 |
| --- | --- | --- |
| GITHUB_TOKEN | Secret | 手順2で作ったfine-grained token |
| GITHUB_OWNER | Variable | raindex9630 |
| GITHUB_REPO | Variable | trpg-profile |
| GITHUB_CALENDAR_BRANCH | Variable | calendar-data（省略時も同じ） |
| GITHUB_CALENDAR_PATH | Variable | trpg-profile/data/calendar.json |
| CF_ACCESS_TEAM_DOMAIN | Variable | https://team-name.cloudflareaccess.com |
| CF_ACCESS_AUD | Variable | Production用applicationのAUD |
| ALLOWED_EMAIL | Secret推奨 | Access policyで許可した自分のメールアドレス |

### Preview環境

| 名前 | 種類 | 値 |
| --- | --- | --- |
| GITHUB_TOKEN | Secret | 同じfine-grained token |
| GITHUB_OWNER | Variable | raindex9630 |
| GITHUB_REPO | Variable | trpg-profile |
| GITHUB_CALENDAR_BRANCH | Variable | calendar-data（省略時も同じ） |
| GITHUB_CALENDAR_PATH | Variable | trpg-profile/data/calendar.json |
| CF_ACCESS_TEAM_DOMAIN | Variable | Productionと同じteam domain |
| CF_ACCESS_AUD | Variable | Preview用applicationのAUD |
| ALLOWED_EMAIL | Secret推奨 | Productionと同じメールアドレス |

この構成では、Preview URLから保存しても `calendar-data` の同じJSONへ保存します。Previewで実保存する場合も本番予定を更新します。

Previewの保存先を分ける場合は、GitHubに検証専用ブランチとJSONを作り、Preview環境の `GITHUB_CALENDAR_BRANCH` にそのブランチ名を指定します。

既存の `GITHUB_BRANCH=main` は新しい保存処理で参照しません。`GITHUB_CALENDAR_BRANCH` の省略で専用ブランチを使用するため、移行時のCloudflare環境変数の変更は不要です。`GITHUB_CALENDAR_BRANCH=main` は設定エラーとして停止します。

環境変数を保存したら、新しいデプロイに反映させます。

1. Pagesプロジェクトの Deployments を開く。
2. 最新デプロイのメニューから Retry deployment / Redeploy を選ぶ。
3. Productionと、必要なPreview deploymentを再デプロイする。

CloudflareのSecretは、設定後に作られたデプロイで利用できます。古いデプロイを開いたまま確認しないでください。

Cloudflare公式:

- [Pages FunctionsのVariables and Secrets](https://developers.cloudflare.com/pages/functions/bindings/)

## 6. 初回の動作確認

### 6-1. 認証を確認する

1. Productionの編集URLをシークレットウィンドウで開く。
2. `/auth/bootstrap` を経由し、Cloudflare Accessのログイン画面が表示されることを確認する。
3. 許可していないメールアドレスでは入れないことを確認する。
4. ALLOWED_EMAILと同じメールアドレスでログインする。
5. 編集画面が開き、既存予定が表示されることを確認する。
6. ブラウザーを閉じて同じ編集URLを開き直し、再ログインなしで表示されることを確認する。
7. 管理メニューの「このブラウザーからログアウト」でCookieを削除し、もう一度開くと初回認証へ戻ることを確認する。
8. Preview URLでも同じように、最初の1回だけログインが必要なことを確認する。

シークレットウィンドウでProduction URLを開いた瞬間に編集画面やJSONが見える場合は、保存テストへ進まずmiddlewareのデプロイとAccessのPath設定を直してください。

### 6-2. 読込を確認する

画面上部に読込エラーがなく、次を確認します。

- ページ名と説明が表示される。
- 今月のカレンダーが表示される。
- 登録済みセッションと予定が表示される。
- 同じ日に複数予定がある場合、対象の予定カードを直接選べる。

ここでGitHubエラーが出る場合は、GITHUB_TOKEN、GITHUB_OWNER、GITHUB_REPO、GITHUB_CALENDAR_BRANCH、GITHUB_CALENDAR_PATHを確認します。

### 6-3. 実際の保存を確認する

保存テストはGitHubへ本物のコミットを作ります。元へ戻しやすい小さな月メモなどで試してください。

1. カレンダー下の「月メモを編集」を押す。
2. 月メモを少し変更する。
3. 「月メモを保存」を押す。
4. 「GitHubへ保存しました」と表示されることを確認する。
5. GitHubの calendar-data ブランチで trpg-profile/data/calendar.json を開く。
6. 新しいコミットが作られ、updated_atが日本時間で更新されたことを確認する。
7. mainのコミットが保存前と同じことを確認する。
8. 公開サイト https://trpg-profile.pages.dev/calendar.html を再読込し、変更を確認する。

テスト用の文言が不要なら、編集画面で元の内容へ戻してもう一度保存します。GitHub履歴には両方のコミットが残ります。

## 7. 普段の使い方

### 保存動作

左編集パネルの「登録」「変更を保存」、月メモの「月メモを保存」、ページ設定の「ページ設定を保存」は、入力内容をGitHubへ直接保存します。成功メッセージを確認して操作を完了します。

閉じる、キャンセル、Escは、入力内容が変わっている場合に破棄確認を表示します。通信失敗や競合が発生した場合は入力内容を画面へ保持します。

### セッションと日程の違い

- セッション情報: シナリオ名、陣、種別。同じセッションに属するすべての日程へ共通。
- 日程情報: 日付、時間、予備日、補足、終日・昼・夜。選択した日程だけに適用。

左パネルの日程欄で時間、予備日、補足を変更すると、その行の日程だけへ適用されます。カレンダーの日付または予定カードから左パネルを開くと、クリックした日付の日程欄へ即座に移動し、対象の日付セルと日程カードを濃い枠と背景色で強調します。同じセッションの別日をカレンダーから押すと、強調と表示位置がその日へ切り替わります。「全日程に適用」を押すと、入力した時刻または時間帯を表示中の全日程へ適用します。既存セッションへ新しい日程を選ぶと「追加した日程だけに適用」が現れ、既存日程の時刻を維持したまま、未保存の追加日程だけへ一括時刻を設定できます。

### 新しいセッションを作る

1. カレンダー上部の「＋ セッション追加」を押す。
2. 左パネルでシナリオ名、陣、種別を入力する。
3. カレンダーで1日以上の日付を選ぶ。
4. 左パネルの日程ごとに時間、予備日、補足を設定する。
5. 「登録」を押す。
6. GitHubへの保存成功メッセージを確認する。

### 既存セッションへ日程を追加する

1. カレンダーの対象予定カードを押す。
2. 左パネルの「＋ このセッションに日程を追加」を押す。
3. カレンダーで追加日を1日以上選ぶ。
4. 追加日を同じ時刻にする場合は「一括時刻」へ開始・終了時刻を入力し、「追加した日程だけに適用」を押す。
5. 必要に応じて、左パネルの日程ごとに予備日・補足などを設定する。
6. 「変更を保存」を押す。
7. GitHubへの保存成功メッセージを確認する。

### 同じ日の複数予定を編集する

1. カレンダー内の対象予定カードを押す。
2. 左パネルで対象日の日程行を確認する。
3. 日付、時間、予備日、補足を変更する。
4. 「変更を保存」を押す。
5. GitHubへの保存成功メッセージを確認する。

### 日程を移動・削除する

1. カレンダー内の対象予定カードを押す。
2. 左パネルの日程行で日付を変更する。
3. 1日程を削除する場合は、その日程行の「×」を押す。
4. セッション全体を削除する場合は、左下の「セッション削除」を押して確認する。
5. 日程の変更後は「変更を保存」を押す。

### Undo、Redo、JSON退避

- Undo: 画面内で直前に反映した操作を戻す。
- Redo: Undoした操作をやり直す。
- JSON退避: 現在の編集中データをJSONファイルとしてダウンロードする。

UndoやRedoは画面内の編集中データへ適用されます。GitHubへ反映するときは、操作後に「GitHubへ保存」を押します。

## 8. 競合が起きたとき

別のブラウザ、Preview、ローカル管理アプリなどが先にGitHubを更新すると、保存時に409 ConflictまたはSHA_CONFLICTが表示され、保存を停止してGitHubの最新データを保護します。

1. まず「JSON退避」で編集中データをダウンロードする。
2. 画面の案内を読み、「最新版を再読込」を選ぶ。
3. GitHubの最新内容を確認する。
4. 必要な変更をもう一度入力する。
5. 左編集パネルの保存ボタンを押す。

自動マージは行いません。通信失敗や競合が起きても、開いている画面の編集中データは保持します。

## 9. エラー別の確認場所

| 画面やAPIの表示 | 主な原因 | 確認する場所 |
| --- | --- | --- |
| AUTH_CONFIG_ERROR / 認証設定が不足 | Access用変数が未設定 | Pages → Settings → Variables and SecretsのCF_ACCESS_TEAM_DOMAIN、CF_ACCESS_AUD、ALLOWED_EMAIL |
| AUTH_REQUIRED | 所有者CookieとAccess JWTがない | `/auth/bootstrap` のAccess application、ログイン状態 |
| AUTH_INVALID | Cookieの期限切れ・改ざん、またはteam domainかAUDの不一致 | ログアウト後の再ログイン、Production / PreviewのAUD、team domain |
| EMAIL_NOT_ALLOWED | JWTのメールと許可メールが不一致 | Access policyのEmailsとALLOWED_EMAIL |
| GITHUB_CONFIG_ERROR | GitHub用変数が不足または不正 | GITHUB_TOKEN、OWNER、REPO、BRANCH、CALENDAR_PATH |
| GITHUB_AUTH_FAILED | トークンが無効または権限不足 | tokenの期限、Resource owner、対象repo、Contents Read and write |
| GITHUB_FILE_NOT_FOUND | branchかファイルパスが違う | calendar-dataとtrpg-profile/data/calendar.json |
| CALENDAR_JSON_INVALID | GitHub上のJSONが構文エラー | GitHubでcalendar.jsonの直近変更を確認 |
| CALENDAR_DATA_INVALID | JSON形式は読めるがデータ仕様違反 | エラー詳細、タグ、日付、時刻、必須項目 |
| SHA_CONFLICT / HTTP 409 | 読込後に別の更新が入った | JSON退避後に最新版を再読込 |
| ORIGIN_NOT_ALLOWED | 別サイトからAPIを呼んだ | 正式な編集用URLを開いているか |
| GITHUB_UNAVAILABLE / 通信失敗 | GitHub障害または一時的な通信失敗 | 編集内容を保持したまま少し待ち、GitHubの状態を確認 |

環境変数を直したあとは再デプロイが必要です。ブラウザの再読込だけでは、古いデプロイの設定は変わりません。

## 10. トークンの交換と漏えい時の対応

### 通常の期限更新

1. GitHubで同じ最小権限の新しいfine-grained tokenを作る。
2. PagesのProductionとPreviewにあるGITHUB_TOKEN Secretを新しい値へ更新する。
3. ProductionとPreviewを再デプロイする。
4. 編集サイトで読込と小さな保存が成功することを確認する。
5. GitHubで古いトークンをRevokeする。

GITHUB_TOKENの更新で所有者Cookieの署名鍵も変わるため、更新後はすべてのブラウザーで一度だけ再ログインが必要です。これは全端末の長期セッションを強制失効する手段にもなります。

### 漏えいが疑われる場合

確認を待たず、GitHubで古いトークンを先にRevokeします。その後、新しいトークンを作成し、Cloudflare Secretを更新して再デプロイします。

Access applicationを作り直した場合はAUDも変わるため、CF_ACCESS_AUDを更新します。

## 11. GitHub上の変更を戻す

編集画面には、すでにGitHubへ保存したコミットを直接巻き戻す機能はありません。GitHubの履歴がバックアップになります。

1. GitHubの calendar-data ブランチで trpg-profile/data/calendar.json を開く。
2. Historyから戻したい直前の内容を確認する。
3. GitHubのRevert機能を使うか、その内容を編集画面で再入力して保存する。
4. 公開 calendar.html を再読み込みして内容を確認する。

Revert操作も新しいコミットとして残ります。

## 12. ローカルのプロフィールとの分離

Web編集後の正本はGitHubの `calendar-data` ブランチ上の `trpg-profile/data/calendar.json` です。プロフィールの `main` は予定データを追跡せず、ローカルの同名ファイルは `.gitignore` で確認用に保持します。

- 公開予定はWeb編集サイトから保存する。
- プロフィールの変更は `main` へコミット・pushする。
- ローカル管理アプリとプレビューの保存内容は、ローカル確認用として扱う。
- 予定データの履歴は `calendar-data` ブランチで確認する。

## 13. 更新後の開発者向け確認

依存関係は jose 6.2.10 と wrangler 4.129.0 に固定しています。

~~~powershell
cd C:\Users\raindex963\Documents\GitHub\trpg-profile\trpg-profile\calendar_editor_web
npm install
npm test
npm run check
~~~

プロジェクト全体の検査:

~~~powershell
cd C:\Users\raindex963\Documents\GitHub\trpg-profile\trpg-profile
tools\run_local_checks.bat
~~~

npm testでは、共通データロジック、実署名したテストJWT、issuer / audience / email検証、GitHub APIモック、入力上限、スキーマ検証、SHA競合、安全なエラー、静的UI要件を確認します。

### 主なファイル

| パス | 役割 |
| --- | --- |
| public/index.html | 編集画面 |
| public/editor.css | 閲覧カレンダー、左編集パネル、レスポンシブ表示 |
| public/editor.js | 複数日選択、日程個別編集、読込、直接保存、競合時の表示 |
| public/calendar-core.js | カレンダーデータの共通処理 |
| functions/_middleware.js | 初回Access JWT、365日更新型の所有者Cookie、全ページ・API認証、ログアウト |
| functions/api/calendar.js | GitHubからのGETとGitHubへのPUT |
| scripts/preview-server.mjs | GitHubへ書き込まないローカルプレビュー |
| tests/ | 認証、API、データ、UIの自動テスト |
| .dev.vars.example | ローカル用環境変数の項目例。実値は入れない |
| wrangler.jsonc | Pages開発設定 |

## 14. 公開前の最終チェックリスト

- [ ] 公開サイトと編集サイトが別のPagesプロジェクトになっている
- [ ] ProductionのAccess destinationが `trpg-calendar-editor.pages.dev/auth/bootstrap` になっている
- [ ] PreviewのAccess destinationが `*.trpg-calendar-editor.pages.dev/auth/bootstrap` になっている
- [ ] Production URLを未ログインで開くと `/auth/bootstrap` 経由でAccessログインになる
- [ ] Preview URLも未ログインでは `/auth/bootstrap` 経由でAccessログインになる
- [ ] 一度ログインしたブラウザーでは、閉じて開き直しても再ログインなしで表示できる
- [ ] 管理メニューからログアウトすると再認証が必要になる
- [ ] 許可メールアドレスが1件だけになっている
- [ ] Production用AUDをProduction環境へ設定した
- [ ] Preview用AUDをPreview環境へ設定した
- [ ] GITHUB_TOKENをSecretへ登録した
- [ ] tokenの対象repoがtrpg-profileだけになっている
- [ ] token権限がContents Read and writeだけになっている
- [ ] calendar-dataブランチのパスがtrpg-profile/data/calendar.jsonになっている
- [ ] 実際の読込とテスト保存に成功した
- [ ] GitHubにコミットが作られた
- [ ] 予定の保存でmainのコミットが進まない
- [ ] 公開calendar.htmlへ変更が反映された

## 既知の制約

- GitHub Contents APIで1つのJSONファイルを更新する構成で、データベースや自動マージはない。
- Preview環境もcalendar-dataへ向けた場合、Previewからの保存は本番データを変更する。
- 公開カレンダーはGitHub RawからJSONを取得するため、通信障害やGitHub側のキャッシュにより取得失敗・反映の遅れが生じる場合がある。
- Access、Secret、GitHub tokenの作成と実デプロイは、CloudflareとGitHubの管理画面で行う必要がある。
- 長期Cookieは最終発行から365日で失効し、利用中は24時間ごとに期限を365日後へ更新する。Cookie削除、別ブラウザー、ブラウザー側の保存制限、GITHUB_TOKEN更新でも再ログインが必要になる。
- 長期Cookieの個別端末失効は行わない。管理メニューでは現在のブラウザーだけをログアウトし、全端末を失効する場合はGITHUB_TOKENを更新して再デプロイする。
- 公開 calendar.html の既存のownerクエリは過去月表示用の簡易UI制御であり、編集権限には使用しない。
