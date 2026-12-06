import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from './AuthContext';
import { authService } from '../services/authService';

jest.mock('../services/authService', () => ({
  authService: {
    getCurrentUser: jest.fn(),
    login: jest.fn(),
    logout: jest.fn(),
  },
}));

const AuthHarness: React.FC = () => {
  const { user, isAuthenticated, error, login, logout, clearError } = useAuth();
  return (
    <div>
      <span data-testid="auth">{String(isAuthenticated)}</span>
      <span data-testid="email">{user?.email || 'none'}</span>
      <span data-testid="error">{error || ''}</span>
      <button onClick={() => void login('a@b.com', 'secret')}>Login</button>
      <button onClick={() => void logout()}>Logout</button>
      <button onClick={() => clearError()}>Clear</button>
    </div>
  );
};

describe('AuthContext', () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
  });

  test('initializes without token and handles login/logout', async () => {
    (authService.login as jest.Mock).mockResolvedValueOnce({
      token: 'tok-1',
      refreshToken: 'ref-1',
      user: { id: '1', email: 'a@b.com', firstName: 'A', lastName: 'B' },
    });
    (authService.logout as jest.Mock).mockResolvedValueOnce(undefined);

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByTestId('auth').textContent).toBe('true'));

    fireEvent.click(screen.getByText('Login'));
    await waitFor(() => expect(screen.getByTestId('email').textContent).toBe('a@b.com'));

    fireEvent.click(screen.getByText('Logout'));
    await waitFor(() => expect(screen.getByTestId('auth').textContent).toBe('false'));
  });

  test('clears expired token when getCurrentUser rejects', async () => {
    localStorage.setItem('accessToken', 'expired');
    (authService.getCurrentUser as jest.Mock).mockRejectedValueOnce(new Error('401'));

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByTestId('error').textContent).toBe('Session expired'));
    fireEvent.click(screen.getByText('Clear'));
    expect(screen.getByTestId('error').textContent).toBe('');
  });
});
