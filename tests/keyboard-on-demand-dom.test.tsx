// @vitest-environment happy-dom
import { bridge, resetBridge } from './dom/bridge';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import type { AppInfo } from '../src/shared/domain';
import { typingTarget, useKeyboardOnDemand } from '../src/ui/WindowFrame';

function Harness({ overlay }: { overlay: boolean }) {
  useKeyboardOnDemand({ overlay } as AppInfo);
  return (
    <div>
      <input data-testid="input-default" />
      {(['text', 'search', 'url', 'tel', 'email', 'password', 'number', 'date', 'time'] as const).map((type) => (
        <input key={type} type={type} data-testid={`input-${type}`} />
      ))}
      <textarea data-testid="textarea" />
      <div contentEditable="true" data-testid="ce-true" />
      <div contentEditable="plaintext-only" data-testid="ce-plaintext" />
      <button type="button" data-needs-keyboard data-testid="needs-kb">
        <span data-testid="needs-kb-child">Record</span>
      </button>

      {(['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'color', 'file'] as const).map((type) => (
        <input key={type} type={type} data-testid={`non-typing-${type}`} />
      ))}
      <div contentEditable="false" data-testid="ce-false" />
      <div data-testid="plain-div" />
      <button type="button" data-testid="plain-button">
        Close
      </button>
    </div>
  );
}

afterEach(() => {
  cleanup();
  resetBridge();
  vi.restoreAllMocks();
});

describe('useKeyboardOnDemand DOM contract', () => {
  it.each([true, false])(
    'calls setKeyboard(true) only for typingTarget elements when document.hasFocus() is %s',
    (hasFocus) => {
      vi.spyOn(document, 'hasFocus').mockReturnValue(hasFocus);
      const { getByTestId } = render(<Harness overlay={true} />);

      const positiveIds = [
        'input-default',
        'input-text',
        'input-search',
        'input-url',
        'input-tel',
        'input-email',
        'input-password',
        'input-number',
        'input-date',
        'input-time',
        'textarea',
        'ce-true',
        'ce-plaintext',
        'needs-kb',
        'needs-kb-child',
      ];
      for (const id of positiveIds) {
        bridge.setKeyboard.mockClear();
        const el = getByTestId(id);
        expect(el.closest(typingTarget), id).not.toBeNull();
        fireEvent.pointerDown(el);
        expect(bridge.setKeyboard, id).toHaveBeenCalledTimes(1);
        expect(bridge.setKeyboard, id).toHaveBeenCalledWith(true);
      }

      const negativeIds = [
        'non-typing-checkbox',
        'non-typing-radio',
        'non-typing-range',
        'non-typing-button',
        'non-typing-submit',
        'non-typing-reset',
        'non-typing-color',
        'non-typing-file',
        'ce-false',
        'plain-div',
        'plain-button',
      ];
      for (const id of negativeIds) {
        bridge.setKeyboard.mockClear();
        const el = getByTestId(id);
        expect(el.closest(typingTarget), id).toBeNull();
        fireEvent.pointerDown(el);
        expect(bridge.setKeyboard, id).not.toHaveBeenCalled();
      }
    },
  );
});
