# Gemini Web (Android) — website modes and diagnostics

Gemini Web is the fifth text provider. API chính/API phụ decide where Card Studio
routes a request. Each independently selects **the actual Gemini website mode**
(Chat / Công việc, also called Task mode), model, and thinking level. Catalogs
are loaded and cached separately per website mode; the old unscoped catalog is
not reused. Choose a mode, then use **Tải mô hình**. The model IDs shown are
normalized display labels, not Google API model IDs. Existing selected models
are retained until the user changes mode or chooses a different model.

Every automated request starts from a new, verified temporary conversation on
gemini.google.com. The code uses the visible temporary chat and mode controls;
it does not modify account settings, infer an undocumented URL, bypass a locked
model, enable account features, approve connected-app permissions, or fall back
to a normal conversation. If the page does not expose or confirm a requested
mode in temporary chat, generation stops before entering/submitting the prompt.
Model selection may be verified by reopening the menu and checking its actual
selected row, including normalized older labels. Do not click send twice.

Native diagnostics are bounded to 180 distinct stage records in the current
process. Open **Cài đặt > API > Gemini Web > Nhật ký Gemini Web** or **Nhật ký hệ
thống > Gemini Web** after a request. Copy the stage report to diagnose failures.
Records include elapsed time, requested mode/model/thinking, the identified
controls, model menu options and selected markers, input/send results, polling
status, completion or failure stage. No prompt/response text, cookies, auth
headers, full page HTML, or conversation URL IDs are recorded in this new trace.
Existing Card Studio conversation diagnostics remain separate. Native journal
is cleared by its own clear button and is not a durable archive across app restarts.

Google documents temporary chats and both modes:
- https://support.google.com/gemini/answer/13275745
- https://support.google.com/gemini/answer/18648722
- https://support.google.com/gemini/answer/18920874

Temporary chat reduces visible history and personalization; Google may retain
data for service/safety purposes. It does not bypass Google usage limits or
guarantee account immunity. Task mode and model availability depend on account,
region, plan and UI rollout. Actual signed-in WebView interaction requires
device verification. The local DOM fixture and provider tests do not certify the
live site. Tasks may have intermediate network responses: task mode does not
treat completion of the initial StreamGenerate response as final.
