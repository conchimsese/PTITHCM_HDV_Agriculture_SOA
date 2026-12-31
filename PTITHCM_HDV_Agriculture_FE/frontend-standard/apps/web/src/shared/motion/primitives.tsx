import { useEffect, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const EASE_DRAWER = [0.32, 0.72, 0, 1] as const;
export const SPRING_TAB = {
  type: 'spring' as const,
  stiffness: 520,
  damping: 38,
  mass: 0.7,
};

interface MotionModalProps {
  open: boolean;
  onClose: () => void;
  backdropClassName?: string;
  containerClassName?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  closeOnBackdrop?: boolean;
  children: ReactNode;
}

export function MotionModal({
  open,
  onClose,
  backdropClassName = 'modal-backdrop',
  containerClassName = 'modal-container',
  ariaLabel,
  ariaLabelledBy,
  closeOnBackdrop = true,
  children,
}: MotionModalProps) {
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!open || !closeOnBackdrop) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, closeOnBackdrop, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className={backdropClassName}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0.12 : 0.18, ease: EASE_OUT }}
          onClick={() => {
            if (closeOnBackdrop) onClose();
          }}
        >
          <motion.div
            className={containerClassName}
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: reduce ? 0.12 : 0.22, ease: EASE_OUT }}
            onClick={(event) => event.stopPropagation()}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface MotionDisclosureProps {
  open: boolean;
  panelKey?: string;
  direction?: 'down' | 'right';
  className?: string;
  id?: string;
  children: ReactNode;
}

export function MotionDisclosure({
  open,
  panelKey = 'panel',
  direction = 'down',
  className,
  id,
  children,
}: MotionDisclosureProps) {
  const reduce = useReducedMotion();
  const closedOffset = reduce
    ? {}
    : direction === 'right'
      ? { x: 14, y: 0 }
      : { x: 0, y: -6 };

  return (
    <AnimatePresence mode="wait">
      {open && (
        <motion.div
          key={panelKey}
          id={id}
          className={className}
          initial={{ opacity: 0, ...closedOffset }}
          animate={{ opacity: 1, x: 0, y: 0 }}
          exit={{ opacity: 0, ...closedOffset }}
          transition={{ duration: reduce ? 0.12 : 0.2, ease: EASE_OUT }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function MotionTabPill({
  layoutId,
  className,
}: {
  layoutId: string;
  className: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.span
      aria-hidden="true"
      layoutId={layoutId}
      className={className}
      transition={reduce ? { duration: 0 } : SPRING_TAB}
    />
  );
}

interface MotionBannerProps {
  show: boolean;
  bannerKey?: string;
  className?: string;
  role?: 'status' | 'alert';
  children: ReactNode;
}

export function MotionBanner({
  show,
  bannerKey = 'banner',
  className,
  role = 'status',
  children,
}: MotionBannerProps) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence mode="wait">
      {show && (
        <motion.div
          key={bannerKey}
          className={className}
          role={role}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
          animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
          transition={{ duration: reduce ? 0.12 : 0.18, ease: EASE_OUT }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
