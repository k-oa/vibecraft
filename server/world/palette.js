import { cellId, cellState, cellLiquid, packCell } from '../../shared/world/coords.js';

// Save a local palette with each column. Only the low block bits are remapped.
export function saveEdits(column, registry) {
  const palette = [];
  const slots = new Map();
  const edits = new Map();
  for (const index of column.changed) {
    const value = column.cell(index);
    const id = cellId(value);
    if (!slots.has(id)) {
      slots.set(id, palette.length);
      palette.push(registry.def(id).name);
    }
    edits.set(index, packCell(slots.get(id), cellState(value), cellLiquid(value)));
  }
  return { palette, edits };
}

export function restoreCell(record, value, registry) {
  const name = record.palette[cellId(value)];
  // Missing definitions must never silently turn into an unrelated block.
  const id = registry.id(name);
  return packCell(id, cellState(value), cellLiquid(value));
}
