import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import { ThemeProvider } from '../context/ThemeContext';
import { LandingPage } from '../pages/LandingPage';
import { formatTimeRemaining } from '../lib/utils';

describe('CampusPilot AI Frontend Tests', () => {
  it('renders LandingPage headline and demo CTA', () => {
    render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter>
            <LandingPage />
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>
    );
    expect(
      screen.getByRole('heading', { name: /Turn campus chaos into a conflict-free week/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Launch Interactive Demo/i)).toBeInTheDocument();
  });

  it('formats remaining and overdue deadlines accurately', () => {
    const overdue = formatTimeRemaining(new Date(Date.now() - 3600000 * 3).toISOString());
    expect(overdue.overdue).toBe(true);
    expect(overdue.label).toMatch(/Overdue/);

    const upcoming = formatTimeRemaining(new Date(Date.now() + 3600000 * 5).toISOString());
    expect(upcoming.overdue).toBe(false);
    expect(upcoming.urgent).toBe(true);
  });
});
