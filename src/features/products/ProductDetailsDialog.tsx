import { Check, Copy, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useAppDispatch } from '@/app/hooks';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  useRegenerateProductKeyMutation,
  useRegenerateProductSecretMutation,
  useRevealProductSecretMutation,
} from '@/features/products/api';
import { toastPushed } from '@/features/ui/toastSlice';
import { parseApiError } from '@/lib/api/apiError';
import { copyToClipboard } from '@/lib/clipboard';
import type { Product } from '@/types/domain';

// ---- Mask helper -----------------------------------------------------------

function mask(value: string, visible = 3): string {
  if (!value) return '';
  return value.slice(0, visible) + '•'.repeat(14);
}

// ---- Icon button with tooltip ---------------------------------------------

function IconButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  spinning,
}: {
  icon: React.ElementType;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  spinning?: boolean;
}) {
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-8 w-8 shrink-0"
            onClick={onClick}
            disabled={disabled}
          >
            <Icon className={`h-4 w-4${spinning ? ' animate-spin' : ''}`} />
            <span className="sr-only">{label}</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// ---- Masked credential row ------------------------------------------------

function CredentialRow({
  label,
  value,
  onRegenerate,
  isRegenerating,
  onReveal,
  isRevealLoading,
}: {
  label: string;
  value: string;
  onRegenerate?: () => void;
  isRegenerating?: boolean;
  /** Called the first time the user reveals an empty value — e.g. to fetch
   *  and decrypt a stored secret on demand. Returns whether it succeeded;
   *  a false/thrown result keeps the row hidden instead of flipping to a
   *  "revealed" empty field. */
  onReveal?: () => Promise<boolean>;
  isRevealLoading?: boolean;
}) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const dispatch = useAppDispatch();

  const copy = () => {
    copyToClipboard(value)
      .then(() => {
        dispatch(toastPushed({ variant: 'success', message: `${label} copied.` }));
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {
        dispatch(toastPushed({ variant: 'destructive', message: `Couldn't copy ${label.toLowerCase()}.` }));
      });
  };

  const toggleReveal = async () => {
    if (revealed) {
      setRevealed(false);
      return;
    }
    if (!value && onReveal) {
      const ok = await onReveal();
      if (!ok) return;
    }
    setRevealed(true);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <Label className="flex-1">{label}</Label>
      </div>
      <div className="flex items-center gap-1">
        <Input
          readOnly
          value={revealed ? value : mask(value)}
          className="flex-1 font-mono text-xs"
        />
        <IconButton
          icon={revealed ? EyeOff : Eye}
          label={revealed ? 'Hide' : 'Reveal'}
          onClick={toggleReveal}
          disabled={isRevealLoading}
          spinning={isRevealLoading}
        />
        {copied ? (
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="h-8 w-8 shrink-0 bg-white hover:bg-white"
            disabled
          >
            <Check size={36} color="#15803d" strokeWidth={3} />
            <span className="sr-only">Copied</span>
          </Button>
        ) : (
          <IconButton icon={Copy} label="Copy to clipboard" onClick={copy} />
        )}
        {onRegenerate && (
          <IconButton
            icon={RefreshCw}
            label={`Regenerate ${label}`}
            onClick={onRegenerate}
            disabled={isRegenerating}
            spinning={isRegenerating}
          />
        )}
      </div>
    </div>
  );
}

// ---- Component -------------------------------------------------------------

interface Props {
  open: boolean;
  onClose: () => void;
  product: Product;
}

export function ProductDetailsDialog({ open, onClose, product }: Props) {
  const dispatch = useAppDispatch();
  const [regenerateKey, { isLoading: isRegeneratingKey }] = useRegenerateProductKeyMutation();
  const [regenerateSecret, { isLoading: isRegeneratingSecret }] = useRegenerateProductSecretMutation();
  const [revealSecret, { isLoading: isRevealingSecret }] = useRevealProductSecretMutation();

  const [newKey, setNewKey] = useState<string | null>(null);
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);

  const handleClose = () => {
    setNewKey(null);
    setNewSecret(null);
    setRevealedSecret(null);
    onClose();
  };

  // Load the existing secret (masked, same as Product Key) as soon as the
  // dialog opens, instead of waiting for the user to click Reveal — mirrors
  // Product Key, whose value is already on hand from the product list.
  // Fails silently (no toast) when a product has no secret configured yet;
  // that's a normal, expected state, not an error to surface.
  useEffect(() => {
    if (!open) return;
    setRevealedSecret(null);
    revealSecret(product.numericId)
      .unwrap()
      .then((result) => setRevealedSecret(result.productSecret))
      .catch(() => {
        /* no secret configured yet — leave blank */
      });
  }, [open, product.numericId, revealSecret]);

  const handleRegenerateKey = async () => {
    try {
      const result = await regenerateKey(product.numericId).unwrap();
      setNewKey(result.productKey);
      dispatch(toastPushed({ variant: 'success', message: 'Product key regenerated.' }));
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to regenerate product key.');
      dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
    }
  };

  const handleRegenerateSecret = async () => {
    try {
      const result = await regenerateSecret(product.numericId).unwrap();
      setNewSecret(result.productSecret);
      dispatch(
        toastPushed({
          variant: 'success',
          message: 'Secret regenerated. Copy it now — it will never be shown again.',
        }),
      );
    } catch (err) {
      const parsed = parseApiError(err, 'Failed to regenerate secret.');
      dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
    }
  };

  const handleRevealSecret = async (): Promise<boolean> => {
    try {
      const result = await revealSecret(product.numericId).unwrap();
      setRevealedSecret(result.productSecret);
      return true;
    } catch (err) {
      // Backend 404s with its own specific message either way (product not
      // found, or found but has no secret configured) — parseApiError's
      // fallback below only matters if the error shape itself is unexpected
      // (e.g. a network failure with no backend envelope at all).
      const parsed = parseApiError(err, 'No secret configured for this product yet — regenerate to create one.');
      dispatch(toastPushed({ variant: 'destructive', message: parsed.message }));
      return false;
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Product Credentials — {product.name}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <CredentialRow
            label="Product Key"
            value={newKey ?? product.productKey ?? ''}
            onRegenerate={handleRegenerateKey}
            isRegenerating={isRegeneratingKey}
          />

          {/*
            The stored secret is encrypted server-side and never included in
            the product record (security-auditor.AGENT.md) — so this starts
            blank. newSecret (just regenerated) or revealedSecret (fetched
            on demand via reveal-secret, decrypting the existing value
            without invalidating it) are the only two ways this ever shows
            a real value.
          */}
          <CredentialRow
            label="Product Secret"
            value={newSecret ?? revealedSecret ?? ''}
            onRegenerate={handleRegenerateSecret}
            isRegenerating={isRegeneratingSecret}
            onReveal={handleRevealSecret}
            isRevealLoading={isRevealingSecret}
          />
        </div>

        <DialogFooter>
          <Button type="button" onClick={handleClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
