import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n';
import { LanguageToggle } from './LanguageToggle';
import { LANGUAGE_STORAGE_KEY } from '../i18n';

describe('LanguageToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.dir = 'ltr';
    document.documentElement.lang = 'en';
  });

  it('switches to Arabic: sets dir=rtl, lang=ar, and persists the choice', async () => {
    render(<LanguageToggle />);
    await userEvent.click(screen.getByTestId('lang-ar'));
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('ar');
  });

  it('switches back to English: sets dir=ltr', async () => {
    render(<LanguageToggle />);
    await userEvent.click(screen.getByTestId('lang-ar'));
    await userEvent.click(screen.getByTestId('lang-en'));
    expect(document.documentElement.dir).toBe('ltr');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
  });
});
