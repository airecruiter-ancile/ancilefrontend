import { Toaster as Sonner } from 'sonner';

type ToasterProps = React.ComponentProps<typeof Sonner>;

/**
 * shadcn/ui Sonner wrapper.
 *
 * Upstream's version reads the active theme from `next-themes`; this app has no
 * theme provider and no dark-mode toggle, so the theme is pinned to `light`.
 *
 * `richColors` gives each variant (success/error/warning/info) a matching
 * background, border, icon, and title color — a per-property className
 * override only reaches the container and description, leaving the title
 * and icon on Sonner's plain black defaults.
 *
 * `offset` clears the app's sticky `<TopBar />` (h-16 = 64px, see
 * app/layout/TopBar.tsx), which otherwise sits under the toast: Sonner's
 * toaster has a very high z-index and no awareness of in-page fixed headers.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      className="toaster group"
      position="top-right"
      richColors
      offset={{ top: '68px' }}
      toastOptions={{
        classNames: {
          toast:
            'group toast group-[.toaster]:shadow-lg',
          description: 'group-[.toast]:text-muted-foreground',
          actionButton:
            'group-[.toast]:bg-primary group-[.toast]:text-primary-foreground',
          cancelButton:
            'group-[.toast]:bg-muted group-[.toast]:text-muted-foreground',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
