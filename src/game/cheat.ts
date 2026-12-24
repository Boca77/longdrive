/** Listens for a word being typed, on whatever keyboard and in whatever alphabet it is set to. */
export class Password {
  /** The word by the letters that come out, and by the keys pressed for them. */
  private readonly typed = ['', ''];

  constructor(
    private readonly word: string,
    /** The same word in other alphabets. */
    private readonly others: readonly string[] = [],
  ) {}

  /** Returns whether this key completes it. */
  press(e: { key: string; code: string }): boolean {
    const { typed, word } = this;
    const by = [e.key.toLowerCase(), /^Key[A-Z]$/.test(e.code) ? e.code[3]!.toLowerCase() : '?'];
    by.forEach((c, i) => {
      if (c.length === 1) typed[i] = (typed[i]! + c).slice(-word.length);
    });
    const said = typed.some((t) => t === word || this.others.includes(t));
    if (said) typed.fill('');
    return said;
  }
}
