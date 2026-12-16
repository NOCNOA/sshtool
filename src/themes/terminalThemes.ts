import type { ITheme } from '@xterm/xterm';
import { APP_THEMES, getTerminalThemeById } from './themes';

export interface TerminalThemePreset {
  id: string;
  name: string;
  zhName: string;
  mode: 'dark' | 'light';
  theme: ITheme;
}

export const TERMINAL_THEMES: TerminalThemePreset[] = APP_THEMES.map((t) => ({
  id: t.id,
  name: t.name,
  zhName: t.zhName,
  mode: t.mode,
  theme: t.terminal,
}));

export function getTerminalTheme(id?: string): ITheme {
  // Backwards compatibility for old github-light id
  if (id === 'github-light') {
    return getTerminalThemeById('snow-minimal');
  }
  return getTerminalThemeById(id);
}
