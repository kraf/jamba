// Tabs of one browser share an identity and count as one player. Returns whether the room is open in another tab.
export function watchOtherTab(code, onChange) {
  const channel = new BroadcastChannel(`jamba:${code}`)
  let found = false
  channel.onmessage = ({data}) => {
    if (data === 'hello') channel.postMessage('here')
    found = data !== 'bye'
    onChange()
  }
  channel.postMessage('hello')
  addEventListener('pagehide', () => channel.postMessage('bye'))
  return () => found
}
