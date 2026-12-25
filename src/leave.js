export const confirmLeave = ({game, isLocal}) =>
  game.over ||
  confirm(
    isLocal
      ? 'Leave the game? It stays saved on this device.'
      : 'Leave the game? The others can continue without you. Open the same link to come back.'
  )

// Pages can't stop the back button. An extra history entry for the same address makes it land here first.
export function guardBackButton(session) {
  const address = location.hash
  addEventListener('popstate', () => {
    if (!session.game || history.state?.inGame || location.hash !== address) return
    if (confirmLeave(session)) location.replace('#')
    else history.forward()
  })
  // Browsers skip entries that were added before the player touched the page.
  return () => {
    if (session.game && !history.state?.inGame && navigator.userActivation?.hasBeenActive !== false)
      history.pushState({inGame: true}, '')
  }
}
