// Curated avatar emoji: Emoji 12.0 or older, no skin-tone or gender ambiguity, so they render on old phones.
export const EMOJI_GROUPS: ReadonlyArray<{ key: "faces" | "animals" | "objects" | "symbols"; emoji: readonly string[] }> = [
  {
    key: "faces",
    emoji: ["😀","😃","😄","😁","😆","😅","🙂","😉","😊","😎","🤓","🧐","😇","🥰","😍","🤩","😋","😜","🤪","😝","🤑","🤫","🤔","😴","😌","😏","😬","😳","🥺","😢","😭","😱"],
  },
  {
    key: "animals",
    emoji: ["🐶","🐱","🐭","🐹","🐰","🦊","🐻","🐼","🐨","🐯","🦁","🐮","🐷","🐸","🐵","🐔","🐧","🐦","🐤","🦆","🦅","🦉","🐺","🐗"],
  },
  {
    key: "objects",
    emoji: ["🎩","👑","🎓","⛑️","💼","👓","🌂","🎒","🔦","🕯️","🔪","🔫","🛡️","💣","🔮","📿","💊","🔬","🔭","📚","📖","📝","✏️","🖊️"],
  },
  {
    key: "symbols",
    emoji: ["❤️","🧡","💛","💚","💙","💜","🖤","⭐","🌙","☀️","⚡","🔥","❄️","🌈","☘️","🎵"],
  },
];

export const AVATARS = EMOJI_GROUPS.flatMap((g) => g.emoji);
