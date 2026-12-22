import { toast } from 'sonner';

export async function copyText(
  text: string,
  success = 'Copied',
  failure = 'Could not copy',
): Promise<boolean> {
  try {
    if (!navigator.clipboard) throw new Error('no clipboard');
    await navigator.clipboard.writeText(text);
    toast.success(success);
    return true;
  } catch {
    toast.error(failure);
    return false;
  }
}
