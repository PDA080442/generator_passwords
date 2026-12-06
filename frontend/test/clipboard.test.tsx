import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useClipboard } from '../src/app/clipboard';
import { ClipboardStatus } from '../src/components/ClipboardStatus';
import { installClipboard, renderApp, withUi } from './helpers';

function Probe({ value }: { value: string }) {
  const { copySecret } = useClipboard();
  return (
    <>
      <button type="button" onClick={() => void copySecret(value)}>
        copy
      </button>
      <ClipboardStatus />
    </>
  );
}

async function copyAndWait(seconds: number) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'copy' }));
  });
  await act(async () => {
    vi.advanceTimersByTime(seconds * 1000 + 1100);
  });
  await act(async () => {
    await Promise.resolve();
  });
}

describe('clipboard auto-clear (ФТ-10, ПР-10.1)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('clears when the clipboard still holds the copied value', async () => {
    const cb = installClipboard('ok');
    renderApp(<Probe value="S3cr3t!" />, { settings: withUi({ clipboardSeconds: 15 }) });
    await copyAndWait(15);
    expect(cb.writes).toEqual(['S3cr3t!', '']);
    expect(screen.getByTestId('clip-status')).toHaveAttribute('data-status', 'cleared');
  });

  it('leaves the clipboard alone when the content changed', async () => {
    const cb = installClipboard('ok');
    renderApp(<Probe value="S3cr3t!" />, { settings: withUi({ clipboardSeconds: 15 }) });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'copy' }));
    });
    cb.content = 'something else';
    await act(async () => {
      vi.advanceTimersByTime(16_100);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(cb.writes).toEqual(['S3cr3t!']);
    expect(cb.content).toBe('something else');
    expect(screen.getByTestId('clip-status')).toHaveAttribute('data-status', 'changed');
  });

  it('when reading is denied: no write, no success message, manual button shown', async () => {
    const cb = installClipboard('deny-read');
    renderApp(<Probe value="S3cr3t!" />, { settings: withUi({ clipboardSeconds: 15 }) });
    await copyAndWait(15);
    expect(cb.writes).toEqual(['S3cr3t!']);
    const st = screen.getByTestId('clip-status');
    expect(st).toHaveAttribute('data-status', 'unverifiable');
    expect(st.textContent).not.toMatch(/очищен/i);
    const btn = screen.getByRole('button', { name: 'Очистить буфер сейчас' });
    await act(async () => {
      fireEvent.click(btn);
    });
    expect(cb.writes).toEqual(['S3cr3t!', '']);
  });

  it('uses the 60 s default and counts down', async () => {
    installClipboard('ok');
    renderApp(<Probe value="x" />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'copy' }));
    });
    expect(screen.getByTestId('clip-status').textContent).toContain('60');
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.getByTestId('clip-status').textContent).toContain('30');
  });

  it('reports a failed copy honestly', async () => {
    installClipboard('deny-write');
    renderApp(<Probe value="x" />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'copy' }));
    });
    expect(screen.getByTestId('clip-status')).toHaveAttribute('data-status', 'copy-failed');
  });
});
