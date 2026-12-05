import { Link } from 'react-router-dom';
import { useTabNavigate } from '../../hooks/useHistoryNavigation';

type Props = Omit<React.ComponentProps<typeof Link>, 'to' | 'onClick'> & { to: string };

/**
 * A main-navigation link. It is still a real link (open in a new tab works),
 * but a plain click moves through history the way an app's tab bar does.
 */
export function TabLink({ to, ...props }: Props) {
  const tabNavigate = useTabNavigate();
  return (
    <Link
      to={to}
      {...props}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        tabNavigate(to);
      }}
    />
  );
}
