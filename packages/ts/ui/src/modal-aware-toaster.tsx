import type { ToasterProps } from 'sonner';
import { useModals } from './modal-context';
import { Toaster } from './sonner';

export function ModalAwareToaster({ position = 'bottom-right' }: Pick<ToasterProps, 'position'>) {
  const { activeId } = useModals();
  return <Toaster position={activeId ? 'bottom-left' : position} />;
}
