export function createLorebookListItem(getDependencies) {
  return function LorebookListItem({
    lorebook,
    onEdit,
    onDelete
  }) {
    const { jsxRuntime } = getDependencies();
    const entryCount = lorebook.book?.entries?.length || 0;
    return (0, jsxRuntime.jsxs)("div", {
      className: "bg-slate-800 border border-slate-700 rounded-xl overflow-hidden flex flex-col h-full group",
      children: [
        (0, jsxRuntime.jsx)("div", {
          onClick: onEdit,
          onKeyDown: event => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onEdit();
            }
          },
          role: "button",
          tabIndex: 0,
          className: "p-4 flex-grow cursor-pointer hover:bg-slate-750 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 flex flex-col items-center justify-center min-h-[100px]",
          children: (0, jsxRuntime.jsxs)("h3", {
            className: "text-lg font-bold text-slate-200 group-hover:text-sky-400 text-center leading-snug break-words w-full",
            children: [lorebook.name, (0, jsxRuntime.jsxs)("span", {
              className: "ml-2 text-slate-500 text-base font-normal whitespace-nowrap",
              children: ["(", entryCount, ")"]
            })]
          })
        }),
        (0, jsxRuntime.jsxs)("div", {
          className: "grid grid-cols-2 border-t border-slate-700 bg-slate-900/30",
          children: [
            (0, jsxRuntime.jsx)("button", {
              type: "button",
              onClick: event => {
                event.stopPropagation();
                onDelete();
              },
              className: "p-3 text-sm font-bold text-red-400/80 hover:text-red-300 hover:bg-red-900/20 border-r border-slate-700",
              children: "Xóa"
            }),
            (0, jsxRuntime.jsx)("button", {
              type: "button",
              onClick: event => {
                event.stopPropagation();
                onEdit();
              },
              className: "p-3 text-sm font-bold text-sky-400/80 hover:text-sky-300 hover:bg-sky-900/20",
              children: "Sửa"
            })
          ]
        })
      ]
    });
  };
}

export function createLorebookUploadControl(getDependencies) {
  return function LorebookUploadControl({
    onUpload,
    isLoading
  }) {
    const { LoadingIndicator, jsxRuntime } = getDependencies();
    return (0, jsxRuntime.jsxs)("div", {
      onClick: isLoading ? undefined : onUpload,
      onKeyDown: event => {
        if (!isLoading && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          onUpload();
        }
      },
      role: "button",
      tabIndex: isLoading ? -1 : 0,
      "aria-disabled": isLoading,
      "aria-label": "Tải lên Sổ tay Mới",
      className: "border-2 border-dashed border-slate-700 rounded-xl p-6 flex flex-col items-center justify-center text-center h-full min-h-[140px] focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 " + (isLoading ? "opacity-50 cursor-not-allowed" : "hover:border-sky-500/50 hover:bg-slate-800/30 cursor-pointer group"),
      children: [
        isLoading ? (0, jsxRuntime.jsx)(LoadingIndicator, { message: "" }) : null,
        (0, jsxRuntime.jsx)("h3", {
          className: "text-sm font-bold text-slate-300 group-hover:text-white",
          children: "Tải lên Sổ tay Mới"
        })
      ]
    });
  };
}
