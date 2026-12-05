import { Button } from '@chakra-ui/react';
import { useGoBack, useOpenedFromParent } from '../../hooks/useHistoryNavigation';

/**
 * A page's own Back button. It goes back through history when the page was
 * opened from `parent` (links to it pass `fromParent`), so that it and the
 * phone's Back button agree; opened any other way, it replaces the page with
 * `parent`.
 */
export function BackButton({ parent }: { parent: string }) {
  const goBack = useGoBack();
  const fromParent = useOpenedFromParent();
  return <Button variant="ghost" onClick={() => goBack(fromParent ? 1 : 0, parent)}>Back</Button>;
}
