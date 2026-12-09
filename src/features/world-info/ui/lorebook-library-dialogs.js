export function renderLorebookLibraryDialogs({ jsxRuntime, ChoiceSelect, nameDialogMode, setNameDialogMode, nameInput, setNameInput, handleConfirmNameDialog, isMergeDialogOpen, setIsMergeDialogOpen, mergeSourceId, setMergeSourceId, mergeCandidates, handleConfirmMerge }) {
  return [
        nameDialogMode && (0, jsxRuntime.jsx)("div", {
          className: "fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4",
          onClick: () => setNameDialogMode(null),
          children: (0, jsxRuntime.jsxs)("div", {
            role: "dialog",
            "aria-modal": "true",
            "aria-label": nameDialogMode === "create" ? "Tạo mới sổ tay" : nameDialogMode === "rename" ? "Đổi tên sổ tay" : "Nhân bản sổ tay",
            className: "w-full max-w-sm bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-5 space-y-4",
            onClick: event => event.stopPropagation(),
            children: [
              (0, jsxRuntime.jsx)("h3", {
                className: "text-lg font-bold text-slate-100",
                children: nameDialogMode === "create" ? "Tạo mới sổ tay" : nameDialogMode === "rename" ? "Đổi tên sổ tay" : "Nhân bản thành sổ tay độc lập"
              }),
              (0, jsxRuntime.jsx)("input", {
                type: "text",
                "aria-label": "Tên sổ tay",
                value: nameInput,
                onChange: event => setNameInput(event.target.value),
                placeholder: "Nhập tên sổ tay...",
                className: "w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              }),
              (0, jsxRuntime.jsxs)("div", {
                className: "flex justify-end gap-2",
                children: [
                  (0, jsxRuntime.jsx)("button", {
                    type: "button",
                    onClick: () => setNameDialogMode(null),
                    className: "px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-sm font-semibold",
                    children: "Hủy"
                  }),
                  (0, jsxRuntime.jsx)("button", {
                    type: "button",
                    onClick: handleConfirmNameDialog,
                    className: "px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold",
                    children: "Đồng ý"
                  })
                ]
              })
            ]
          })
        }),
        isMergeDialogOpen && (0, jsxRuntime.jsx)("div", {
          className: "fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4",
          onClick: () => setIsMergeDialogOpen(false),
          children: (0, jsxRuntime.jsxs)("div", {
            role: "dialog",
            "aria-modal": "true",
            "aria-label": "Gộp sổ tay",
            className: "w-full max-w-sm bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-5 space-y-4",
            onClick: event => event.stopPropagation(),
            children: [
              (0, jsxRuntime.jsx)("h3", {
                className: "text-lg font-bold text-slate-100",
                children: "Gộp sổ tay"
              }),
              (0, jsxRuntime.jsx)(ChoiceSelect, {
                "aria-label": "Chọn sổ tay cần gộp",
                value: mergeSourceId,
                onChange: event => setMergeSourceId(event.target.value),
                className: "w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500",
                children: mergeCandidates.map(book => (0, jsxRuntime.jsx)("option", {
                  value: book.id,
                  children: book.label
                }, book.id))
              }),
              (0, jsxRuntime.jsxs)("div", {
                className: "flex justify-end gap-2",
                children: [
                  (0, jsxRuntime.jsx)("button", {
                    type: "button",
                    onClick: () => setIsMergeDialogOpen(false),
                    className: "px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-sm font-semibold",
                    children: "Hủy"
                  }),
                  (0, jsxRuntime.jsx)("button", {
                    type: "button",
                    disabled: !mergeSourceId,
                    onClick: handleConfirmMerge,
                    className: "px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold disabled:opacity-40",
                    children: "Đồng ý"
                  })
                ]
              })
            ]
          })
        }),
  ];
}
