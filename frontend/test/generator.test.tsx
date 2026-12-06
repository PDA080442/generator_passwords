import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { STANDARD_SETS, estimatePassword } from '@gp/generator-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULTS } from '../src/app/settings';
import { formatNumber } from '../src/i18n';
import PasswordPage from '../src/pages/PasswordPage';
import PinPage from '../src/pages/PinPage';
import { RulesCard } from '../src/components/RulesCard';
import { renderApp } from './helpers';

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Promise.reject(new TypeError('offline'))),
  );
  localStorage.clear();
});

const lengthInput = () => screen.getByRole('spinbutton', { name: 'Длина' });

describe('main generator screen (Э4)', () => {
  it('shows a value of the chosen length and the exact entropy of the core', () => {
    renderApp(<PasswordPage />);
    const out = screen.getByTestId('result');
    expect([...(out.textContent ?? '')]).toHaveLength(16);
    const est = estimatePassword({
      length: 16,
      sets: [STANDARD_SETS.lower, STANDARD_SETS.upper, STANDARD_SETS.digits, STANDARD_SETS.special],
      requireEachSet: true,
      excludeAmbiguous: false,
      excludeChars: '',
    });
    expect(screen.getByTestId('bits').textContent).toBe(formatNumber('ru', est.entropyBits, 1));
  });

  it('keeps slider and number field in sync and clamps out-of-range input', () => {
    renderApp(<PasswordPage />);
    fireEvent.change(screen.getByRole('slider', { name: 'Длина' }), { target: { value: '30' } });
    expect(lengthInput()).toHaveValue(30);
    expect([...(screen.getByTestId('result').textContent ?? '')]).toHaveLength(30);
    fireEvent.change(lengthInput(), { target: { value: '9999' } });
    fireEvent.blur(lengthInput());
    expect(lengthInput()).toHaveValue(256);
    expect(screen.getByText(/приведено к допустимому/)).toBeInTheDocument();
  });

  it('explains when the length is shorter than the number of required sets', () => {
    renderApp(<PasswordPage />);
    fireEvent.change(lengthInput(), { target: { value: '3' } });
    expect(screen.getByRole('alert').textContent).toMatch(/меньше числа обязательных наборов/);
    expect(screen.getByRole('button', { name: /Скопировать/ })).toBeDisabled();
  });

  it('explains when no character set is selected', () => {
    renderApp(<PasswordPage />);
    for (const name of ['A–Z', 'a–z', '0–9', '!@#$%'])
      fireEvent.click(screen.getByRole('switch', { name }));
    expect(screen.getByRole('alert').textContent).toMatch(/Не выбран ни один набор/);
  });

  it('switches to the own-password estimate after manual edit', async () => {
    renderApp(<PasswordPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Править' }));
    fireEvent.change(screen.getByLabelText('Правка пароля'), { target: { value: 'password1' } });
    await waitFor(() =>
      expect(screen.getByTestId('estimate-note').textContent).toMatch(/изменено вручную/),
    );
    expect(Number(screen.getByTestId('bits').textContent?.replace(',', '.'))).toBeLessThan(30);
  });

  it('never writes the generated value to localStorage; history is off by default', () => {
    renderApp(<PasswordPage />);
    const v = screen.getByTestId('result').textContent ?? '';
    fireEvent.click(screen.getByRole('button', { name: 'Ещё' }));
    fireEvent.change(lengthInput(), { target: { value: '20' } });
    const v2 = screen.getByTestId('result').textContent ?? '';
    const dump = JSON.stringify({ ...localStorage });
    expect(dump.includes(v)).toBe(false);
    expect(dump.includes(v2)).toBe(false);
    expect(screen.queryByTestId('history')).toBeNull();
  });

  it('PIN screen generates digits only', () => {
    renderApp(<PinPage />, { path: '/pin' });
    expect(screen.getByTestId('result').textContent).toMatch(/^\d{6}$/);
    expect(DEFAULTS.pin.excludeWeak).toBe(true);
  });
});

describe('site rules card (ФТ-11)', () => {
  it('shows unrecognised fragments and applies recognised rules', async () => {
    renderApp(<RulesCard />);
    fireEvent.change(screen.getByLabelText(/Вставьте текст требований/), {
      target: { value: 'Пароль от 10 до 12 символов. Должен понравиться коту.' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Разобрать' }));
    });
    expect(
      within(screen.getByTestId('rules-unrecognized')).getByText(/понравиться коту/),
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    });
    expect(screen.getByTestId('rules-applied')).toBeInTheDocument();
  });

  it('reports an unavailable rules database without breaking', async () => {
    renderApp(<RulesCard />);
    expect(await screen.findByText(/База правил недоступна/)).toBeInTheDocument();
  });
});
