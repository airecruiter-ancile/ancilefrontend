import { Link } from 'react-router-dom';

/**
 * A count in a list cell that opens the filtered list behind it (e.g. a
 * company's clients). 0 has nothing to show, so it stays plain text.
 */
export function CountLink({ count, to, label }: { count: number; to: string; label: string }) {
  if (count <= 0) {
    return <>{count}</>;
  }
  return (
    <Link to={to} aria-label={label} className="font-medium text-primary hover:underline">
      {count}
    </Link>
  );
}
