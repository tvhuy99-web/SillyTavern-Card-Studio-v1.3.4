import { normalizeTurnHistoryKeep, normalizeSummaryContextTurns } from '../../../features/chat/history-policy.js';
import { DEFAULT_BATCH_SUMMARY_PROMPT } from '../../../features/chat/summary-generation.js';

export function createSmartContextSettings(getDependencies) {
  return function SmartContextSettings() {
    const {
      settingsStorage = globalThis.localStorage,
      smartContextStorageKey,
      SearchableSelect,
      smartContextDefaults,
      react,
      useToast,
      TextArea,
      NumberInput,
      getSmartContextSettings,
      jsxRuntime
    } = getDependencies();
    let {
      showToast: showToast
    } = useToast();
    let [settings, setSettings] = (0, react.useState)(smartContextDefaults);
    (0, react.useEffect)(() => {
      const saved=getSmartContextSettings();
      setSettings({...saved,summarization_prompt:saved.summarization_prompt || DEFAULT_BATCH_SUMMARY_PROMPT});
    }, []);
    let updateSetting = (field, value) => {
      let nextSettings = {
        ...settings,
        [field]: value
      };
      if (field === 'memory_mode' && (settings.memory_mode === 'turn' ? 'turn' : 'chunk') !== value) {
        nextSettings.memory_epoch = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
      }
      settingsStorage.setItem(smartContextStorageKey, JSON.stringify(nextSettings));
      setSettings(nextSettings);
    };
    return (0, jsxRuntime.jsxs)("div", {
      className: "space-y-8",
      children: [(0, jsxRuntime.jsx)("h2", {
        className: "text-xl font-bold text-sky-400 mb-4",
        children: "Smart Context & Memory (Toàn Cục)"
      }), (0, jsxRuntime.jsx)(SearchableSelect, {
        label: "Chế độ lưu trữ bộ nhớ",
        value: settings.memory_mode === "turn" ? "turn" : "chunk",
        onChange: event => updateSetting("memory_mode", event.target.value),
        options: [
          { value: "chunk", label: "Tóm tắt theo gói" },
          { value: "turn", label: "Trích xuất theo từng lượt" }
        ]
      }), settings.memory_mode === "turn" ? (0, jsxRuntime.jsxs)("div", {
        className: "space-y-2",
        children: [(0, jsxRuntime.jsx)("label", {
          htmlFor: "sts-turn-summary-tag",
          className: "block text-sm font-medium text-slate-300",
          children: "Tên thẻ tóm tắt (dùng chung)"
        }), (0, jsxRuntime.jsx)("input", {
          id: "sts-turn-summary-tag",
          type: "text",
          className: "w-full rounded-lg bg-slate-800 border border-slate-600 p-3 text-slate-100",
          value: settings.turn_summary_tag ?? "Tóm tắt ngắn",
          onChange: event => updateSetting("turn_summary_tag", event.target.value)
        }), (0, jsxRuntime.jsx)("p", {
          className: "text-xs text-slate-400",
          children: "Thẻ: <" + (settings.turn_summary_tag ?? "Tóm tắt ngắn") + ">...</" + (settings.turn_summary_tag ?? "Tóm tắt ngắn") + ">. Đổi chế độ không chuyển đổi dữ liệu cũ."
        }), (0, jsxRuntime.jsx)(NumberInput, {
          label: "Số lượt lịch sử nguyên văn giữ lại",
          value: normalizeTurnHistoryKeep(settings.turn_history_keep),
          onChange: value => updateSetting("turn_history_keep", normalizeTurnHistoryKeep(value)),
          min: 1,
          max: 100,
          step: 1,
          tooltip: "Giữ các lượt gần nhất trong lịch sử gửi AI. Lượt cũ chỉ bị lược khi đã có tóm tắt; không xóa tin nhắn."
        })]
      }) : (0, jsxRuntime.jsxs)("div", {
        className: "grid grid-cols-1 md:grid-cols-2 gap-6",
        children: [(0, jsxRuntime.jsxs)("div", {
          className: "space-y-6",
          children: [(0, jsxRuntime.jsx)(NumberInput, {
            label: "Ngưỡng Kích Hoạt Tóm Tắt (Context Depth)",
            value: settings.context_depth || 20,
            onChange: value => updateSetting("context_depth", value),
            min: 4,
            max: 100,
            step: 2
          }), (0, jsxRuntime.jsx)(NumberInput, {
            label: "Kích Thước Gói Tóm Tắt (Chunk Size)",
            value: settings.summarization_chunk_size || 10,
            onChange: value => updateSetting("summarization_chunk_size", value),
            min: 1,
            max: settings.context_depth || 20,
            step: 1,
            tooltip: "Số lượt gốc trong một lần gọi API. Mỗi lượt tạo một bản tóm tắt độc lập."
          }), (0, jsxRuntime.jsx)(NumberInput, {
            label: "Số lượt tóm tắt tham khảo",
            value: normalizeSummaryContextTurns(settings.summary_context_turns),
            onChange: value => updateSetting("summary_context_turns", normalizeSummaryContextTurns(value)),
            min: 0,
            max: 100,
            step: 1,
            tooltip: "Lấy các bản tóm tắt từng lượt hợp lệ gần nhất trước vùng cần xử lý. 0 = không gửi bối cảnh cũ. Gói tổng hợp cũ không được tính là một lượt."
          }), (0, jsxRuntime.jsxs)("div", {
            className: "space-y-2",
            children: [(0, jsxRuntime.jsx)("label", {
              htmlFor: "sts-turn-summary-tag",
              className: "block text-sm font-medium text-slate-300",
              children: "Tên thẻ tóm tắt (dùng chung)"
            }), (0, jsxRuntime.jsx)("input", {
              id: "sts-turn-summary-tag",
              type: "text",
              className: "w-full rounded-lg bg-slate-800 border border-slate-600 p-3 text-slate-100",
              value: settings.turn_summary_tag ?? "Tóm tắt ngắn",
              onChange: event => updateSetting("turn_summary_tag", event.target.value)
            })]
          }), (0, jsxRuntime.jsx)(SearchableSelect, {
            label: "Chế độ Ghép nối Lịch sử",
            value: settings.context_mode || "standard",
            onChange: event => updateSetting("context_mode", event.target.value),
            options: [{
              value: "standard",
              label: "Tiêu chuẩn (Cả User & AI)"
            }, {
              value: "ai_only",
              label: "Chế độ Tự thuật (Chỉ AI)"
            }]
          })]
        }), (0, jsxRuntime.jsxs)("div", {
          className: "space-y-4",
          children: [(0, jsxRuntime.jsxs)("div", {
            className: "flex justify-between items-center",
            children: [(0, jsxRuntime.jsx)("label", {
              className: "block text-sm font-medium text-slate-300",
              children: "Lời nhắc Tóm tắt Toàn cục (Global)"
            }), (0, jsxRuntime.jsx)("button", {
              onClick: () => {
                window.confirm("Bạn có chắc muốn khôi phục Lời nhắc Tóm tắt về mặc định không?") && (updateSetting("summarization_prompt", DEFAULT_BATCH_SUMMARY_PROMPT), showToast("Đã khôi phục lời nhắc tóm tắt.", "success"));
              },
              className: "text-xs text-red-400 hover:text-red-300 hover:underline",
              children: "Khôi phục Mặc định"
            })]
          }), (0, jsxRuntime.jsx)(TextArea, {
            label: "",
            ariaLabel: "Lời nhắc Tóm tắt Toàn cục",
            value: settings.summarization_prompt || "",
            onChange: event => updateSetting("summarization_prompt", event.target.value),
            rows: 15,
            className: "font-mono text-xs"
          }), (0, jsxRuntime.jsx)("p", {
            className: "text-xs text-slate-400",
            children: "Có thể tùy chỉnh lời nhắc. Hệ thống luôn bổ sung quy tắc ghi nhớ và định dạng mã lượt bắt buộc. Để trống sẽ dùng lời nhắc mặc định."
          })]
        })]
      })]
    });
  };
}
