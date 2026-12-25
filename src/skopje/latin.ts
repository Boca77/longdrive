const LETTERS: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ѓ: 'gj',
  е: 'e',
  ж: 'ž',
  з: 'z',
  ѕ: 'dz',
  и: 'i',
  ј: 'j',
  к: 'k',
  л: 'l',
  љ: 'lj',
  м: 'm',
  н: 'n',
  њ: 'nj',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  ќ: 'kj',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'č',
  џ: 'dž',
  ш: 'š',
};

/** A name as it is written in Latin letters, like the rest of what the game says about the city. */
export const latin = (text: string): string =>
  text.replace(/\p{Script=Cyrillic}/gu, (c) => {
    const small = c.toLowerCase();
    const l = LETTERS[small];
    if (!l) return c;
    return c === small ? l : l[0]!.toUpperCase() + l.slice(1);
  });
