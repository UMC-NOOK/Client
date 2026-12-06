import { useEffect, useRef, type RefObject } from "react";
import { useBlocker } from "react-router-dom";

import PopupConfirmModal from "../../../components/presentation/modal/popup/Origin";

type Props = {
  title: string;
  description: string;
  rightLabel: string;
  onConfirm: () => void;
  onCancel?: () => void;
  leftLabel?: string;
  busy?: boolean;
  errorMessage?: string;
  blockNavigation?: boolean;
  allowNavigation?: RefObject<boolean>;
};

function NavigationBlocker({ allowNavigation }: { allowNavigation: RefObject<boolean> }) {
  const blocker = useBlocker(() => !allowNavigation.current);
  useEffect(() => {
    if (blocker.state === "blocked") blocker.reset();
  }, [blocker]);
  return null;
}

export default function FocusConfirmModal({
  title,
  description,
  rightLabel,
  onConfirm,
  onCancel,
  leftLabel = "취소",
  busy = false,
  errorMessage,
  blockNavigation = true,
  allowNavigation,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const allowNavigationRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    const preventCancel = (event: Event) => event.preventDefault();
    dialog?.addEventListener("cancel", preventCancel);
    dialog?.showModal();
    return () => {
      dialog?.removeEventListener("cancel", preventCancel);
      dialog?.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => event.preventDefault()}
      onKeyDownCapture={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-transparent p-0 backdrop:bg-transparent"
    >
      {blockNavigation && <NavigationBlocker allowNavigation={allowNavigation ?? allowNavigationRef} />}
      <PopupConfirmModal
        open
        stackedActions
        className="mx-auto max-w-(--app-shell-width) lg:max-w-(--preview-shell-width)"
        title={title}
        description={description}
        leftLabel={onCancel ? leftLabel : undefined}
        rightLabel={busy ? "처리 중..." : rightLabel}
        onLeftClick={onCancel}
        onRightClick={() => {
          if (!allowNavigation) allowNavigationRef.current = true;
          onConfirm();
        }}
        leftDisabled={busy}
        rightDisabled={busy}
        closeOnOverlayClick={false}
        errorMessage={errorMessage}
      />
    </dialog>
  );
}
