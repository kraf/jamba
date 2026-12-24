import {ROWS} from '../game.js'

const isNumber = row => row < 6
const capitalized = s => s[0].toUpperCase() + s.slice(1)

export const rowLabel = row => (isNumber(row) ? ROWS[row] : capitalized(ROWS[row]))
export const rowName = row => (isNumber(row) ? `${ROWS[row]}s` : capitalized(ROWS[row]))

export const COLUMNS = {
  down: {label: '↓ Down', help: 'Fill from top to bottom'},
  up: {label: '↑ Up', help: 'Fill from bottom to top'},
  free: {label: '↕ Free', help: 'Fill in any order'},
  call: {label: 'Call', help: 'Name the row after your first roll'}
}
