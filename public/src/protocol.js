// Raise this when the messages or the format of a game change. Older pages are then told to reload.
export const PROTOCOL = 1
export const OUTDATED = 4001

export const [PING, PONG] = ['ping', 'pong']
export const isCode = text => /^[A-Z0-9]{6}$/.test(text)
