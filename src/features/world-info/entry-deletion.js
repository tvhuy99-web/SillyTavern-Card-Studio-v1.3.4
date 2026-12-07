export function filterLorebookEntries(entries, filterMode = 'all') {
  return entries.map((entry, index) => ({ entry, index })).filter(({ entry }) => {
    if (filterMode === 'enabled') return entry.enabled !== false;
    if (filterMode === 'disabled') return entry.enabled === false;
    if (filterMode === 'constant') return entry.constant === true;
    return true;
  });
}

export function deleteSelectedLorebookEntries(currentEntries, expectedEntries, selectedIds, filterMode = 'all') {
  const staleMessage = 'Danh sách quy tắc đã thay đổi. Vui lòng mở lại hộp xóa và chọn lại.';
  if (JSON.stringify(currentEntries) !== JSON.stringify(expectedEntries)) {
    throw new Error(staleMessage);
  }
  const allowedIndexes = new Set(filterLorebookEntries(currentEntries, filterMode).map(({ index }) => index));
  const selectedIndexes = new Set();
  for (const id of selectedIds) {
    const index = Number(id);
    if (!Number.isSafeInteger(index) || String(index) !== String(id) || !allowedIndexes.has(index)) {
      throw new Error(staleMessage);
    }
    selectedIndexes.add(index);
  }
  const removedSources = new Set();
  const entries = currentEntries.filter((entry, index) => {
    if (!selectedIndexes.has(index)) return true;
    if (entry.source_lorebook && entry.source_lorebook !== '__internal__') {
      removedSources.add(entry.source_lorebook);
    }
    return false;
  });
  const remainingSources = new Set(entries.map(entry => entry.source_lorebook));
  return {
    entries,
    deletedCount: selectedIndexes.size,
    exhaustedSources: [...removedSources].filter(source => !remainingSources.has(source)),
  };
}

export function pruneExhaustedLorebookLinks(attachedBooks, exhaustedSources) {
  const exhausted = new Set(exhaustedSources);
  return attachedBooks.filter(name => !exhausted.has(name));
}
