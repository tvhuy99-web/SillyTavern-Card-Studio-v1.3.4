export function createBulkDeleteDialog(getDependencies) {
  return function BulkDeleteDialog({
    title,
    description,
    items,
    onDelete,
    onClose,
    onComplete,
    returnFocusRef,
  }) {
    const { react, jsxRuntime } = getDependencies();
    const [selectedIds, setSelectedIds] = react.useState(() => new Set());
    const [isDeleting, setIsDeleting] = react.useState(false);
    const [error, setError] = react.useState('');
    const dialogRef = react.useRef(null);
    const cancelRef = react.useRef(null);
    const pendingRef = react.useRef(false);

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
      if (pendingRef.current) return;
      setSelectedIds(previous => {
        const next = new Set(previous);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    };

    const toggleAll = () => {
      if (pendingRef.current) return;
      setSelectedIds(allSelected ? new Set() : new Set(items.map(item => item.id)));
    };

    const confirm = async () => {
      if (pendingRef.current || selectedItems.length === 0) return;
      pendingRef.current = true;
      setIsDeleting(true);
      setError('');
      let deletedCount = 0;
      for (const item of selectedItems) {
        try {
          const deleted = await onDelete(item.id);
          if (deleted !== false) deletedCount++;
          setSelectedIds(previous => {
            const next = new Set(previous);
            next.delete(item.id);
            return next;
          });
        } catch (cause) {
          const detail = cause instanceof Error ? cause.message : String(cause);
          setError(`${deletedCount > 0 ? `Đã xóa ${deletedCount} mục. ` : ''}Không thể xóa "${item.label}". ${detail}`);
          pendingRef.current = false;
          setIsDeleting(false);
          return;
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
