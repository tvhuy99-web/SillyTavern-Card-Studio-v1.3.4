export function createBulkDeleteDialog(getDependencies) {
  return function BulkDeleteDialog({
    title,
    description,
    items,
    onDelete,
    onDeleteSelected,
    selectionKey,
    onClose,
    onComplete,
    returnFocusRef,
  }) {
    const { react, jsxRuntime } = getDependencies();
    const [selection, setSelection] = react.useState(() => ({ key: selectionKey, ids: new Set() }));
    const [isDeleting, setIsDeleting] = react.useState(false);
    const [failure, setFailure] = react.useState(null);
    const dialogRef = react.useRef(null);
    const cancelRef = react.useRef(null);
    const pendingRef = react.useRef(false);
    const scopeRef = react.useRef(selectionKey);
    scopeRef.current = selectionKey;

    // Index-based candidates are valid only for the displayed scope and snapshot.
    // Clear during this render so an old selection cannot briefly target new rows.
    const selectedIds = selection.key === selectionKey ? selection.ids : new Set();
    if (selection.key !== selectionKey) {
      setSelection({ key: selectionKey, ids: new Set() });
      if (failure) setFailure(null);
    }
    const error = selection.key === selectionKey && failure && failure.key === selectionKey ? failure.message : '';

    const selectedItems = items.filter(item => selectedIds.has(item.id));
    const allSelected = items.length > 0 && selectedItems.length === items.length;
    const someSelected = selectedItems.length > 0;

    react.useEffect(() => {
      const dialog = dialogRef.current;
      const opener = returnFocusRef?.current || document.activeElement;
      dialog.showModal();
      cancelRef.current?.focus({ preventScroll: true });
      return () => {
        dialog.close();
        if (opener?.isConnected) opener.focus({ preventScroll: true });
      };
    }, []);

    const close = () => {
      if (!pendingRef.current) onClose();
    };

    const toggleItem = id => {
      if (pendingRef.current || scopeRef.current !== selectionKey) return;
      setSelection(previous => {
        const next = new Set(previous.key === selectionKey ? previous.ids : []);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return { key: selectionKey, ids: next };
      });
    };

    const toggleAll = () => {
      if (pendingRef.current || scopeRef.current !== selectionKey) return;
      setSelection({ key: selectionKey, ids: allSelected ? new Set() : new Set(items.map(item => item.id)) });
    };

    const confirm = async () => {
      if (pendingRef.current || scopeRef.current !== selectionKey || selectedItems.length === 0) return;
      pendingRef.current = true;
      setIsDeleting(true);
      setFailure(null);
      let deletedCount = 0;
      if (onDeleteSelected) {
        // Content lists must be saved once; repeated updates from one snapshot
        // would restore entries removed by an earlier iteration.
        try {
          const count = await onDeleteSelected(selectedItems.map(item => item.id));
          deletedCount = typeof count === 'number' ? count : selectedItems.length;
        } catch (cause) {
          const detail = cause instanceof Error ? cause.message : String(cause);
          setFailure({ key: selectionKey, message: `Không thể xóa các mục đã chọn. ${detail}` });
          pendingRef.current = false;
          setIsDeleting(false);
          return;
        }
      } else {
        for (const item of selectedItems) {
          try {
            const deleted = await onDelete(item.id);
            if (deleted !== false) deletedCount++;
            setSelection(previous => {
              if (previous.key !== selectionKey) return previous;
              const next = new Set(previous.ids);
              next.delete(item.id);
              return { key: selectionKey, ids: next };
            });
          } catch (cause) {
            const detail = cause instanceof Error ? cause.message : String(cause);
            setFailure({ key: selectionKey, message: `${deletedCount > 0 ? `Đã xóa ${deletedCount} mục. ` : ''}Không thể xóa "${item.label}". ${detail}` });
            pendingRef.current = false;
            setIsDeleting(false);
            return;
          }
        }
      }
      pendingRef.current = false;
      setIsDeleting(false);
      onComplete?.(deletedCount);
      onClose();
    };

    return jsxRuntime.jsxs('dialog', {
      ref: dialogRef,
      className: 'sts-bulk-delete-dialog',
      'aria-label': title,
      'aria-modal': 'true',
      'aria-busy': isDeleting,
      onKeyDown: event => {
        if (event.key === 'Escape' || event.key === 'Tab') event.stopPropagation();
      },
      onCancel: event => {
        event.preventDefault();
        close();
      },
      onClick: event => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
      },
      children: [
        jsxRuntime.jsxs('header', {
          className: 'sts-bulk-delete-dialog__header',
          children: [
            jsxRuntime.jsx('h2', { children: title }),
            description && jsxRuntime.jsx('p', { children: description }),
            jsxRuntime.jsxs('button', {
              type: 'button',
              role: 'checkbox',
              'aria-label': 'Chọn tất cả',
              'aria-checked': allSelected ? true : someSelected ? 'mixed' : false,
              className: 'sts-bulk-delete-dialog__choice',
              disabled: isDeleting || items.length === 0,
              onClick: toggleAll,
              children: [
                jsxRuntime.jsx('span', { children: 'Chọn tất cả' }),
                jsxRuntime.jsx('span', {
                  className: 'sts-bulk-delete-dialog__state',
                  children: allSelected ? 'Đã chọn' : someSelected ? 'Đã chọn một phần' : 'Chưa chọn',
                }),
              ],
            }),
            jsxRuntime.jsx('p', {
              role: 'status',
              children: `Đã chọn ${selectedItems.length} / ${items.length} mục`,
            }),
          ],
        }),
        jsxRuntime.jsx('div', {
          className: 'sts-bulk-delete-dialog__list',
          role: 'group',
          'aria-label': 'Các mục có thể xóa',
          children: items.length === 0
            ? jsxRuntime.jsx('p', { children: 'Không có mục nào để xóa.' })
            : items.map(item => {
                const selected = selectedIds.has(item.id);
                return jsxRuntime.jsxs('button', {
                  type: 'button',
                  role: 'checkbox',
                  'aria-label': item.label,
                  'aria-checked': selected,
                  disabled: isDeleting,
                  className: 'sts-bulk-delete-dialog__choice',
                  onClick: () => toggleItem(item.id),
                  children: [
                    jsxRuntime.jsxs('span', {
                      className: 'sts-bulk-delete-dialog__item',
                      children: [
                        jsxRuntime.jsx('span', { children: item.label }),
                        item.description && jsxRuntime.jsx('small', { children: item.description }),
                      ],
                    }),
                    jsxRuntime.jsx('span', {
                      className: 'sts-bulk-delete-dialog__state',
                      children: selected ? 'Đã chọn' : 'Chưa chọn',
                    }),
                  ],
                }, item.id);
              }),
        }),
        jsxRuntime.jsxs('footer', {
          className: 'sts-bulk-delete-dialog__footer',
          children: [
            error && jsxRuntime.jsx('p', {
              className: 'sts-bulk-delete-dialog__error',
              role: 'alert',
              children: error,
            }),
            jsxRuntime.jsxs('div', {
              className: 'sts-bulk-delete-dialog__actions',
              children: [
                jsxRuntime.jsx('button', {
                  ref: cancelRef,
                  type: 'button',
                  disabled: isDeleting,
                  onClick: close,
                  children: 'Hủy',
                }),
                jsxRuntime.jsx('button', {
                  type: 'button',
                  className: 'sts-bulk-delete-dialog__confirm',
                  disabled: isDeleting || !someSelected,
                  onClick: confirm,
                  children: isDeleting ? 'Đang xóa...' : 'OK',
                }),
              ],
            }),
          ],
        }),
      ],
    });
  };
}
