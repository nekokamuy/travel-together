旅途 Travel Together — 第一版開發說明

本機啟動
1. npm install
2. npm run dev
3. 開啟終端機顯示的網址。
未提供環境設定時使用本機示範模式；資料保存在目前瀏覽器，沒有跨裝置共編。重新整理仍會保留。此模式用於介面試用，不是安全的帳號或權限服務。

接上 Supabase
1. 建立 Supabase 專案，在 SQL Editor 依檔名順序執行 supabase/migrations/ 下的全部 SQL（各一次；目前為 001_initial 與 002_time_period）。
2. Authentication > Providers 啟用 Email 與 Anonymous Sign-Ins。正式環境請啟用 CAPTCHA 及合理的流量限制。
3. Authentication > URL Configuration 設定 Site URL 與允許的 Redirect URLs，包含本機網址及 GitHub Pages 的完整子路徑。
4. 複製 .env.example 為 .env，填入專案 URL 與公開 publishable key（舊 anon key 亦支援）。禁止填入 service_role 金鑰。
5. 重新執行 npm run dev。
6. 訪客先綁定 Email，完成驗證後才能建立房間；其他成員可匿名加入。
7. 成員被移除後，RLS 會立即拒絕後續伺服器讀寫；已下載至裝置的離線資料無法遠端抹除。

GitHub Pages
建立 GitHub 儲存庫後，將本資料夾推送到 main。Settings > Pages 選 GitHub Actions；在 Settings > Secrets and variables > Actions > Variables 設定 VITE_SUPABASE_URL 與 VITE_SUPABASE_PUBLISHABLE_KEY。
.github/workflows/pages.yml 會執行測試、建置並部署 dist。路由使用 hash，Vite 使用相對資源路徑，支援儲存庫子路徑。
目前尚未連接 Supabase 或 GitHub，也未發布。

資料安全與同步
所有寫入均經過 security definer RPC，檢查 auth.uid、房間角色、日期與版本。資料表只有讀取 RLS，無直接寫入權限。邀請以雜湊儲存，每次重新產生會停用舊邀請，期限最長 30 天。移除成員與儲存以成員列鎖序列化。
軟刪除保留原始資料於 itinerary_items 和 activity_logs；第一版尚無復原介面。離線只能讀取已載入的房間行程，不支援離線冷啟動的完整 PWA 或離線寫入。
編輯表單持有獨立草稿，遠端更新不覆蓋草稿。版本衝突時顯示最新內容，載入最新版前請自行保留需要的草稿文字。

驗證
npm test：日期包含端點與閏日、反向日期範圍、未排時間的項目置後。
npm run build：TypeScript 與正式資源打包。
supabase/tests/acceptance.sql：在已套用 migration 的測試專案 SQL Editor 執行，交易結束會 rollback。
另需兩個瀏覽器實測：Email 建房、匿名加入、唯讀拒絕寫入、過期邀請、停用邀請、移除成員後拒絕讀寫、兩人同時儲存、斷網與重連、日期縮短阻擋、正式站邀請連結。
尚未有真實 Supabase 專案，因此資料庫 SQL 與即時同步尚未通過實際服務驗證。

介面更新
頂部導覽列會隨捲動保留；頁面捲動超過 300px 後顯示右下角半透明回到頂端按鈕，編輯表單開啟時隱藏此按鈕。
時間安排可選未定、概略時段、精確時間。概略時段依清晨 05:00、上午 08:00、中午 12:00、下午 15:00、晚上 18:00、深夜 23:00 的基準與精確時間混排；基準只用於排序，畫面保留時段文字。未定放最後。
若已執行初始資料庫設定，只需補執行 202612040002_time_period.sql。SQL 驗收測試也新增時段保存、非法時段與混合時間模式檢查，尚待真實 Supabase 驗證。

Supabase 連線設定補充
在專案 Connect 視窗取得 Project URL 與 Publishable key，將 .env.example 複製為 .env 並填寫。Authentication 開啟 Email、Confirm Email 與 Allow anonymous sign-ins；URL Configuration 的 Site URL 與 Redirect URLs 設為本機 dev server 顯示的網址（預設 http://localhost:5178/）。正式部署後加入 GitHub Pages 的完整網址與子路徑。
預設寄信服務僅供專案團隊信箱測試，其他信箱需於 Authentication 的 SMTP Settings 設定自訂 SMTP。SMTP 憑證只填 Supabase 後台，不放進前端環境變數。

本機連接埠與核准流程
執行 npm run dev，固定使用 http://localhost:5178/，若占用則直接報錯，不自動改到其他埠。Supabase Site URL 與 Redirect URLs 請同步修改成此網址，重新寄送驗證信，舊信保留舊網址。
資料庫已套用 001、002 者，請只補執行 202612040003_join_approval.sql。訪客送出申請後不會成為成員，房主於成員與分享核准後才以唯讀加入，之後可升為編輯。申請狀態每 15 秒更新，亦可手動重新整理。移除或拒絕的相同身分不能藉原邀請直接重新申請；更換裝置或身分仍須房主核准。

測試階段 Email 與密碼帳號
暫時在 Supabase Authentication > Sign In / Providers > Email 關閉 Confirm Email，保持 Email 與匿名登入啟用。關閉驗證是專案層級設定，不限 localhost；此階段僅用於測試。套用 004_account_room_owner migration（001–003 已套用者只執行 004）。
網站帳號頁提供 Email＋密碼註冊與登入。密碼至少 8 碼，由 Supabase Auth 處理，不寫入行程資料或 localStorage。新 Email 帳號與原匿名訪客為不同身分；原訪客資格不自動搬移，可用邀請重新申請。舊有 Magic Link 帳號若未設定密碼，需先恢復登入後於帳號頁設定密碼，或測試時改用另一個未註冊信箱。
正式上線前開啟 Confirm Email、設定 SMTP；此設定不會追溯驗證測試期自動確認的帳號，測試帳號須清理或另行重新驗證。建房仍由後端檢查 Email 帳號、非匿名與確認狀態。

邀請加密函式修正
若產生邀請顯示 gen_random_bytes(integer) does not exist，執行 202612040005_invite_crypto_path.sql。此 migration 偵測 pgcrypto 實際 schema，修正 create_invite 與 join_room 的函式搜尋路徑，保留既有資料與權限。

旅途主色與品牌圖示
套用 202612040007_room_themes.sql 後，可在建立旅途或房主的旅途設定選擇森林綠、海洋藍、夕陽橘、玫瑰紅、薰衣草紫、岩石灰。原有房間預設森林綠；主色只可由房主修改，房間成員共用相同主色。
旅途手札是裝飾標籤，沒有封面上傳功能；目前縮為小型色帶。
public/logo.svg 為原始向量 Logo：行程日曆、相連的雙定位點與勾選記號。public/icon-180.png 供 Apple touch icon 使用；icon-192.png 與 icon-512.png 已備妥供未來 PWA manifest 使用，目前尚未新增 PWA 安裝或離線啟動功能。
圖示可使用 scripts/generate-icons.ps1 重新產生。PNG 使用完整深綠背景，圖案保留邊界供系統裁切。
驗證：npm test 包含主色色碼、預設值及白字對比檢查；supabase/tests/room_themes.sql 檢查儲存、分享與唯讀權限，需在套用 migration 的測試專案執行。

自訂色與新版 Logo
套用 008_custom_room_colors 後，旅途主色支援原有配色與任意六位 HEX 色號。建立旅途與旅途設定皆可開色盤選色或輸入色號，背景與按鈕文字會依亮度調整。Logo 更新為道路與夕陽的極簡圖案，SVG 與各尺寸 PNG 已同步更新。

導覽與 Logo 更新
旅途頁入口拆為成員與邀請、旅途設定。成員與邀請只管理成員、加入申請、邀請；旅途設定僅供房主修改名稱、日期、配色與刪除旅途。新版 Logo 參考使用者提供的 SVG，重新繪製為捲軸地圖、定位點與虛線旅途，並已同步 SVG 與 PNG 圖示。

主色設定缺漏修復
若 update_room 的 trip_theme 參數在 schema cache 找不到，或 008 顯示 rooms_theme_check 不存在，請執行 009_repair_room_theme_setup.sql；不需重跑 007/008。009 可重複執行，補齊 theme 欄位、允許 HEX 的限制、建房及修改函式的具名參數與執行權限，避免重複加入 Realtime，最後通知 PostgREST 重載。執行後結果的三個欄位應皆非空。此修復保留行程與成員資料，不改變房主權限限制。
Logo 已改為橫向地圖，左右兩側捲軸。

牛皮紙外觀與燈光
網站基底改為低彩度牛皮紙與棕色墨線，背景使用本機 SVG 紙張顆粒及低對比皺褶，不依賴外部圖片。右上角燈光按鈕可切換開燈（淺牛皮紙）與關燈（暖深褐色）；首次依系統偏好，之後以瀏覽器 localStorage 記住個人選擇，不影響其他成員。手機以太陽／月亮圖示顯示，保留無障礙文字標籤。
Logo 已同步棕色紙張配色，深色模式有獨立 SVG；PWA 備用 PNG 保留標準淺紙版本。每個旅途的自訂主色仍保留，作為日期選取與按鈕等局部點綴，卡片與標籤底色會依燈光模式柔化。
本次無資料庫變更，重新部署即可。npm test 新增模式偏好、儲存受限時的退回行為及兩種基底文字對比檢查。

低彩度手札更新
牛皮紙基底改為偏灰的紙白、霧綠、灰藍與淡陶土色點綴，首頁使用低對比裝訂孔與紙膠帶細節。右上角燈光改為太陽／月亮膠囊開關，圓形滑塊隨模式左右移動，保留 44px 觸控高度、鍵盤操作與螢幕閱讀器的 switch 狀態。

每日設定與天氣
已新增 room_days、room_day_weather 與 day-weather Edge Function，部署步驟請見 supabase/DAILY_WEATHER_SETUP.txt。先執行 202612090011_daily_themes_weather.sql，再部署 Edge Function，最後更新前端。已過日期保留最後成功快取，不抓歷史資料、不再更新預報；網站關閉期間不主動抓取。首頁現按出發日期排序。

每日總覽與首頁倒序
每日行程改為直向可展開卡片，收合時顯示日期、星期、DAY、主題、目的地與行程數。每日設定一次讀取並即時同步，不需逐一展開才能看主題。
首次進入尚未出發的旅途展開第一天，進行中展開目的地旅途時區的今天，已結束則全部收合。可多天同時展開、全部收合／展開、跳到今天。展開狀態以目前瀏覽器分頁的 sessionStorage 保存，編輯行程返回或切換至成員設定再返回時保留，日期縮短會移除已不在範圍內的展開記錄。
首頁以開始日期由新到舊、同日以結束日期由新到舊，最後以固定 ID 排序；修改內容不改變卡片順序。
天氣 API、TTL 與過期快取保留規則未改動。只有已展開且位於畫面附近的日期啟動天氣快取檢查，收合時停止；每日主題由共用資料載入，不會因展開多天重複載入整份設定。
本次不需新的 SQL 或 Edge Function 部署，更新前端即可；既有每日設定仍需先前的 011 migration。

收合卡片天氣與集中資料來源
天氣摘要移到每日卡片 summary，收合也能直接看見天氣、高低溫、降雨機率與取得時間。過期預報標示保留狀態，無需展開行程。
房間級天氣管理一次讀取所有共用快取，只有畫面附近的卡片需要更新時才發出請求；同一地點合併，依序處理不同地點。天氣快取 1／3 小時、手動更新 1 分鐘及過期凍結規則維持原樣。全部收合仍可載入天氣；編輯設定與手動更新按鈕留在展開內容內。
API 來源、地名來源與授權統一放在頁尾「資料來源與說明」摺疊區，不再於每天重複顯示。本次只需更新前端，不需新 SQL 或重部署 Edge Function。
