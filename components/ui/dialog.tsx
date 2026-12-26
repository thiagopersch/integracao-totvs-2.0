"use client"

import * as React from "react"
import MuiDialog from "@mui/material/Dialog"
import IconButton from "@mui/material/IconButton"
import { Maximize2Icon, Minimize2Icon, XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { DIALOG_DURATION, FrozenWhileClosed, useDialogPresence, useDialogSizeTransition } from "@/components/ui/dialog-motion"
import { renderTrigger, useOpenState, type TriggerProps } from "@/components/ui/slot"
import { useDiscardGuard } from "@/components/ui/discard-guard"

type DialogContextValue = {
  open: boolean
  /** Closes through the "discard changes?" guard; opening is immediate. */
  setOpen: (open: boolean) => void
  titleId: string
  descriptionId: string
  paperProps: ReturnType<typeof useDiscardGuard>["paperProps"]
}
const DialogContext = React.createContext<DialogContextValue | null>(null)

function useDialog() {
  const ctx = React.useContext(DialogContext)
  if (!ctx) throw new Error("Dialog parts must be used inside <Dialog>")
  return ctx
}

type DialogProps = {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  children?: React.ReactNode
  /** Base UI compat (ignored: MUI dialogs are always modal). */
  modal?: boolean
  /**
   * Unsaved-changes state for the "discard changes?" question. Leave it out to let the dialog
   * detect edits by itself (typing/ticking inside it); pass it when the form knows better.
   */
  dirty?: boolean
}

function Dialog({ open, defaultOpen, onOpenChange, children, dirty }: DialogProps) {
  const [openState, setOpenState] = useOpenState(open, defaultOpen, onOpenChange)
  const present = useDialogPresence()
  const isOpen = openState && present
  const id = React.useId()
  const guard = useDiscardGuard({ open: isOpen, dirty })
  const { requestClose, paperProps } = guard
  const setOpen = React.useCallback(
    (next: boolean) => (next ? setOpenState(true) : requestClose(() => setOpenState(false))),
    [setOpenState, requestClose]
  )
  const value = React.useMemo(
    () => ({ open: isOpen, setOpen, titleId: `${id}-title`, descriptionId: `${id}-description`, paperProps }),
    [isOpen, setOpen, id, paperProps]
  )
  return (
    <DialogContext.Provider value={value}>
      {children}
      {guard.confirm}
    </DialogContext.Provider>
  )
}

/**
 * Closes the surrounding dialog through the "discard changes?" guard. Buttons labelled
 * "Cancelar"/"Fechar" are guarded automatically; use this for any other way out.
 */
function useDialogClose() {
  const { setOpen } = useDialog()
  return React.useCallback(() => setOpen(false), [setOpen])
}

function DialogTrigger(props: TriggerProps) {
  const { open, setOpen } = useDialog()
  return renderTrigger(props, { onClick: () => setOpen(true), "aria-haspopup": "dialog", "aria-expanded": open, "data-slot": "dialog-trigger" })
}

function DialogClose(props: TriggerProps & { variant?: React.ComponentProps<typeof Button>["variant"] }) {
  const { setOpen } = useDialog()
  const { variant: _variant, ...rest } = props
  return renderTrigger(rest, { onClick: () => setOpen(false), "data-slot": "dialog-close" })
}

function DialogPortal({ children }: { children?: React.ReactNode; container?: unknown }) {
  return <>{children}</>
}

function DialogOverlay(_props: { className?: string }) {
  return null
}

type DialogSize = "sm" | "md" | "lg" | "fullscreen"

/** Every dialog has the same box; the expand button (or `size="fullscreen"`) takes the large one. */
const DEFAULT_CLASSES = "h-auto max-h-[50dvh] w-[50dvw] max-w-[50dvw]"
const SIZE_CLASSES: Record<DialogSize, string> = {
  sm: DEFAULT_CLASSES,
  md: DEFAULT_CLASSES,
  lg: DEFAULT_CLASSES,
  fullscreen: "h-[90dvh] max-h-[90dvh] w-[90dvw] max-w-[90dvw]",
}

type DialogContentProps = Omit<React.ComponentProps<"div">, "title"> & {
  showCloseButton?: boolean
  headerActions?: React.ReactNode
  /** Portal target — defaults to document.body. Pass an element scoped to a CSS-scoped subtree (e.g. the mapeador prototipo preview) so descendant-selector styles still apply to the dialog's content. */
  container?: Element | React.RefObject<Element | null> | null
  /**
   * `sm`/`md`/`lg` share one box (50dvw, up to 50dvh) that the user can expand to 90dvw × 90dvh;
   * `fullscreen` opens already expanded (editors and previews).
   */
  size?: DialogSize
  /** Base UI compat. */
  initialFocus?: unknown
  finalFocus?: unknown
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  headerActions,
  container,
  size = "md",
  initialFocus: _initialFocus,
  finalFocus: _finalFocus,
  style,
  ...props
}: DialogContentProps) {
  const { open, setOpen, titleId, descriptionId, paperProps: guardProps } = useDialog()
  const resolvedContainer =
    container && typeof container === "object" && "current" in container ? () => container.current as Element : (container as Element | undefined)
  const [maximized, setMaximized] = React.useState(false)
  const requestedSize: DialogSize = maximized ? "fullscreen" : size
  // Kept while closing, so the box does not shrink in the middle of the exit animation.
  const [shownSize, setShownSize] = React.useState(requestedSize)
  if (open && shownSize !== requestedSize) setShownSize(requestedSize)
  if (!open && maximized) setMaximized(false)
  const paperRef = useDialogSizeTransition(shownSize)

  return (
    <MuiDialog
      open={open}
      onClose={() => setOpen(false)}
      container={resolvedContainer ?? undefined}
      maxWidth={false}
      transitionDuration={DIALOG_DURATION}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      slotProps={{
        paper: {
          "data-slot": "dialog-content",
          "data-size": shownSize,
          "data-state": open ? "open" : "closed",
          className: cn(
            "relative flex flex-col overflow-x-hidden overflow-y-auto text-sm",
            SIZE_CLASSES[shownSize],
            // Half a phone screen is unusable: small screens take almost all of it.
            shownSize !== "fullscreen" && "max-md:max-h-[92dvh]! max-md:w-[calc(100vw-1rem)]! max-md:max-w-[calc(100vw-1rem)]!",
            className
          ),
          style,
          sx: { m: 0, borderRadius: 4 },
          ...guardProps,
          ...props,
          ref: paperRef,
        } as React.ComponentProps<"div">,
      }}
    >
      <FrozenWhileClosed open={open}>
        {children}
        {(headerActions || showCloseButton) && (
          <div className="absolute top-2 right-2 z-10 flex items-center gap-1">
            {headerActions}
            {showCloseButton && size !== "fullscreen" && (
              <IconButton
                data-slot="dialog-expand"
                aria-label={maximized ? "Tamanho normal" : "Expandir"}
                title={maximized ? "Tamanho normal" : "Expandir"}
                size="small"
                className="max-md:hidden!"
                onClick={() => setMaximized((value) => !value)}
              >
                {maximized ? <Minimize2Icon className="size-4" /> : <Maximize2Icon className="size-4" />}
              </IconButton>
            )}
            {showCloseButton && (
              <IconButton data-slot="dialog-close" aria-label="Fechar" size="small" onClick={() => setOpen(false)}>
                <XIcon className="size-4" />
              </IconButton>
            )}
          </div>
        )}
      </FrozenWhileClosed>
    </MuiDialog>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="dialog-header" className={cn("flex shrink-0 flex-col gap-2 px-6 pt-5 pb-3 pr-20", className)} {...props} />
}

function DialogBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-body"
      className={cn("min-h-0 flex-1 space-y-4 overflow-x-auto overflow-y-auto px-6 py-3", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & { showCloseButton?: boolean }) {
  const { setOpen } = useDialog()
  return (
    <div
      data-slot="dialog-footer"
      className={cn("grid shrink-0 grid-cols-2 gap-2 px-6 pt-3 pb-5 md:flex md:flex-row md:justify-end max-md:*:w-full max-md:*:min-w-0 max-md:[&>:last-child:nth-child(odd)]:col-span-2", className)}
      {...props}
    >
      {children}
      {showCloseButton && (
        <Button variant="outline" onClick={() => setOpen(false)}>
          Fechar
        </Button>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: React.ComponentProps<"h2">) {
  const { titleId } = useDialog()
  return <h2 id={titleId} data-slot="dialog-title" className={cn("font-heading text-base leading-none font-semibold", className)} {...props} />
}

function DialogDescription({ className, ...props }: React.ComponentProps<"p">) {
  const { descriptionId } = useDialog()
  return (
    <p
      id={descriptionId}
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
  useDialogClose,
}
