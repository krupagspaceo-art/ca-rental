import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n';
import { SocialButtons } from './SocialButtons';

describe('SocialButtons', () => {
  it('renders the Google and Apple buttons with no note initially', () => {
    render(<SocialButtons />);
    expect(screen.getByTestId('social-google')).toBeInTheDocument();
    expect(screen.getByTestId('social-apple')).toBeInTheDocument();
    expect(screen.queryByTestId('social-note')).not.toBeInTheDocument();
  });

  it('shows a coming-soon note when a provider is clicked', async () => {
    render(<SocialButtons />);
    await userEvent.click(screen.getByTestId('social-google'));
    expect(screen.getByTestId('social-note')).toBeInTheDocument();
  });
});
