# Android APK: stable debug signature + Google / AI Studio text source

## 1. Stable install-over updates

The Android GitHub Actions workflow decodes
`.github/signing/stable-debug.keystore.b64`, a copy of the public development
certificate from GeminiLiveTranslate. It injects a Gradle `stableDebug` signing
configuration into Capacitor's generated Android project. CI verifies the APK
with `apksigner` and compares the certificate SHA-256 against:

`85e27156c4557de4f35b6ebe771dd426f108182894219ff3b6dbed607a230c95`

The package ID remains `com.tvhuy99.cardstudio`. Each CI run sets an
increasing `versionCode = 10000 + GITHUB_RUN_NUMBER`.

This is a **publicly known debug key**, not suitable for a real Play Store or
security-sensitive release. Anyone can read it in the public repository. A
private production keystore must be kept in GitHub Secrets or a secure release
signing system.

**Migration:** The first Card Studio APK from the earlier random debug signing
setup has a different certificate. Android cannot install this stable-signed
APK over that copy; back up chat/cards and uninstall once. Subsequent APKs built
with the same package name + debug certificate + increasing version code can
install over one another.

## 2. Fourth provider: Google Account / AI Studio (Android only)

### Model-specific thinking levels

Opening the AI Studio connection settings or changing its Chat/Tool model
reads the thinking menu from an isolated, authenticated AI Studio WebView
for that model. Only enabled, detected option labels are offered, including
new labels such as **Extra High**. There is no fixed level allowlist.
The catalog is cached by exact model ID for six hours (five minutes for
the website-default model or an unavailable menu); use **Làm mới mức suy
nghĩ** to refresh it immediately. Chat and Tool selections are remembered
independently per model. The actual generation page still verifies the exact
selection: if the option is absent or the menu cannot be read, the request uses
the website's current default; if a click cannot be verified, generation stops
before sending the prompt. No new chat request is submitted during discovery.



The existing Gemini API Key, OpenRouter, and Proxy providers are unchanged.

This optional provider uses the same **embedded AI Studio WebView session**
architecture as GeminiLiveTranslate. Card Studio now has a separate native
Capacitor plugin named `AIStudioText`. Its WebView loads the Google AI Studio
chat page. Users open it via **Cài đặt → Google / AI Studio → Mở Google /
AI Studio**, sign in, and select a model there. The session remains in that
WebView. The Card Studio text provider sends the prompt through the website's
visible text-entry controls and tries to read only the returned text response.
It does **not** use an API key, extract Google cookies/tokens, or transmit audio
or video.

**Important limitations:**

- This is an **experimental browser-UI automation**, not an officially supported
  Google Gemini text API and not a proof that Google account-based generation
  works. Google may block embedded-WebView sign-in; the user may see an
  authentication error. Do not attempt to bypass that block.
- The reference app implemented Live audio input and text *transcriptions*;
  it did **not** implement a standalone text prompt sender. This repo adds
  that missing piece and therefore cannot claim byte-for-byte behavior
  identical to the audio pipeline.
- AI Studio may change its DOM at any time, requiring updated selectors.
  Model selection happens on the AI Studio page itself, not over an official
  model-selection endpoint.
- Without a live authenticated Android device we cannot verify prompt
  submission or response extraction; CI only confirms app compilation and
  signing. No silent fallback to a different provider is used.
- Text is delivered as one completed response, not fake SSE token streaming.
- The provider is Android-only. Browser/Netlify builds will show an error if
  selected rather than pretending to authenticate.

## 3. Android test checklist

1. Back up data from the previous debug APK, then migrate once if Android
   reports an inconsistent signing certificate.
2. Install the latest stable-debug APK.
3. Open **Cài đặt**, select **Tài khoản Google / AI Studio**, press the new
   login/session button, then confirm the browser loads the AI Studio page.
4. If Google blocks WebView login, record the exact error; do not try to enter
   credentials on a spoofed page.
5. If authenticated, choose the model in AI Studio and return to Card Studio.
6. Send a short text prompt in a test character chat.
7. Verify a nonempty answer is returned, and that no audio/video permission
   is requested. Try cancel and timeout behavior.
8. Verify chat history is retained after app restarts and new signed APKs can
   install as an update without wiping app data.

Do not claim feature completion until step 6 works on an actual Android phone.


## 4. Detailed System Console diagnostics (text-only, R2)

The AI Studio native bridge emits structured, privacy-redacted diagnostics into
**Trò chuyện → Bảng điều khiển Hệ thống (Console) → AI Studio**. The UI now
retains 300 system entries rather than only the most recent message. A separate
ring of 250 AI Studio events is preserved in localStorage across app restarts.
The **Sao chép log** and **Xuất báo cáo lỗi** buttons include these events,
with their structured fields and request IDs.

Diagnostic phases:
- SESSION_CREATE / PAGE_STARTED / PAGE_FINISHED / PAGE_UI
- SESSION_VISIBLE / WEBVIEW_RETAIN (WebView stays attached behind Card Studio)
- REQUEST_START / JS_BOOTSTRAP / EDITOR_SNAPSHOT / EDITOR_FILLED
- SUBMIT_SNAPSHOT / SUBMIT_CLICKED (click is *not* a server acknowledgement)
- POLL_HEARTBEAT / WAITING / RESPONSE_PROGRESS / RESPONSE_COMPLETE
- REQUEST_FAILED / MAIN_FRAME_ERROR / HTTP_ERROR / SSL_ERROR / PAGE_JS_ERROR

Each log includes a request ID, local timestamp, UI state, element counts,
response length (never response text), stage and relevant elapsed time.
The diagnostic snapshot probes the DOM, including open shadow roots. Failed
requests distinguish missing editors, missing Run button, missing response
selectors, non-completion, Google auth, SSL, HTTP and webpage-JS problems.
The Android adapter emits incremental, actually observed text chunks while
generation proceeds and supports cancellation. This UI-observed streaming
is not guaranteed to match official Gemini API token streaming.

### What to send when chat fails

1. Open **Bảng điều khiển Hệ thống (Console)** in the Card Studio chat.
2. Select the **AI Studio** filter.
3. Press **Sao chép log** (or **Xuất báo cáo lỗi**).
4. Paste the report into ChatGPT. **Do not** share passwords, cookies or
   complete prompt/response content; the new logger deliberately excludes them.
5. If the logs show PAGE_UI with no editor or Run button, inspect the AI Studio
   login window. Google may deny embedded WebView authentication. Do not
   circumvent that restriction.

Reference inspiration: GeminiLiveTranslate's AppLogRepository and
AiStudioWebSessionExecutor, especially staged lifecycle checkpoints, partial
text callbacks, and diagnostic snapshots. Its video-description modes still
require an attachment workflow; removing video input does not turn them into
a public text API. The Card Studio implementation therefore keeps the
browser-session approach but implements a separate text-only UI route.


## 5. Automatic first-use initialization and JSON diagnostics (R3)

When Card Studio sends text to Google / AI Studio without a native WebView
session, it now initializes the real first-party site automatically and
opens its login/model-selection window. The original chat request waits for
the user to finish login and close the window, then attempts to send the
prompt. There is no need to open Settings manually first. Google can refuse
embedded WebView login; do not bypass such restrictions.

A 65,956-character Card Studio conversation prompt previously resulted in
\`AI_STUDIO_EDITOR_JS: JSONException\` before pressing Run. The WebView could
have returned null from a JavaScript error, navigation, or large inline
evaluation. This is not evidence of a Google-side error. R3 implements:

- 2,000-UTF16-unit prompt transfer chunks with length acknowledgements.
- A guarded JavaScript return envelope to distinguish JS exception, null
  evaluation, non-JSON reply, and missing response object.
- Console phases \`SESSION_AUTO_START\`, \`WAIT_FOR_LOGIN\`, \`SESSION_READY\`,
  \`INPUT_TRANSFER_COMPLETE\`, \`EDITOR_PARSE\`, \`EDITOR_NO_RESULT\`, etc.
- A provider-specific streaming watchdog that permits initial account login
  without stopping after the generic 120-second first-chunk timeout.

Logging never captures raw chat prompts, AI responses, authentication tokens,
cookies, or passwords. If the new version fails, use the **AI Studio** filter
and **Xuất báo cáo lỗi** to identify the exact failed phase.

## 6. One Google conversation per Card Studio turn + true live preview (R4)

Each Card Studio request now **navigates to a new AI Studio conversation**
(`/prompts/new_chat`) while reusing only its authenticated Google WebView
session. Before submitting text, the native plugin confirms the editor is
present and no model response turns exist on the new page. It rejects an
uncleared/stale conversation instead of silently submitting into that old
Google chat. The Card Studio character/history and full roleplay prompt are
**not cleared**. The generated response creates a normal new model reply in
Card Studio's local conversation.

The provider now emits **full replacement snapshots** as AI Studio gradually
renders text. Previously, a 78-character partial answer could be replaced
by longer Markdown with a different prefix, triggering `STREAM_NON_PREFIX`
and suppressing all later live updates. Native now raises
`textProgress: {requestId, text, replace:true}`, the JS generator maps to
`{text,replaceText:true}`, and Card Studio's stream display replaces its
preview rather than appending. The full answer still commits to chat at end.

AI Studio live preview is always enabled for this Android provider even if
the character preset's `stream_response` switch is off. Streaming behavior
for Gemini API-key, OpenRouter and Reverse Proxy is unchanged.

Android UI automation is experimental: `/prompts/new_chat` and DOM model
selectors are not Google-supported integration APIs. CI tests validate
snapshot semantics and new-chat invariants but cannot guarantee Google will
keep the same website behavior.

## 7. Optional AI Studio debug page display (R5)

**Cài đặt → Tài khoản Google / AI Studio → Hiển thị trang web AI Studio**

- **Tắt (mặc định):** Không bật hộp thoại AI Studio mỗi lần tạo phản hồi.
  WebView vẫn được gắn phía sau giao diện Card Studio để xử lý văn bản
  nền, giữ đăng nhập Google, streaming và một chat mới trên AI Studio mỗi lượt.
- **Bật:** Mở cửa sổ AI Studio để đăng nhập, chọn mô hình hoặc xem lỗi.
  Tùy chọn được lưu trên điện thoại và tiếp tục có hiệu lực sau khi khởi động lại.
  Khi đóng cửa sổ, phiên WebView tiếp tục tồn tại.
- **Mở Google / AI Studio để đăng nhập:** Lệnh mở trang một lần theo yêu cầu
  vẫn tồn tại, kể cả khi tùy chọn hiển thị mặc định đang tắt.
- Nếu chưa đăng nhập và trang được ẩn, yêu cầu sẽ báo
  `AI_STUDIO_NOT_READY_HIDDEN` cùng hướng dẫn bật tùy chọn hiển thị,
  thay vì tự mở trang Google đè lên Card Studio.
- Không thay đổi luồng gửi/nhận văn bản, tạo cuộc trò chuyện Google mới theo
  mỗi lượt, hoặc khóa ký APK.

**Kiểm tra trên máy thật:** cài đè APK, không chạm công tắc và gửi 2 lượt
chat liên tiếp. Trang Google không được bật lên; văn bản vẫn phải hiện theo
thời gian thực. Sau đó bật công tắc để kiểm tra trang, tắt để quay về giao diện
không bị che.

## 8. Fix the AI Studio page leaking above Card Studio (R6)

The previous implementation retained the Android WebView as a **full-screen
child of the app root** with `alpha=0.01f`. Some Android WebView/Chromium
compositors can draw that surface above the app's top bar, even though it is
almost transparent. Switching the settings checkbox off therefore did not
actually remove the Google website from view.

Compared with the reference repo
`GeminiLiveTranslate_GitHubReady_v1.2.`, file
`network/AiStudioNativeTapDebugSupport.kt` and object
`AiStudioDebugWebViewHost.applyPresentation`, this build now:

- Keeps the AI Studio WebView **VISIBLE and alpha 1** so rendering, login
  cookies, JavaScript and text streaming can continue.
- Mounts it inside a dedicated **48%-screen-height FrameLayout** below the
  Capacitor content, then translates **the host** down by
  `screenHeight + hostHeight`, entirely outside the physical display.
- Disables accessibility/focus/touch for the hidden host, so invisible Google
  controls do not interfere with Card Studio.
- Temporarily reattaches the *same* WebView to the debug dialog when the
  visibility setting is enabled; dismissing the dialog reattaches it
  off-screen without losing the Google session.

The checkbox is still OFF by default. During normal chat, the Google page
must no longer peek out above Card Studio. When debugging is needed, enable
`Hiển thị trang web AI Studio` in provider settings to view the same
authenticated page. The existing real-time snapshots and one-new-Google-chat-
per-turn behavior are preserved.

The Android WebView rendering behavior varies by device; this code mirrors
the working reference app but needs one on-device regression check.

## 9. Incomplete answers and non-modal debug monitor (R7)

Real-device logs showed that Card Studio completed a long AI Studio request
as a **33-character answer**, even though the Google site was still
generating. The old completion condition incorrectly accepted 5 seconds of
unchanged text without checking whether the UI was still busy. The short
reply then triggered the Mythic Engine short-response warning. An unrelated
proxy summarization request also returned 401; that error is not an AI Studio
chat transport error.

New behavior:
- Native response polling continues to publish partial text snapshots even
  during quiet periods.
- **Never** mark a turn complete while the AI Studio page is busy.
- After a Stop/processing control has been observed, require **at least 7
  seconds of uninterrupted idle**, at least four idle polling samples, and
  3.5 seconds of stable text before finalizing.
- If busy cannot be detected, conservatively require 15 seconds of stable
  text and idle; the Native WebView generation watchdog and response poller
   now use a 600-second budget. The AI Studio streaming watchdog allows 620
   seconds for the first event and 600 seconds between events; the JavaScript
   native-bridge request deadline is 810 seconds. Login/page-readiness and
   listener-cleanup deadlines are unchanged.
- The Console includes idle duration, stop button and loading-indicator
  status; errors retain the last observed response state.

Visibility now mirrors the reference repo's non-modal
`AiStudioDebugWebViewHost` concept: **one single WebView** is attached to
a 42%-height panel at the top of the app when the visibility setting is ON.
The chat input area remains accessible below it, so the user can send new
messages without dismissing a Google login dialog. The panel has a
`Ẩn AI Studio` button which returns the same WebView off-screen, without
destroying the Google login or stopping streaming. The native setting and
checkbox are synchronized. When the setting is OFF, WebView remains active
off-screen.

These changes keep one new Google chat per Card Studio reply, full response
snapshot streaming, and stable Android signing unchanged. The real-device
confirmation still matters because the AI Studio website is not a supported
automation API and can change its indicators without notice.

## 10. Continue AI Studio generation after pressing Home (R8)

While a Card Studio AI Studio text reply is **actively generating**, Android
starts a user-initiated foreground `dataSync` service *before* the user leaves
the app. Its ongoing notification says **AI Studio đang trả lời** and opens
Card Studio when tapped. The service holds a bounded partial CPU wake lock,
keeps native WebView timers resumed through the Activity's pause/resume cycle,
and stops immediately when the request completes, fails, or is canceled.
On completion, it shows **AI Studio đã trả lời xong**. On Android 13+, allow
notification permission when prompted to see the progress/completion in the
notification drawer.

Expected user flow:
1. Start a Google / AI Studio message in Card Studio.
2. Press Home or switch to a different app. Do **not** force-stop Card Studio.
3. Leave mobile data/Wi-Fi available. Android reports an ongoing
   **AI Studio đang trả lời** notification (if notifications are allowed).
4. Tap the notification or return to Card Studio to see its latest streamed
   text or completed chat response.
5. The foreground service and its wake lock automatically shut down after
   completion/failure/cancellation.

Technical constraints: the text generation still relies on an active Android
WebView within the app process. A foreground service helps keep that process
active and the WebView's JavaScript timers running, but it is **not a guarantee**
against aggressive OEM battery management, process termination, reboot,
user force-stop, or Google UI changes. Swiping an app away from Recents may
behave differently by phone manufacturer. The feature targets normal Home /
app switching, not power-off or force-stop. No prompts, answers, cookies,
or account tokens are stored in notifications.

Diagnostics: `BACKGROUND_SERVICE_STARTED`, `APP_BACKGROUND`,
`APP_RETURNED`, `BACKGROUND_SERVICE_STOPPED`, or
`BACKGROUND_SERVICE_FAILED`. The optional `getBackgroundStatus` bridge
returns request ID, active state, and response length without exposing the
model's text.

## Block B native source layout

`android-native/MainActivity.java`, `capacitor.config.json`,
`android-native/config/native-dependencies.gradle` and `tools/prepare-android.py`
now own the source overlay. The workflow generates and syncs the Capacitor
project, then applies this overlay. It does not maintain a second Java source
copy in YAML. To prepare an existing generated project locally (after installing
Capacitor and running `npx cap add android` / `npx cap sync android`):

```sh
npm run build
python3 tools/prepare-android.py android
npm run test:native-java
npm run test:android-overlay
```

The last two commands require JDK 21 and Python 3 respectively. They test JVM-only
helpers, Java syntax and a generated-project fixture; they do **not** compile an
APK or exercise Android APIs. The Android Actions workflow must still assemble
and verify the signed APK, and real devices must exercise login, WebView display,
background behavior, export and model runtimes. The debug key is unchanged.

The new JS adapter supplies `requestId` to AI Studio `cancel`. The native plugin
matches it to the active request; an omitted ID retains the old session-wide
cancel contract. Pair the new web assets with the new APK to obtain the new
cancellation guarantees. Cancel stops local observation and foreground service;
it does not guarantee that the website/server stops generating.
