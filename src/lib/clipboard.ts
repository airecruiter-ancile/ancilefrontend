// navigator.clipboard only exists in a secure context (HTTPS, or localhost).
// The app is reachable in production over plain HTTP via a bare IP address,
// which the browser does not treat as secure, so navigator.clipboard is
// undefined there — calling .writeText on it throws. Falls back to the
// legacy execCommand('copy') path (via a temporary off-screen textarea),
// which has no secure-context requirement.
export function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text);
  }

  return new Promise((resolve, reject) => {
    // Both real callers (ProductDetailsDialog, CreatePaymentLinkDialog) run
    // inside a Radix Dialog, which traps focus within itself. Appending the
    // textarea straight to document.body puts it OUTSIDE that trap — calling
    // .select() (which focuses it first) gets immediately reverted by the
    // trap's focus guard, so the selection never sticks and execCommand
    // silently copies nothing. Anchoring next to whatever element currently
    // has focus (the button that was just clicked, still inside the trap)
    // keeps the textarea in a focusable location the trap won't fight.
    const anchor = (document.activeElement as HTMLElement | null)?.parentElement ?? document.body;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    anchor.appendChild(textarea);
    textarea.select();

    try {
      const succeeded = document.execCommand('copy');
      if (succeeded) {
        resolve();
      } else {
        reject(new Error("execCommand('copy') failed"));
      }
    } catch (error) {
      reject(error);
    } finally {
      anchor.removeChild(textarea);
    }
  });
}
