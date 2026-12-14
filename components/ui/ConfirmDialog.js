"use client";

import { Dialog, FormControl, TextInput } from "@primer/react";
import { useId, useRef, useState } from "react";
import FormError from "components/ui/FormError";

/**
 * Confirmação de ação destrutiva. Com `confirmText`, o botão só habilita depois que a pessoa digita exatamente esse
 * texto (ex.: o nome do grupo antes de excluir).
 *
 *   <ConfirmDialog
 *       open={open}
 *       onClose={() => setOpen(false)}
 *       title="Excluir grupo"
 *       description="O grupo vai para a lixeira e pode ser restaurado em até 30 dias."
 *       confirmText={group.name}
 *       confirmLabel="Excluir grupo"
 *       onConfirm={async () => { await api(`/api/v1/groups/${group.id}`, { method: "DELETE" }); router.push("/grupos"); }}
 *   />
 *
 * `onConfirm` pode ser assíncrono: enquanto roda, o botão mostra carregamento; se lançar, o erro aparece no diálogo
 * (no formato da API) e o diálogo continua aberto. Se terminar sem erro, o diálogo chama `onClose`.
 */
export default function ConfirmDialog({
    open,
    onClose,
    onConfirm,
    title,
    description,
    confirmText,
    confirmLabel = "Confirmar",
    cancelLabel = "Cancelar",
    danger = true,
}) {
    if (!open) return null;

    return (
        <ConfirmDialogContent
            onClose={onClose}
            onConfirm={onConfirm}
            title={title}
            description={description}
            confirmText={confirmText}
            confirmLabel={confirmLabel}
            cancelLabel={cancelLabel}
            danger={danger}
        />
    );
}

// Montado só enquanto aberto: o texto digitado e o erro recomeçam do zero a cada abertura.
function ConfirmDialogContent({ onClose, onConfirm, title, description, confirmText, confirmLabel, cancelLabel, danger }) {
    const [typed, setTyped] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const inputRef = useRef(null);
    const inputId = useId();

    const matches = !confirmText || typed.trim() === confirmText;

    async function handleConfirm() {
        if (!matches || loading) return;
        setLoading(true);
        setError(null);
        try {
            await onConfirm?.();
            onClose?.();
        } catch (err) {
            setError(err);
        } finally {
            setLoading(false);
        }
    }

    return (
        <Dialog
            title={title}
            role="alertdialog"
            width="medium"
            onClose={() => !loading && onClose?.()}
            initialFocusRef={confirmText ? inputRef : undefined}
            footerButtons={[
                { content: cancelLabel, onClick: onClose, disabled: loading },
                {
                    content: confirmLabel,
                    buttonType: danger ? "danger" : "primary",
                    onClick: handleConfirm,
                    disabled: !matches,
                    loading,
                },
            ]}
        >
            <div className="flex flex-col gap-4">
                {description && <div className="text-[15px] text-fg-soft">{description}</div>}
                {confirmText && (
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            handleConfirm();
                        }}
                    >
                        <FormControl id={inputId}>
                            <FormControl.Label>
                                <span className="font-normal">
                                    Digite <strong className="font-mono font-semibold break-all">{confirmText}</strong> para confirmar
                                </span>
                            </FormControl.Label>
                            <TextInput
                                ref={inputRef}
                                block
                                value={typed}
                                onChange={(event) => setTyped(event.target.value)}
                                autoComplete="off"
                                spellCheck={false}
                            />
                        </FormControl>
                    </form>
                )}
                <FormError error={error} />
            </div>
        </Dialog>
    );
}
