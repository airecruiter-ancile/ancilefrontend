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
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();

    try {
      const succeeded = document.execCommand('copy');
      succeeded ? resolve() : reject(new Error('execCommand(\'copy\') failed'));
    } catch (error) {
      reject(error);
    } finally {
      document.body.removeChild(textarea);
    }
  });
}
