function remaining(items) {
  return items.filter(item => item.done === false).length
}
function visible(items, active) {
  return items
}
const label = 'Today'
