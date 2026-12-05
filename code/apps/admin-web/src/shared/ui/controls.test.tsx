import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  ChipGroup,
  ConfirmDialog,
  DateField,
  Drawer,
  EmptyState,
  ErrorState,
  Lightbox,
  LockedValue,
  Modal,
  PinOnceDialog,
  SearchPill,
  SegmentedControl,
  Select,
  StatCard,
  Skeleton,
  StatusChip,
  StickySaveBar,
  TextField,
  Toggle,
} from '.';

describe('Toggle (03 B.14)', () => {
  it('is a labelled switch that reports the flipped value', () => {
    const onChange = vi.fn();
    render(<Toggle checked label="In stock" onChange={onChange} />);
    const toggle = screen.getByRole('switch', { name: 'In stock' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('can carry a longer accessible name than its visible text', () => {
    render(<Toggle checked={false} label="Out" ariaLabel="Tomato in stock" onChange={vi.fn()} />);
    expect(screen.getByRole('switch', { name: 'Tomato in stock' })).toHaveTextContent('Out');
  });
});

function Cats() {
  const [value, setValue] = useState<number | null>(null);
  return (
    <ChipGroup
      label="Category"
      value={value}
      onChange={setValue}
      options={[
        { value: null, label: 'All' },
        { value: 1, label: 'Vegetables' },
        { value: 2, label: 'Leafy' },
      ]}
    />
  );
}

describe('ChipGroup (03 B.14 single select)', () => {
  it('is a radiogroup; only the selected chip is in the tab order', () => {
    render(<Cats />);
    expect(screen.getByRole('radiogroup', { name: 'Category' })).toBeInTheDocument();
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1]);
  });

  it('selects on click and moves with the arrow keys', () => {
    render(<Cats />);
    fireEvent.click(screen.getByRole('radio', { name: 'Leafy' }));
    expect(screen.getByRole('radio', { name: 'Leafy' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Leafy' }), { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: 'All' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'All' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('radio', { name: 'All' }), { key: 'ArrowLeft' });
    expect(screen.getByRole('radio', { name: 'Leafy' })).toHaveAttribute('aria-checked', 'true');
  });
});

describe('ChipGroup counts', () => {
  it('shows a count after the label, inside the chip name', () => {
    render(
      <ChipGroup
        label="Filter"
        value="all"
        onChange={vi.fn()}
        options={[
          { value: 'all', label: 'All', count: 24 },
          { value: 'out', label: 'Out of stock', count: 2 },
        ]}
      />,
    );
    expect(screen.getByRole('radio', { name: 'All 24' })).toBeInTheDocument();
    expect(screen.getByText('2')).toHaveClass(/count/);
  });
});

describe('SearchPill', () => {
  it('is a search box named by its placeholder', () => {
    const onChange = vi.fn();
    render(<SearchPill placeholder="Find a product" value="" onChange={onChange} />);
    const box = screen.getByRole('searchbox', { name: 'Find a product' });
    fireEvent.change(box, { target: { value: 'tom' } });
    expect(onChange).toHaveBeenCalledWith('tom');
  });
});

describe('StickySaveBar', () => {
  it('is a named region', () => {
    render(<StickySaveBar label="Unsaved costs">2 costs entered</StickySaveBar>);
    expect(screen.getByRole('region', { name: 'Unsaved costs' })).toHaveTextContent(
      '2 costs entered',
    );
  });
});

function ModalHost({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
      >
        Open
      </button>
      {open ? (
        <Modal
          title="Review 1 cost entered"
          width={680}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
        >
          <button type="button">Back to edit</button>
        </Modal>
      ) : null}
    </>
  );
}

describe('Modal (03 B.14)', () => {
  it('is a labelled modal dialog that takes focus and gives it back when it closes', () => {
    const onClose = vi.fn();
    render(<ModalHost onClose={onClose} />);
    const opener = screen.getByRole('button', { name: 'Open' });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Review 1 cost entered' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('button', { name: 'Back to edit' })).toHaveFocus();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('closes on a scrim click but not on a click inside', () => {
    const onClose = vi.fn();
    render(<ModalHost onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('modal-scrim'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Esc even when focus fell out of the dialog (a button turned disabled)', () => {
    const onClose = vi.fn();
    render(<ModalHost onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('makes the page behind inert while open, but not the live toast region', () => {
    const { container } = render(<ModalHost onClose={vi.fn()} />);
    const live = document.createElement('div');
    live.setAttribute('data-overlay-keep', '');
    document.body.append(live);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(container).toHaveAttribute('inert');
    expect(live).not.toHaveAttribute('inert');
    expect(screen.getByRole('dialog').closest('[inert]')).toBeNull();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(container).not.toHaveAttribute('inert');
    live.remove();
  });

  it('keeps Tab inside the dialog', () => {
    render(<ModalHost onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    const only = screen.getByRole('button', { name: 'Back to edit' });
    fireEvent.keyDown(only, { key: 'Tab' });
    expect(only).toHaveFocus();
    fireEvent.keyDown(only, { key: 'Tab', shiftKey: true });
    expect(only).toHaveFocus();
  });
});

describe('states', () => {
  it('EmptyState compact is one line of text', () => {
    render(<EmptyState compact title="No products match." />);
    expect(screen.getByText('No products match.')).toBeInTheDocument();
  });

  it('ErrorState offers a retry and the request reference', () => {
    const onRetry = vi.fn();
    render(<ErrorState onRetry={onRetry} requestId="0b9f6c1e-6a52-4b2a" />);
    expect(screen.getByText("Couldn't load this.")).toBeInTheDocument();
    expect(screen.getByText('Ref 0b9f6c1e')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('LockedValue is a lock named "Hidden" (03 B.7)', () => {
    render(<LockedValue />);
    expect(screen.getByRole('img', { name: 'Hidden' })).toBeInTheDocument();
  });

  it('Skeleton is hidden from assistive tech', () => {
    const { container } = render(<Skeleton width={120} height={16} />);
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
  });
});

function DrawerHost({ onDrawerClose }: { onDrawerClose: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <Drawer
      title="Edit product"
      sub="Vegetables · ID 1 · changes go live on the POS"
      icon="leaf"
      width={720}
      onClose={onDrawerClose}
      footer={
        <button
          type="button"
          onClick={() => {
            setConfirming(true);
          }}
        >
          Delete product
        </button>
      }
    >
      <input aria-label="Name" />
      {confirming ? (
        <ConfirmDialog
          title="Delete Tomato?"
          body="It disappears from Admin and the POS. Past bills keep it."
          confirmLabel="Delete product"
          tone="danger"
          onConfirm={vi.fn()}
          onCancel={() => {
            setConfirming(false);
          }}
        />
      ) : null}
    </Drawer>
  );
}

describe('Drawer and ConfirmDialog (03 B.14, C.18.2)', () => {
  it('is a labelled modal dialog with its sub line, a Close button and a scrim', () => {
    const onClose = vi.fn();
    render(<DrawerHost onDrawerClose={onClose} />);
    const drawer = screen.getByRole('dialog', { name: 'Edit product' });
    expect(drawer).toHaveAttribute('aria-modal', 'true');
    expect(drawer).toHaveTextContent('Vegetables · ID 1 · changes go live on the POS');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByTestId('drawer-scrim'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('Esc in a confirm over the drawer closes only the confirm; focus starts on Cancel', () => {
    const onClose = vi.fn();
    render(<DrawerHost onDrawerClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete product' }));
    const confirm = screen.getByRole('dialog', { name: 'Delete Tomato?' });
    expect(within(confirm).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(
      within(confirm).getByText('It disappears from Admin and the POS. Past bills keep it.'),
    ).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Delete Tomato?' })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('TextField suffix', () => {
  it('shows a unit after the value', () => {
    render(<TextField label="Margin" suffix="%" value="40" onChange={vi.fn()} />);
    expect(screen.getByRole('textbox', { name: 'Margin' })).toHaveValue('40');
    expect(screen.getByText('%')).toBeInTheDocument();
  });
});

function Tabs() {
  const [tab, setTab] = useState('overview');
  return (
    <>
      <SegmentedControl
        label="Stock sections"
        width={420}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'overview', label: 'Overview', controls: 'p-overview' },
          { value: 'wastage', label: 'Wastage', controls: 'p-wastage' },
          { value: 'mismatch', label: 'Mismatches · 2', controls: 'p-mismatch' },
        ]}
      />
      <div id="p-overview" />
    </>
  );
}

describe('SegmentedControl (03 B.14)', () => {
  it('is a tablist; arrows move the selection; the selected tab controls its panel', () => {
    render(<Tabs />);
    expect(screen.getByRole('tablist', { name: 'Stock sections' })).toBeInTheDocument();
    const overview = screen.getByRole('tab', { name: 'Overview' });
    expect(overview).toHaveAttribute('aria-selected', 'true');
    expect(overview).toHaveAttribute('aria-controls', 'p-overview');
    expect(screen.getByRole('tab', { name: 'Wastage' }).tabIndex).toBe(-1);
    fireEvent.keyDown(overview, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Wastage' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Wastage' })).toHaveFocus();
    fireEvent.click(screen.getByRole('tab', { name: 'Mismatches · 2' }));
    expect(screen.getByRole('tab', { name: 'Mismatches · 2' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});

describe('Select', () => {
  it('is a labelled native select', () => {
    const onChange = vi.fn();
    render(
      <Select
        label="Product"
        value="1"
        onChange={onChange}
        options={[
          { value: '1', label: 'Tomato (Tamatar)' },
          { value: '2', label: 'Onion (Pyaz)' },
        ]}
      />,
    );
    const select = screen.getByRole('combobox', { name: 'Product' });
    fireEvent.change(select, { target: { value: '2' } });
    expect(onChange).toHaveBeenCalledWith('2');
  });
});

describe('StatCard', () => {
  it('shows the label, value and sub caption with a tone', () => {
    render(<StatCard label="Running low" value="2" sub="Onion, Okra" tone="amber" />);
    const card = screen.getByRole('group', { name: 'Running low' });
    expect(card).toHaveTextContent('2');
    expect(card).toHaveTextContent('Onion, Okra');
    expect(screen.getByText('2')).toHaveClass(/amber/);
  });
});

describe('PinOnceDialog (03 C.18.3)', () => {
  it('shows the PIN once, reads it digit by digit and closes only with Done', () => {
    const onDone = vi.fn();
    render(
      <PinOnceDialog
        title="Imran Shaikh added · EMP-007"
        sub="POS login CSH-005 · Cashier"
        pin="4821"
        firstName="Imran"
        onDone={onDone}
      />,
    );
    const dialog = screen.getByRole('alertdialog', { name: 'Imran Shaikh added · EMP-007' });
    expect(dialog).toHaveTextContent('POS login CSH-005 · Cashier');
    expect(screen.getByLabelText('PIN 4 8 2 1')).toHaveTextContent('4821');
    expect(
      screen.getByText("Tell Imran this PIN now. It is shown only once and can't be seen again."),
    ).toBeInTheDocument();
    const done = screen.getByRole('button', { name: 'Done' });
    expect(done).toHaveFocus();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByTestId('modal-scrim')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('modal-scrim'));
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(done);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('adds the back-office line for a back-office PIN', () => {
    render(
      <PinOnceDialog
        title="Back-office PIN for Ravi Kumar"
        pin="123456"
        firstName="Ravi"
        backOffice
        onDone={vi.fn()}
      />,
    );
    expect(
      screen.getByText('They sign in with their mobile number and this PIN.'),
    ).toBeInTheDocument();
  });
});

describe('DateField and StatusChip', () => {
  it('DateField is a labelled native date input', () => {
    const onChange = vi.fn();
    render(<DateField label="Joining date" value="2026-12-05" onChange={onChange} />);
    const input = screen.getByLabelText('Joining date');
    expect(input).toHaveAttribute('type', 'date');
    fireEvent.change(input, { target: { value: '2026-12-01' } });
    expect(onChange).toHaveBeenCalledWith('2026-12-01');
  });

  it('StatusChip carries its tone', () => {
    render(<StatusChip tone="amber">Partial</StatusChip>);
    expect(screen.getByText('Partial')).toHaveClass(/amber/);
  });
});

describe('Lightbox (03 C.14 bill photo)', () => {
  it('shows the photo full screen; Close, Esc or a click closes it', () => {
    const onClose = vi.fn();
    render(<Lightbox src="/api/admin/v1/expense-photos/abc" alt="Bill photo" onClose={onClose} />);
    const dialog = screen.getByRole('dialog', { name: 'Bill photo' });
    expect(within(dialog).getByRole('img', { name: 'Bill photo' })).toHaveAttribute(
      'src',
      '/api/admin/v1/expense-photos/abc',
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.click(screen.getByTestId('lightbox-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
