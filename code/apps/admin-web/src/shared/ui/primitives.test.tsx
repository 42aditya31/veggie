import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Avatar, Button, initials, Notice, PinBoxes, TextField } from '.';

function ControlledPin({ onChange }: { onChange?: (v: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <PinBoxes
      label="PIN"
      length={6}
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange?.(v);
      }}
    />
  );
}

describe('PinBoxes (03 C.4.1)', () => {
  it('is one numeric input named by its label with six boxes', () => {
    const { container } = render(<ControlledPin />);
    const input = screen.getByLabelText('PIN');
    expect(input).toHaveAttribute('inputmode', 'numeric');
    expect(input).toHaveAttribute('type', 'password');
    expect(container.querySelectorAll('[data-pin-box]')).toHaveLength(6);
  });

  it.each([
    ['12a3', '123'],
    ['1234567', '123456'],
    ['12 34 56', '123456'],
    ['abc', ''],
  ])('keeps only digits, at most six: %s → %s', (typed, kept) => {
    const onChange = vi.fn();
    render(<ControlledPin onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('PIN'), { target: { value: typed } });
    expect(onChange).toHaveBeenLastCalledWith(kept);
  });

  it('fills one dot per digit', () => {
    const { container } = render(
      <PinBoxes label="PIN" length={6} value="123" onChange={vi.fn()} />,
    );
    expect(container.querySelectorAll('[data-pin-box][data-filled="true"]')).toHaveLength(3);
  });

  it('marks the input invalid on error', () => {
    render(<PinBoxes label="PIN" length={6} value="" onChange={vi.fn()} error />);
    expect(screen.getByLabelText('PIN')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('Button', () => {
  it('shows busy and blocks clicks while loading', () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Sign in
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Sign in' });
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('is a submit-safe plain button by default', () => {
    render(<Button>Go</Button>);
    expect(screen.getByRole('button', { name: 'Go' })).toHaveAttribute('type', 'button');
  });
});

describe('TextField', () => {
  it('links its label and flags errors', () => {
    render(<TextField label="Mobile number" affix="+91" error />);
    const input = screen.getByLabelText('Mobile number');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('+91')).toBeInTheDocument();
  });
});

describe('Avatar initials (03 C.3)', () => {
  it.each([
    ['Anil Shah', 'AS'],
    ['Mr. Ramesh Kumar', 'RK'],
    ['Pooja', 'P'],
    ['  sunita   rao  ', 'SR'],
  ])('%s → %s', (name, expected) => {
    expect(initials(name)).toBe(expected);
  });

  it('hides the initials from screen readers', () => {
    render(<Avatar name="Anil Shah" />);
    expect(screen.getByText('AS')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('Notice', () => {
  it('is an alert for danger and a status otherwise', () => {
    render(
      <>
        <Notice tone="danger">Bad</Notice>
        <Notice tone="info">Fine</Notice>
      </>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Bad');
    expect(screen.getByRole('status')).toHaveTextContent('Fine');
  });
});
