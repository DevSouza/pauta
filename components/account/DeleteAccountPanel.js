"use client";

import { Button, FormControl, TextInput } from "@primer/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { mutate as globalMutate } from "swr";
import ConfirmDialog from "components/ui/ConfirmDialog";
import useUser from "hooks/useUser";
import { api } from "lib/api";
import Section from "./Section";

export default function DeleteAccountPanel() {
    const router = useRouter();
    const { user } = useUser();
    const [password, setPassword] = useState("");
    const [open, setOpen] = useState(false);

    async function deactivate() {
        await api("/api/v1/user", { method: "DELETE", body: { password } });
        // A sessão acabou: limpa o cache de tudo (usuário, grupos...) sem revalidar e vai para o login.
        await globalMutate(() => true, undefined, { revalidate: false });
        router.replace("/entrar?aviso=conta-desativada");
        router.refresh();
    }

    return (
        <Section tone="danger" title="Excluir conta" description="Você pode desfazer em até 30 dias: é só entrar de novo com seu e-mail e senha.">
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[15px] text-fg-soft">
                <li>Você sai de todas as sessões e perde o acesso aos seus grupos enquanto a conta estiver desativada.</li>
                <li>Suas discussões e comentários continuam nos grupos, com a indicação de conta desativada.</li>
                <li>As discussões em que você é responsável ficam sem responsável.</li>
                <li>
                    Depois de 30 dias, seu nome, username e e-mail são apagados de vez e o conteúdo passa a aparecer como &quot;Usuário
                    removido&quot;.
                </li>
                <li>Se você for o único administrador de algum grupo, promova outra pessoa ou exclua o grupo antes.</li>
            </ul>

            <form
                className="flex flex-col gap-4"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (password) setOpen(true);
                }}
            >
                <FormControl required>
                    <FormControl.Label>Senha atual</FormControl.Label>
                    <TextInput
                        block
                        type="password"
                        autoComplete="current-password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                    />
                </FormControl>
                <div>
                    <Button type="submit" variant="danger" disabled={!password}>
                        Excluir minha conta
                    </Button>
                </div>
            </form>

            <ConfirmDialog
                open={open}
                onClose={() => setOpen(false)}
                onConfirm={deactivate}
                title="Excluir sua conta?"
                description="A conta fica desativada e pode ser reativada em até 30 dias. Depois disso, seus dados pessoais são apagados de vez."
                confirmText={user?.username}
                confirmLabel="Excluir minha conta"
            />
        </Section>
    );
}
