import { Button, Dialog, Portal, Text } from '@chakra-ui/react';
import { useCloseOnBack } from '../../hooks/useHistoryNavigation';

interface Props {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Whether the phone's Back button cancels the dialog (it does by default). */
  closeOnBack?: boolean;
}

/**
 * While open, the dialog has a history entry of its own (see `useCloseOnBack`).
 * A confirm action that leaves the page should go back with `useGoBack`, which
 * steps over that entry, rather than closing the dialog first.
 */
export function ConfirmDialog({ open, title, message, confirmLabel = 'Delete', loading, onConfirm, onCancel, closeOnBack = true }: Props) {
  useCloseOnBack(open, onCancel, closeOnBack);
  return (
    <Dialog.Root
      role="alertdialog"
      open={open}
      onOpenChange={(e) => { if (!e.open) onCancel(); }}
      placement="center"
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content mx={4} maxW="380px">
            <Dialog.Header>
              <Dialog.Title>{title}</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              <Text color="fg.muted">{message}</Text>
            </Dialog.Body>
            <Dialog.Footer>
              <Button variant="ghost" onClick={onCancel}>Cancel</Button>
              <Button colorPalette="red" onClick={onConfirm} loading={loading}>
                {confirmLabel}
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
