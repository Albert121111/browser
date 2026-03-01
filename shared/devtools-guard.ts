export type KeyboardInputLike = {
  key?: string;
  code?: string;
  control?: boolean;
  meta?: boolean;
  alt?: boolean;
  shift?: boolean;
};

const toLower = (value: string | undefined): string => (value ?? '').toLowerCase();

export const isDevToolsShortcut = (input: KeyboardInputLike): boolean => {
  const key = toLower(input.key);
  const code = toLower(input.code);
  const ctrlOrMeta = input.control === true || input.meta === true;

  if (key === 'f12' || code === 'f12') {
    return true;
  }

  if (!ctrlOrMeta) {
    return false;
  }

  if (input.shift === true && (key === 'i' || key === 'j' || code === 'keyi' || code === 'keyj')) {
    return true;
  }

  return false;
};

export const canOpenDevTools = (developerMode: boolean, input: KeyboardInputLike): boolean => developerMode || !isDevToolsShortcut(input);
