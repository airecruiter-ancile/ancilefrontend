/**
 * A light stand-in for `@/components/ui/popover` in component tests.
 *
 * Opening a real Radix popover in jsdom costs 15–20 s of CPU per opening in
 * this environment (see SubscriptionActionsMenu.test.tsx), which makes a
 * suite of popup tests take minutes. This double keeps the parts of the Radix
 * API our components rely on — controlled `open` / `onOpenChange`, a trigger
 * that toggles, content portalled to <body>, `onOpenAutoFocus`,
 * `onCloseAutoFocus`, `onEscapeKeyDown` (Escape anywhere on the document) and
 * `onInteractOutside` (mousedown outside the content and the trigger) — so
 * the components' own behaviour is tested; real Radix is covered by the
 * browser checks.
 *
 * Use with: vi.mock('@/components/ui/popover', () => import('@/test/popoverDouble'));
 */
import {
  Children,
  cloneElement,
  createContext,
  forwardRef,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type HTMLAttributes,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

interface PopoverContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
  contentId: string;
  triggerRef: { current: HTMLElement | null };
}

const PopoverContext = createContext<PopoverContextValue | null>(null);

function usePopover(): PopoverContextValue {
  const context = useContext(PopoverContext);
  if (!context) throw new Error('Popover parts must be inside <Popover>');
  return context;
}

export function Popover({
  open: controlled,
  onOpenChange,
  children,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const [uncontrolled, setUncontrolled] = useState(false);
  const open = controlled ?? uncontrolled;
  const contentId = useId();
  const triggerRef = useRef<HTMLElement | null>(null);
  const setOpen = (next: boolean) => {
    if (controlled === undefined) setUncontrolled(next);
    onOpenChange?.(next);
  };
  return (
    <PopoverContext.Provider value={{ open, setOpen, contentId, triggerRef }}>{children}</PopoverContext.Provider>
  );
}

export function PopoverAnchor({ children }: { asChild?: boolean; children: ReactNode }) {
  return <>{children}</>;
}

export function PopoverTrigger({ children }: { asChild?: boolean; children: ReactElement }) {
  const { open, setOpen, contentId, triggerRef } = usePopover();
  const child = Children.only(children);
  if (!isValidElement<HTMLAttributes<HTMLElement> & { ref?: unknown }>(child)) return child;
  return cloneElement(child, {
    ref: (node: HTMLElement | null) => {
      triggerRef.current = node;
    },
    'aria-expanded': open,
    'aria-controls': open ? contentId : undefined,
    'data-state': open ? 'open' : 'closed',
    onClick: (event: MouseEvent<HTMLElement>) => {
      child.props.onClick?.(event);
      if (!event.defaultPrevented) setOpen(!open);
    },
  } as Partial<HTMLAttributes<HTMLElement>>);
}

interface PreventableEvent {
  defaultPrevented: boolean;
  preventDefault: () => void;
}

function preventable<T extends object>(extra: T): T & PreventableEvent {
  const event = {
    ...extra,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true;
    },
  };
  return event;
}

type ContentProps = HTMLAttributes<HTMLDivElement> & {
  side?: string;
  align?: string;
  sideOffset?: number;
  collisionPadding?: number;
  onOpenAutoFocus?: (event: PreventableEvent & { currentTarget: HTMLElement }) => void;
  onCloseAutoFocus?: (event: PreventableEvent) => void;
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  onInteractOutside?: (event: PreventableEvent & { target: EventTarget | null }) => void;
};

export const PopoverContent = forwardRef<HTMLDivElement, ContentProps>(function PopoverContent(
  {
    onOpenAutoFocus,
    onCloseAutoFocus,
    onEscapeKeyDown,
    onInteractOutside,
    children,
    ...rest
  },
  forwardedRef,
) {
  // Positioning is Radix's job; the double renders in place.
  const { side, align, sideOffset, collisionPadding, ...props } = rest;
  void [side, align, sideOffset, collisionPadding];
  const { open, setOpen, contentId, triggerRef } = usePopover();
  const contentRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(forwardedRef, () => contentRef.current as HTMLDivElement);
  const handlers = useRef({ onOpenAutoFocus, onCloseAutoFocus, onEscapeKeyDown, onInteractOutside, setOpen });
  handlers.current = { onOpenAutoFocus, onCloseAutoFocus, onEscapeKeyDown, onInteractOutside, setOpen };
  /** Like Radix: after a click outside, closing doesn't pull the focus back to the trigger. */
  const interactedOutside = useRef(false);

  useEffect(() => {
    if (!open) return;
    const content = contentRef.current;
    if (content) {
      const event = preventable({ currentTarget: content });
      handlers.current.onOpenAutoFocus?.(event);
      if (!event.defaultPrevented) {
        content.querySelector<HTMLElement>('button, input, [tabindex]:not([tabindex="-1"])')?.focus();
      }
    }
    interactedOutside.current = false;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      handlers.current.onEscapeKeyDown?.(event);
      if (!event.defaultPrevented) handlers.current.setOpen(false);
    };
    const onMouseDown = (event: globalThis.MouseEvent) => {
      const target = event.target as Node | null;
      if (target && (contentRef.current?.contains(target) || triggerRef.current?.contains(target))) return;
      const outside = preventable({ target: event.target });
      handlers.current.onInteractOutside?.(outside);
      if (!outside.defaultPrevented) {
        interactedOutside.current = true;
        handlers.current.setOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [open, triggerRef]);

  // Radix returns the focus to the trigger when it closes, unless prevented
  // or the popover was closed by a click outside.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) {
      const event = preventable({});
      handlers.current.onCloseAutoFocus?.(event);
      if (!event.defaultPrevented && !interactedOutside.current) triggerRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open, triggerRef]);

  if (!open) return null;
  return createPortal(
    <div ref={contentRef} role="dialog" id={contentId} data-state="open" {...props}>
      {children}
    </div>,
    document.body,
  );
});
