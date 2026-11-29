/**
 * True while an input method (Japanese, Chinese, Korean…) is composing: its Enter confirms a character choice and its
 * arrow keys move between candidates, so custom key handling must leave those keys alone. keyCode 229 covers Safari,
 * which reports the confirming Enter after composition has already ended.
 */
export const composing = (event: { nativeEvent: KeyboardEvent; keyCode: number }) => event.nativeEvent.isComposing || event.keyCode === 229;
