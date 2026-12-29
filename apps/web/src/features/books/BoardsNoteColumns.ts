export function measureBoardsNoteColumns(
  clientWidth: number,
  style: Pick<CSSStyleDeclaration, 'columnGap' | 'paddingLeft' | 'paddingRight' | 'getPropertyValue'>,
) {
  const scale = Number(style.getPropertyValue('--ui-scale'))
  const minimumWidth = parseFloat(style.getPropertyValue('--boards-note-column-min-width')) * scale
  const columnGap = parseFloat(style.columnGap)
  const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
  if (!(minimumWidth > 0) || !Number.isFinite(columnGap) || !Number.isFinite(padding)) return null

  const contentWidth = clientWidth - padding
  return Math.max(1, Math.floor((contentWidth + columnGap) / (minimumWidth + columnGap)))
}
