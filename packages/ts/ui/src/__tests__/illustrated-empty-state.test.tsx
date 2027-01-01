import { fireEvent, render, screen } from '@testing-library/react';
import { Calendar, FileText, Hash, Image, Link2, Plus, Tag, ToggleLeft, Type } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { IllustratedEmptyState } from '../illustrated-empty-state';

describe('IllustratedEmptyState', () => {
  it('renders copy and fires its actions', () => {
    const primary = vi.fn();
    const secondary = vi.fn();
    render(
      <IllustratedEmptyState
        icon={FileText}
        title="No articles yet"
        description="Write the first one."
        primary={{ label: 'New article', icon: Plus, kbd: 'N', onClick: primary }}
        secondary={{ label: 'Edit fields', onClick: secondary }}
      />,
    );
    expect(screen.getByText('No articles yet')).toBeInTheDocument();
    expect(screen.getByText('Write the first one.')).toBeInTheDocument();
    const p = screen.getByTestId('empty-primary');
    expect(p).toHaveTextContent('New article');
    expect(p).toHaveTextContent('N');
    fireEvent.click(p);
    fireEvent.click(screen.getByTestId('empty-secondary'));
    expect(primary).toHaveBeenCalledOnce();
    expect(secondary).toHaveBeenCalledOnce();
  });

  it('draws at most seven tiles, decoratively', () => {
    const { container } = render(
      <IllustratedEmptyState
        icon={FileText}
        satellites={[Type, Image, Tag, Hash, Link2, Calendar, ToggleLeft, Plus, Plus]}
        title="Empty"
      />,
    );
    expect(container.querySelectorAll('.es-sat')).toHaveLength(7);
    expect(container.querySelectorAll('.es-ring')).toHaveLength(4);
    expect(container.querySelector('.es-art')).toHaveAttribute('aria-hidden', 'true');
  });

  it('disables an action that is busy or disabled', () => {
    render(
      <IllustratedEmptyState
        icon={FileText}
        title="Stopped"
        primary={{ label: 'Start', kbd: 'S', onClick: () => {}, busy: true }}
        secondary={{ label: 'Back', onClick: () => {}, disabled: true }}
      />,
    );
    expect(screen.getByTestId('empty-primary')).toBeDisabled();
    expect(screen.getByTestId('empty-primary').querySelector('.animate-spin')).not.toBeNull();
    expect(screen.getByTestId('empty-secondary')).toBeDisabled();
  });

  it('renders no buttons without actions', () => {
    render(<IllustratedEmptyState icon={FileText} title="Empty" />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
